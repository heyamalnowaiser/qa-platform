import type { Driver, DriverKind, Evidence, Locale, Step, StepObservation } from '@qa/core';
import { otherAddress } from './address';
import { comparePages } from './compare';
import { alike, pairPages } from './match';
import type { Difference, NotCompared } from './model';
import type { TwinNode, TwinPage } from './page';

/** What an engine must be able to do for a twin run. It only reads. */
export interface TwinSite {
  /** The page as it is now. Secrets are dotted out. */
  twin(): Promise<TwinPage>;
  /** The place in the page's markup of the element this step is about, if it is there now. */
  twinOf(step: Step): Promise<string | null>;
  /** The address the page itself names for this language, on the same site. */
  otherPage(locale: Locale): Promise<string | null>;
  /** Something was not done, because it would have sent something to a real site. */
  heldBack?(): boolean;
}
export type Site = Driver & TwinSite;

export const WAIT = { waitMs: 3000, pollMs: 100 };
export type Waiting = typeof WAIT;

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));
async function until<T>(wait: Waiting, look: () => Promise<T | null>): Promise<T | null> {
  const end = Date.now() + wait.waitMs;
  for (;;) {
    const found = await look();
    if (found !== null || Date.now() >= end) return found;
    await sleep(wait.pollMs);
  }
}
const all = (node: TwinNode): TwinNode[] => [node, ...node.kids.flatMap(all)];

abstract class Around implements Driver {
  readonly kind: DriverKind;
  constructor(protected readonly inner: Site) {
    this.kind = inner.kind;
  }
  abstract reset(startPath: string): Promise<void>;
  abstract perform(step: Step): Promise<StepObservation>;
  capture(): Promise<Evidence> {
    return this.inner.capture();
  }
  protect(values: readonly string[]): void {
    this.inner.protect?.(values);
  }
  showed(evidence: Evidence, value: string): boolean {
    return this.inner.showed?.(evidence, value) ?? true;
  }
}

/** The ordinary run. It remembers how the page looked around every step, and which element each step was about. */
export class FirstRun extends Around {
  readonly start: { page?: TwinPage } = {};
  readonly target = new Map<string, { page: TwinPage; path: string }>();
  readonly after = new Map<string, TwinPage>();
  readonly addresses = new Map<string, string | null>();

  constructor(inner: Site, private readonly from: Locale, private readonly to: Locale, private readonly wait: Waiting) {
    super(inner);
  }

  private async opened(path: string): Promise<void> {
    this.addresses.set(path, otherAddress(path, this.from, this.to) ?? (await this.inner.otherPage(this.to)));
  }

  async reset(startPath: string): Promise<void> {
    this.target.clear();
    this.after.clear();
    await this.inner.reset(startPath);
    await this.opened(startPath);
    this.start.page = await this.inner.twin();
  }

  async perform(step: Step): Promise<StepObservation> {
    const remember = async (): Promise<void> => {
      const path = await this.inner.twinOf(step);
      if (path !== null) this.target.set(step.id, { path, page: await this.inner.twin() });
    };
    // What is pressed may be gone afterwards; what is checked may not be there before.
    if (step.kind === 'click' || step.kind === 'fill') {
      await until(this.wait, () => this.inner.twinOf(step));
      await remember();
    }
    const seen = await this.inner.perform(step);
    if (step.kind === 'open') await this.opened(step.path);
    if (step.kind === 'expectVisible' || step.kind === 'expectValue') await remember();
    this.after.set(step.id, await this.inner.twin());
    return seen;
  }
}

/** The same steps on the page in the other language. Each element is found by its place, and its name there is what the step uses. */
export class SecondRun extends Around {
  differences: Array<Difference & { stepId?: string }> = [];
  open: Array<{ stepId: string; why: NotCompared }> = [];
  screens = 0;
  texts = 0;
  /** The run could not go on for a reason of ours, so its verdict says nothing about the app. */
  stuck = false;
  private readonly words = new Map<string, string>();

  constructor(inner: Site, private readonly first: FirstRun, private readonly from: Locale, private readonly to: Locale, private readonly typed: readonly string[], private readonly wait: Waiting) {
    super(inner);
  }

  private look(before: TwinPage | undefined, now: TwinPage, stepId?: string): void {
    if (!before) return;
    const { differences, texts } = comparePages(before, now, this.from, this.to, this.typed);
    this.screens++;
    this.texts += texts;
    this.differences.push(...differences.map((one) => ({ ...one, ...(stepId ? { stepId } : {}) })));
    const { pairs } = pairPages(before.body, now.body);
    for (const node of all(before.body)) {
      const pair = pairs.get(node.path);
      if (pair && node.whole && pair.whole && alike(node, pair)) this.words.set(node.whole.toLowerCase(), pair.whole);
    }
  }

  async reset(startPath: string): Promise<void> {
    this.differences = [];
    this.open = [];
    this.screens = this.texts = 0;
    this.stuck = false;
    await this.inner.reset(this.first.addresses.get(startPath) ?? startPath);
    this.look(this.first.start.page, await this.inner.twin());
  }

  /** The element on this page that stands where the step's element stood on the other one. */
  private async partner(step: Step): Promise<TwinNode | null> {
    const wanted = this.first.target.get(step.id);
    if (!wanted) return null;
    const node = all(wanted.page.body).find((one) => one.path === wanted.path);
    if (!node) return null;
    return until(this.wait, async () => {
      const pair = pairPages(wanted.page.body, (await this.inner.twin()).body).pairs.get(node.path);
      return pair && alike(node, pair) ? pair : null;
    });
  }

  async perform(step: Step): Promise<StepObservation> {
    const seen = await this.act(step);
    if (!this.stuck) this.look(this.first.after.get(step.id), await this.inner.twin(), step.id);
    return seen;
  }

  private skip(step: Step, why: NotCompared): StepObservation {
    this.open.push({ stepId: step.id, why });
    return { status: 'ok', note: { code: 'observed-nothing', params: {} } };
  }

  private async act(step: Step): Promise<StepObservation> {
    if (step.kind === 'observe') return this.inner.perform(step);
    if (step.kind === 'open') {
      const path = this.first.addresses.get(step.path);
      if (path) return this.inner.perform({ ...step, path });
      this.stuck = true;
      this.open.push({ stepId: step.id, why: 'never-reached' });
      return { status: 'not-found', note: { code: 'text-not-seen', params: { text: step.path } } };
    }
    if (step.kind === 'expectHidden') {
      // What was not on the page has no place to be found by. Its words are known only if the run met them somewhere else.
      const text = this.words.get(step.text.toLowerCase());
      return text ? this.inner.perform({ ...step, text }) : this.skip(step, 'absence');
    }
    if (step.kind !== 'click' && step.kind !== 'fill' && step.kind !== 'expectVisible' && step.kind !== 'expectValue') return this.inner.perform(step);
    if (step.kind === 'expectValue' && step.expected.number === undefined) return this.skip(step, 'value-words');
    const node = await this.partner(step);
    const name = node && (step.kind === 'click' || step.kind === 'fill' ? node.name : node.whole);
    if (!node || !name) {
      const text = step.kind === 'expectVisible' ? step.text : step.kind === 'expectValue' ? step.label : step.target.name;
      return { status: step.kind === 'expectVisible' || step.kind === 'expectValue' ? 'check-failed' : 'not-found', note: { code: 'text-not-seen', params: { text } } };
    }
    if (step.kind === 'expectVisible') return this.inner.perform({ ...step, text: name });
    if (step.kind === 'expectValue') return this.inner.perform({ ...step, label: name });
    const there: Step = { ...step, target: { ...step.target, name } };
    // Two controls share this name here: the engine would take the other one.
    if ((await this.inner.twinOf(there)) !== node.path) {
      this.stuck = true;
      this.open.push({ stepId: step.id, why: 'same-name' });
      return { status: 'not-found', note: { code: 'text-not-seen', params: { text: name } } };
    }
    return this.inner.perform(there);
  }
}
