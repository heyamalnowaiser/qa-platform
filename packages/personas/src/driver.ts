import type { Driver, DriverKind, Evidence, Step, StepObservation, TestCase } from '@qa/core';
import { HARD_FACTS, type Advice, type AdviceCode, type Fact, type Moment, type Way } from './model';
import { formBefore } from './plan';

export type ClickStep = Extract<Step, { kind: 'click' }>;
export type FillStep = Extract<Step, { kind: 'fill' }>;

/** What came of a press, and what was noticed while doing it. */
export type Pressed = StepObservation & {
  fact?: Fact;
  /** Did anything on the page move? Missing when nobody waited for it. */
  reacted?: boolean;
  /** Tab presses it took to get there. */
  tabs?: number;
  /** Two quick presses that were none: the computer was so busy that the second came too late, or the control had moved from under it. */
  late?: boolean;
};

/**
 *  once     an ordinary press, waited for
 *  twice    two real presses on the same control, as quick as a hand does it, then waited for
 *  no-wait  an ordinary press; nobody waits for the answer
 *  keys     Tab until the control has the focus, then Enter or Space
 */
export type How = 'once' | 'twice' | 'no-wait' | 'keys';

/**
 * What an engine must be able to do for a personality. The engine's own rules stay in force for all of
 * it: what would send or change data on a real site is held, on every one of these ways.
 */
export interface PersonaSite {
  press(step: ClickStep, how: How): Promise<Pressed>;
  /** After "no-wait": waits until the page has been still for a good while. */
  answer(): Promise<void>;
  /** Can this control be pressed right now? No waiting. */
  isThere(name: string): Promise<boolean>;
  reload?(): Promise<void>;
  /** One page back and forward again, as with the browser's buttons. False when there is no page of this visit to go back to. Real browser only. */
  backAndForth?(): Promise<boolean>;
  /** Presses a visible link that leads to this address. "here" when it is open already, null when no such link can be seen. */
  follow(path: string): Promise<Pressed | 'here' | null>;
  /** Reaches a field with Tab and types with the keyboard. Real browser only. */
  type?(step: FillStep): Promise<Pressed>;
  /** Does the screen say in words what this control is? */
  look(step: ClickStep | FillStep): Promise<Fact | null>;
  /** Was anything kept from being sent since the page was loaded? What the page did after that proves nothing. */
  heldBack?(): boolean;
}

const NOTHING = (): Evidence => ({ takenAt: Date.now(), url: '', title: '', visibleText: '' });
const isHard = (fact: Fact): boolean => (HARD_FACTS as readonly string[]).includes(fact.code);
const plain = (seen: Pressed): StepObservation => {
  const { status, note, locator, observed } = seen;
  return { status, note, ...(locator ? { locator } : {}), ...(observed ? { observed } : {}) };
};

export interface PersonaDriverOptions {
  /** The same things, done slowly: what a calm person would get. */
  calm?: boolean;
  /** Notice controls the screen does not name in words. */
  look?: boolean;
  /** Presses the page does not visibly answer even when they are done with a mouse. */
  silent?: ReadonlySet<string>;
}

/** Runs a test the way a personality would, with one thing done differently. Without a moment it is the ordinary run. */
export class PersonaDriver implements Driver {
  readonly kind: DriverKind;
  /** Facts by attempt. */
  private readonly facts: Fact[][] = [];
  readonly advice: Advice[] = [];
  /** Presses that moved nothing on the page. */
  readonly unanswered = new Set<string>();
  /** A quick double press was asked for and did not really happen. */
  late = false;
  private places = 0;
  private back = false;
  private rushing = false;
  /** The step after a hurried press is waited for a good while; in the calm run as well, so that both see the same moment. */
  private owed = false;
  private tabCounts: number[] = [];

  constructor(
    private readonly inner: Driver & PersonaSite,
    private readonly test: TestCase,
    private readonly moment: Moment | null,
    private readonly options: PersonaDriverOptions = {},
  ) {
    this.kind = inner.kind;
  }

  /** Was the thing really done, in every attempt? */
  get placed(): boolean {
    return this.facts.length > 0 && this.places >= this.facts.length;
  }

  /** The same control could not be used in any attempt. */
  get hard(): Fact | null {
    const first = this.facts[0]?.find(isHard);
    return first && this.facts.every((seen) => seen.some((fact) => fact.code === first.code && fact.params.name === first.params.name)) ? first : null;
  }

  get heldBack(): boolean {
    return this.back || (this.inner.heldBack?.() ?? false);
  }

  get tabs(): number {
    return this.tabCounts[0] ?? 0;
  }

  async reset(startPath: string): Promise<void> {
    this.back = this.heldBack;
    this.rushing = false;
    this.owed = false;
    this.facts.push([]);
    this.tabCounts.push(0);
    await this.inner.reset(startPath);
    if (this.moment && (this.moment.way === 'links' || this.moment.way === 'keys')) this.places++;
  }

  private note(stepId: string, fact: Fact): void {
    this.facts.at(-1)?.push(fact);
    if (isHard(fact) || this.advice.some((one) => one.stepId === stepId && one.code === fact.code)) return;
    this.advice.push({ code: fact.code as AdviceCode, stepId, params: fact.params });
  }

  /** Takes what was noticed along with a press, and hands the runner the plain observation. */
  private take(step: Step, seen: Pressed): StepObservation {
    if (seen.tabs) this.tabCounts[this.tabCounts.length - 1] = (this.tabCounts.at(-1) ?? 0) + seen.tabs;
    // The page does not answer this press with a mouse either, so its silence says nothing about the keyboard.
    if (seen.fact?.code === 'keys-dead' && this.options.silent?.has(step.id)) return { status: 'ok', note: { code: 'clicked', params: seen.fact.params }, ...(seen.locator ? { locator: seen.locator } : {}) };
    if (seen.fact) this.note(step.id, seen.fact);
    if (seen.reacted === false) this.unanswered.add(step.id);
    return plain(seen);
  }

  async perform(step: Step): Promise<StepObservation> {
    const { owed } = this;
    this.rushing = false;
    this.owed = false;
    const seen = await this.act(step);
    if (owed) await this.inner.answer();
    return seen;
  }

  private async act(step: Step): Promise<StepObservation> {
    const way: Way | undefined = this.moment?.way;
    const here = step.id === this.moment?.stepId;
    if (this.options.look && (step.kind === 'click' || step.kind === 'fill')) {
      const fact = await this.inner.look(step);
      if (fact) this.note(step.id, fact);
    }
    if (way === 'links' && step.kind === 'open' && !this.options.calm) return this.byLink(step);
    if (way === 'early' && step.kind === 'fill' && !this.options.calm && formBefore(this.test, this.moment?.stepId ?? '')[0]?.id === step.id) {
      const held = await this.tooEarly();
      return held ?? this.inner.perform(step);
    }
    if (way === 'keys' && !this.options.calm) {
      if (step.kind === 'click') return this.take(step, await this.inner.press(step, 'keys'));
      if (step.kind === 'fill' && this.inner.type) return this.take(step, await this.inner.type(step));
    }
    if (step.kind !== 'click') return this.inner.perform(step);
    if (here && way === 'double') return this.twice(step);
    if (here && way === 'hurry') {
      const seen = await this.inner.press(step, this.options.calm ? 'once' : 'no-wait');
      this.places++;
      this.owed = seen.status === 'ok';
      this.rushing = this.owed && !this.options.calm;
      return plain(seen);
    }
    if (here && way === 'reload') return this.startOver(step);
    if (here && way === 'back') return this.goBack(step);
    return this.take(step, await this.inner.press(step, 'once'));
  }

  private async byLink(step: Extract<Step, { kind: 'open' }>): Promise<StepObservation> {
    const went = await this.inner.follow(step.path);
    if (went && went !== 'here') return this.take(step, went);
    if (went === null) this.note(step.id, { code: 'no-way', params: { page: step.pageId || step.path } });
    return this.inner.perform(step);
  }

  /** The button of the form, before anything is filled in. Only a held step ends the test here: a real person goes on and fills in the form. */
  private async tooEarly(): Promise<StepObservation | null> {
    this.places++;
    const button = this.test.steps.find((step): step is ClickStep => step.kind === 'click' && step.id === this.moment?.stepId);
    // A button that is not there yet, or switched off, is an app that does not let this happen.
    if (!button || !(await this.inner.isThere(button.target.name))) return null;
    const seen = await this.inner.press(button, 'once');
    if (seen.status === 'held') return plain(seen);
    if (seen.status === 'ok' && seen.reacted === false) this.note(button.id, { code: 'no-answer', params: { name: button.target.name } });
    return null;
  }

  private async twice(step: ClickStep): Promise<StepObservation> {
    if (!this.options.calm) {
      const seen = await this.inner.press(step, 'twice');
      if (seen.late) this.late = true;
      else this.places++;
      // The answer to the first press is no answer to the second: both have to be there before a check looks.
      if (seen.status === 'ok') await this.inner.answer();
      return this.take(step, seen);
    }
    this.places++;
    const first = await this.inner.press(step, 'once');
    if (first.status !== 'ok') return plain(first);
    const second = (await this.inner.isThere(step.target.name)) ? await this.inner.press(step, 'once') : null;
    // Waited for as long as after the quick ones, so that a message that goes away by itself is gone in both.
    await this.inner.answer();
    return plain(second?.status === 'ok' ? second : first);
  }

  private async startOver(step: ClickStep): Promise<StepObservation> {
    const pressed = await this.inner.press(step, this.options.calm ? 'once' : 'no-wait');
    if (pressed.status !== 'ok' || !this.inner.reload) return plain(pressed);
    await this.inner.reload();
    this.places++;
    let seen = await this.inner.perform({ id: 'again', kind: 'open', path: this.test.startPath, pageId: '', source: '' });
    for (const before of this.test.steps) {
      if (seen.status !== 'ok') break;
      if (before.kind === 'open' || before.kind === 'click' || before.kind === 'fill') seen = await this.inner.perform(before);
      if (before.id === step.id) break;
    }
    return seen;
  }

  private async goBack(step: ClickStep): Promise<StepObservation> {
    const pressed = await this.inner.press(step, this.options.calm ? 'once' : 'no-wait');
    if (pressed.status !== 'ok') return plain(pressed);
    if (await this.inner.backAndForth?.()) this.places++;
    await this.inner.answer();
    return plain(pressed);
  }

  async capture(): Promise<Evidence> {
    // Taking evidence takes time, and the point here is that no time passes. The next step has its own.
    return this.rushing ? NOTHING() : this.inner.capture();
  }

  protect(values: readonly string[]): void {
    this.inner.protect?.(values);
  }

  showed(evidence: Evidence, value: string): boolean {
    return this.inner.showed?.(evidence, value) ?? true;
  }
}
