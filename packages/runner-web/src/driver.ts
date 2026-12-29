import { CONFIRM_MS, describeValue, HIDDEN_LATE_MS, HIDDEN_POLL_MS, HIDDEN_SETTLE_MS, hideAcross, hideSecrets, hideInSurvey, holdsSecret, QUIET_MS, SETTLE_CAP_MS, unsupportedStep, valueMatches, type Driver, type Evidence, type PageSurvey, type Step, type StepObservation, type ValueSpec } from '@qa/core';
import { placeOfStep, readTwin, type TwinPage } from './twin';
import { nothingAsked, noticeOf, PageNetwork, typedState, type Asked, type NetFailure, type Notice } from './failures';
import { PageFaults } from './faults';
import { missingLabel } from './missing';
import { browserAsks, cameLate, linkTo, namelessOnScreen, sameAddress } from './persona';
import { Reactions } from './reaction';
import { asksToSignIn, pageTrouble } from './seen';
import { accessibleName, besideLabel, choiceOf, clean, findClickable, findField, findVisibleText, isSecretField, isVisible, labelledText, leafTexts, pictureOf, setFieldValue, surveyDocument, visibleText, type DomOptions, type Found } from './dom';

/** Where the page under test lives. The web app backs this with an iframe. */
export interface PageHost {
  /** Load the path from scratch, discarding all page state. */
  hardLoad(path: string): Promise<void>;
  /** Navigate like a user following a link; state may survive a same-document change. */
  navigate(path: string): Promise<void>;
  document(): Document;
  /** Console errors and uncaught exceptions since the last call, when the host can see them. */
  takeErrors?(): string[];
  /** Load the current address again, keeping what a browser keeps over a reload (storage, cookies). */
  reload?(): Promise<void>;
  /** The full address of a path of the test, as the page itself would write it. */
  address?(path: string): string;
}

type ClickStep = Extract<Step, { kind: 'click' }>;
/** What came of a press, for the tester personalities (Pressed in @qa/personas). */
type Pressed = StepObservation & { reacted?: boolean; late?: boolean; fact?: { code: 'dead-link'; params: Record<string, string> } };

export interface DomDriverOptions {
  timeoutMs?: number;
  pollMs?: number;
  /** How long a "not visible" check keeps watching. Defaults to the shared HIDDEN_SETTLE_MS. */
  settleMs?: number;
  useLayout?: boolean;
  /** How long a click waits for the app to show any reaction. Defaults to the shared CONFIRM_MS. */
  confirmMs?: number;
  /** How long the page must be still after it reacted. Defaults to the shared QUIET_MS. */
  quietMs?: number;
  /** The pause between the two presses of a quick double press. */
  doubleMs?: number;
  /** How long the page is left alone after a press nobody waited for. */
  calmMs?: number;
  /** Called with the element about to be used, so a UI can point at it. */
  onTarget?: (element: HTMLElement | null) => void;
}

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

/** A list that has no such choice. What a secret says is not repeated. */
export const noChoice = (step: Extract<Step, { kind: 'fill' }>, secret: boolean): StepObservation['note'] =>
  secret ? { code: 'field-not-editable', params: { name: step.target.name } } : { code: 'choice-not-found', params: { name: step.target.name, value: step.value } };

/** Runs the shared test model inside a same-origin page. No AI, no server. */
export class DomDriver implements Driver {
  readonly kind = 'in-page' as const;
  private readonly timeoutMs: number;
  private readonly pollMs: number;
  private readonly settleMs: number;
  private readonly lateMs: number;
  private readonly confirmMs: number;
  private readonly quietMs: number;
  private readonly dom: DomOptions;
  /** The last click showed no reaction at all: a check that holds now only describes the screen from before it. */
  private silent = false;
  /** Visible texts just before the last action, so "observe" can tell what the action changed. */
  private before = new Set<string>();
  /** Values typed into secret fields, or named as secrets beforehand. They never reach evidence. */
  private readonly secrets = new Set<string>();

  constructor(
    private readonly host: PageHost,
    private readonly options: DomDriverOptions = {},
  ) {
    if (host.reload) {
      this.reload = async (): Promise<void> => {
        this.silent = false;
        await host.reload?.();
      };
    }
    this.timeoutMs = options.timeoutMs ?? 3000;
    this.pollMs = options.pollMs ?? 50;
    this.settleMs = options.settleMs ?? HIDDEN_SETTLE_MS;
    this.lateMs = options.settleMs ?? HIDDEN_LATE_MS;
    this.confirmMs = options.confirmMs ?? CONFIRM_MS;
    this.quietMs = options.quietMs ?? QUIET_MS;
    this.dom = { useLayout: options.useLayout ?? true };
  }

  async reset(startPath: string): Promise<void> {
    this.options.onTarget?.(null);
    this.silent = false;
    this.vouched = null;
    await this.host.hardLoad(startPath);
    this.arrived(startPath);
  }

  /** Present only when the host can reload: exploring uses it to see whether state survives. */
  readonly reload?: () => Promise<void>;

  /* ---------- Faults, only for "prove it can fail" (FaultSite in @qa/proof) ---------- */

  /** One per loaded page: a page that is loaded again starts without any. */
  private faults: { doc: Document; page: PageFaults } | null = null;

  private faultsHere(): PageFaults {
    const doc = this.host.document();
    if (this.faults?.doc !== doc) {
      const view = doc.defaultView;
      if (!view) throw new Error('The page under test is not reachable');
      this.faults = { doc, page: new PageFaults(view as Window & typeof globalThis) };
    }
    return this.faults.page;
  }

  async ignore(): Promise<void> {
    this.faultsHere().ignore();
  }

  async heed(): Promise<boolean> {
    return this.faultsHere().heed();
  }

  async failPage(): Promise<void> {
    this.faultsHere().failPage();
  }

  async mendPage(): Promise<void> {
    this.faultsHere().mendPage();
  }

  async pageFailed(): Promise<boolean> {
    return this.faultsHere().pageFailed();
  }

  /* ---------- Failures of the connection and the server (FailureSite in @qa/failures) ---------- */

  /** One per loaded page, like the faults. Only pages that are asked about get one. */
  private network: { doc: Document; page: PageNetwork } | null = null;

  private networkHere(): PageNetwork {
    const doc = this.host.document();
    if (this.network?.doc !== doc) {
      const view = doc.defaultView;
      if (!view) throw new Error('The page under test is not reachable');
      this.network = { doc, page: new PageNetwork(view as Window & typeof globalThis) };
    }
    return this.network.page;
  }

  async listen(): Promise<void> {
    this.networkHere().listen();
  }

  /** A page that was loaded again since then has asked for a whole page. */
  async asked(): Promise<Asked> {
    return this.network?.doc === this.host.document() ? this.network.page.asked() : { ...nothingAsked(), pages: 1 };
  }

  async cause(kind: NetFailure, delayMs = 0): Promise<void> {
    this.networkHere().cause(kind, delayMs);
  }

  async mend(): Promise<void> {
    if (this.network?.doc === this.host.document()) this.network.page.mend();
  }

  async notice(): Promise<Notice> {
    const seen = noticeOf(this.host.document(), this.dom);
    return { ...seen, texts: hideAcross(seen.texts, this.secrets) };
  }

  async typedIn(name: string): Promise<'kept' | 'empty' | 'gone'> {
    return typedState(this.host.document(), name, this.dom);
  }

  private async waitFor<T>(probe: () => T | null): Promise<T | null> {
    const deadline = Date.now() + this.timeoutMs;
    for (;;) {
      const value = probe();
      if (value !== null) return value;
      if (Date.now() >= deadline) return null;
      await sleep(this.pollMs);
    }
  }

  /** One per loaded page, from the moment it is there: what a page does by itself has to be known before the press. */
  private reactions: { doc: Document; page: Reactions } | null = null;

  private reactionsHere(): Reactions | null {
    let doc: Document;
    try {
      doc = this.host.document();
    } catch {
      return null;
    }
    if (this.reactions?.doc !== doc) {
      this.reactions?.page.stop();
      this.reactions = { doc, page: new Reactions(doc) };
    }
    return this.reactions.page;
  }

  /**
   * Watches the page from just before a click. `settled()` resolves once the page has answered and has then
   * been still for quietMs: true. If it shows no answer within confirmMs: false (a silent click). Generated
   * Playwright code follows the same rule with the same numbers (see @qa/codegen), so the two cannot race differently.
   */
  private watch(): { settled(): Promise<boolean> } {
    const page = this.reactionsHere();
    const doc = this.reactions?.doc;
    if (!page) return { settled: () => Promise.resolve(true) };
    page.press();
    // The click replaced the whole document: that is a reaction.
    const replaced = (): boolean => {
      try {
        return this.host.document() !== doc;
      } catch {
        return true;
      }
    };
    return { settled: () => page.settled(this.confirmMs, this.quietMs, SETTLE_CAP_MS, replaced) };
  }

  /**
   * A missing text says something only about the page that was asked for. On an empty page, an error page or a
   * sign-in page that came instead, nothing is there. A check that saw something on this address vouches for it.
   */
  private doubt(text: string): StepObservation | null {
    const doc = this.host.document();
    const trouble = pageTrouble(doc, this.dom);
    const why = trouble === 'blank' ? 'page-blank' : this.vouched === doc.location.href ? null : trouble ? 'page-error' : this.sentAway() && asksToSignIn(doc, this.dom) ? 'page-sign-in' : null;
    return why ? { status: 'unconfirmed', note: { code: why, params: { text } } } : null;
  }

  /** The page that was opened is not the one that came. */
  private sentAway(): boolean {
    const wanted = this.opened === null ? undefined : this.host.address?.(this.opened);
    return wanted !== undefined && !sameAddress(this.host.document().location.href, wanted);
  }

  /** The path that was opened, until something is pressed. */
  private opened: string | null = null;
  /** The address on which a check has seen what it looked for. */
  private vouched: string | null = null;
  /** Nothing told yet that the app is done: see HIDDEN_LATE_MS. */
  private early = true;

  private arrived(path: string): void {
    this.opened = path;
    this.early = true;
    this.reactionsHere();
  }

  /** A check held. After a silent click that is not evidence, so it is not a pass. */
  private held(observation: StepObservation): StepObservation {
    if (!this.silent) return observation;
    return { ...observation, status: 'unconfirmed', note: { code: 'check-unconfirmed', params: observation.note.params } };
  }

  private remember(): void {
    try {
      this.before = new Set(leafTexts(this.host.document(), this.dom));
    } catch {
      this.before = new Set();
    }
  }

  protect(values: readonly string[]): void {
    for (const value of values) if (value !== '') this.secrets.add(value);
  }

  /** The recorded copy of the page holds everything the picture can show, so it answers for the picture. */
  showed(evidence: Evidence, value: string): boolean {
    const doc = evidence.html === undefined ? null : new (this.host.document().defaultView?.DOMParser ?? DOMParser)().parseFromString(evidence.html, 'text/html');
    const attributes = doc ? [...doc.querySelectorAll('*')].flatMap((el) => [...el.attributes].map((attr) => attr.value)) : [];
    return [evidence.url, evidence.title, evidence.visibleText, doc?.documentElement.textContent ?? '', ...attributes].some((text) => holdsSecret(text, [value]));
  }

  private hide(text: string): string {
    return hideSecrets(text, this.secrets);
  }

  async seesNow(text: string): Promise<boolean> {
    return findVisibleText(this.host.document(), text, this.dom) !== null;
  }

  async valueNow(label: string, expected: ValueSpec): Promise<boolean> {
    const seen = labelledText(this.host.document(), label, this.dom);
    return seen !== null && valueMatches(seen, label, expected);
  }

  async survey(): Promise<PageSurvey> {
    const survey = surveyDocument(this.host.document(), this.dom);
    for (const message of this.host.takeErrors?.() ?? []) survey.issues.push({ code: 'console-error', detail: message });
    return hideInSurvey(survey, this.secrets);
  }

  /* ---------- Reading a page for a twin run (TwinSite in @qa/twins) ---------- */

  async twin(): Promise<TwinPage> {
    return readTwin(this.host.document(), this.dom, [...this.secrets]);
  }

  async twinOf(step: Step): Promise<string | null> {
    return placeOfStep(this.host.document(), step, this.dom);
  }

  /** The Lab opens the demo apps only, and their address says the language. */
  async otherPage(): Promise<string | null> {
    return null;
  }

  /* ---------- Presses, also the ways a tester personality does them (PersonaSite in @qa/personas) ---------- */

  /** A press nobody waited for: what the page does about it is still being watched. */
  private pending: { settled(): Promise<boolean> } | null = null;

  private pressable(name: string): Found | null {
    const hit = findClickable(this.host.document(), name, this.dom);
    return hit && !((hit.control ?? hit.element) as HTMLButtonElement).disabled ? hit : null;
  }

  async press(step: ClickStep, how: 'once' | 'twice' | 'no-wait' | 'keys'): Promise<Pressed> {
    const { name } = step.target;
    // A page cannot press real keys for the user: only a real browser can.
    if (how === 'keys') return unsupportedStep(step, 'in-page');
    const found = await this.waitFor<Found>(() => this.pressable(name));
    // Shown but switched off is not the same as gone: nothing else may be pressed in its place.
    if (!found) return { status: 'not-found', note: { code: findClickable(this.host.document(), name, this.dom) ? 'clickable-disabled' : 'clickable-not-found', params: { name } } };
    return this.pressOn(found, name, how);
  }

  private async pressOn({ element, control, locator }: Found, name: string, how: 'once' | 'twice' | 'no-wait'): Promise<Pressed> {
    this.options.onTarget?.(element);
    element.scrollIntoView?.({ block: 'nearest' });
    this.remember();
    this.opened = null;
    this.early = false;
    const watch = this.watch();
    const began = Date.now();
    element.click();
    const there = (): boolean => isVisible(element, this.dom) && !((control ?? element) as HTMLButtonElement).disabled;
    // Gone or switched off in the press itself: that is the app's guard, however slow this computer is.
    const shut = !there();
    let late = false;
    if (how === 'twice') {
      await sleep(this.options.doubleMs ?? 60);
      // The second press is meant for the same control. When the app has taken it away by then, there is nothing to press.
      late = !shut && cameLate(Date.now() - began, there());
      if (there()) element.click();
    }
    const seen: StepObservation = { status: 'ok', locator, note: { code: 'clicked', params: { name } } };
    if (how === 'no-wait') {
      this.silent = false;
      this.pending = watch;
      return seen;
    }
    this.silent = !(await watch.settled());
    return { ...seen, reacted: !this.silent || browserAsks(element), ...(late ? { late } : {}) };
  }

  async answer(): Promise<void> {
    const { pending } = this;
    this.pending = null;
    await sleep(this.options.calmMs ?? 600);
    await pending?.settled();
  }

  async isThere(name: string): Promise<boolean> {
    return this.pressable(name) !== null;
  }

  async follow(path: string): Promise<Pressed | 'here' | null> {
    const target = this.host.address?.(path);
    const at = (): string => this.host.document().location.href;
    if (target === undefined || sameAddress(at(), target)) return 'here';
    const link = linkTo(this.host.document(), target, this.dom);
    if (!link) return null;
    const name = accessibleName(link);
    const before = at();
    const seen = await this.pressOn({ element: link, locator: { strategy: 'role', role: 'link', name, exact: true } }, name, 'once');
    if (seen.reacted === false && at() === before) return { ...seen, status: 'not-found', note: { code: 'dead-link', params: { name } }, fact: { code: 'dead-link', params: { name } } };
    return seen;
  }

  async look(step: ClickStep | Extract<Step, { kind: 'fill' }>): Promise<{ code: 'no-words' | 'no-label'; params: Record<string, string> } | null> {
    const code = namelessOnScreen(this.host.document(), step.kind, step.target.name, this.dom);
    return code ? { code, params: { name: step.target.name } } : null;
  }

  async perform(step: Step): Promise<StepObservation> {
    switch (step.kind) {
      case 'open': {
        this.options.onTarget?.(null);
        await this.host.navigate(step.path);
        this.arrived(step.path);
        return { status: 'ok', note: { code: 'opened', params: { path: step.path } } };
      }
      case 'click': {
        const { status, note, locator } = await this.press(step, 'once');
        return { status, note, ...(locator ? { locator } : {}) };
      }
      case 'fill': {
        const found = await this.waitFor<Found>(() => findField(this.host.document(), step.target.name, this.dom));
        if (!found) return { status: 'not-found', note: { code: 'field-not-found', params: { name: step.target.name } } };
        this.options.onTarget?.(found.element);
        found.element.scrollIntoView?.({ block: 'nearest' });
        const secret = isSecretField(found.element) || step.secret !== undefined;
        // Remembered before it is typed: the page may print it back at once.
        if (secret) this.protect([step.value]);
        if (found.element instanceof (this.host.document().defaultView as Window & typeof globalThis).HTMLSelectElement) {
          const list = found.element;
          // The choices may still be on their way.
          if (!(await this.waitFor(() => choiceOf(list, step.value)))) return { status: 'not-found', locator: found.locator, note: noChoice(step, secret) };
        }
        setFieldValue(found.element, step.value);
        this.early = true;
        return {
          status: 'ok',
          locator: found.locator,
          note: { code: secret ? 'filled-secret' : 'filled', params: secret ? { name: step.target.name } : { name: step.target.name, value: step.value } },
        };
      }
      case 'expectVisible': {
        const element = await this.waitFor<HTMLElement>(() => findVisibleText(this.host.document(), step.text, this.dom));
        this.options.onTarget?.(element);
        if (!element) return { status: 'check-failed', note: { code: 'text-not-seen', params: { text: step.text } } };
        this.vouched = this.host.document().location.href;
        return this.held({ status: 'ok', locator: { strategy: 'text', text: step.text }, note: { code: 'text-seen', params: { text: step.text } } });
      }
      case 'expectHidden': {
        // The text must stay absent for the whole settle time, so a late message is caught.
        // Generated Playwright code runs this same loop (see @qa/codegen), so the two cannot disagree.
        const deadline = Date.now() + (this.early ? this.lateMs : this.settleMs);
        this.early = false;
        for (;;) {
          const element = findVisibleText(this.host.document(), step.text, this.dom);
          if (element) {
            this.options.onTarget?.(element);
            return { status: 'check-failed', note: { code: 'text-seen-unexpectedly', params: { text: step.text } } };
          }
          if (Date.now() >= deadline) break;
          await sleep(Math.min(HIDDEN_POLL_MS, this.pollMs));
        }
        this.options.onTarget?.(null);
        const doubt = this.doubt(step.text);
        if (doubt) return doubt;
        return this.held({ status: 'ok', locator: { strategy: 'text', text: step.text }, note: { code: 'text-absent', params: { text: step.text } } });
      }
      case 'expectValue': {
        const expected = describeValue(step.expected);
        let seen: string | null = null;
        const ok = await this.waitFor<true>(() => {
          seen = labelledText(this.host.document(), step.label, this.dom);
          return seen !== null && valueMatches(seen, step.label, step.expected) ? true : null;
        });
        if (ok) this.vouched = this.host.document().location.href;
        if (ok) return this.held({ status: 'ok', locator: { strategy: 'labelled-value', label: step.label }, note: { code: 'value-matched', params: { label: step.label, expected } } });
        if (seen === null) {
          const { missing, seen: others } = missingLabel(this.host.document(), step.label, step.expected, this.dom);
          // The check was reached and the app shows no such value anywhere: that is the app's failure, not the tool's.
          if (missing) return { status: 'check-failed', note: { code: 'value-missing', params: { label: step.label, expected } } };
          return { status: 'not-found', note: others.length > 0 ? { code: 'label-unclear', params: { label: step.label, seen: this.hide(others.join(', ')) } } : { code: 'label-not-found', params: { label: step.label } } };
        }
        const beside = besideLabel(this.host.document(), step.label, this.dom);
        if (beside.some((value) => valueMatches(`${step.label} ${value}`, step.label, step.expected))) return { status: 'not-found', note: { code: 'value-in-other-column', params: { label: step.label, expected } } };
        const actual = clean(seen).replace(clean(step.label), '').replace(/^[\s:\uFF1A]+/, '').trim();
        return { status: 'check-failed', locator: { strategy: 'labelled-value', label: step.label }, note: { code: 'value-mismatch', params: { label: step.label, expected, actual: this.hide(actual) } } };
      }
      case 'observe': {
        // Let the app finish reacting, then record what it is telling the user.
        await sleep(this.settleMs);
        const doc = this.host.document();
        let observed = surveyDocument(doc, this.dom).messages;
        if (observed.length === 0) {
          const shown = leafTexts(doc, this.dom);
          const clean = hideAcross(shown, this.secrets);
          observed = [...new Set(clean.filter((text, i) => text !== '' && !this.before.has(shown[i] ?? '')))].slice(0, 5);
        } else observed = observed.map((text) => this.hide(text));
        if (observed.length === 0) return { status: 'ok', observed, note: { code: 'observed-nothing', params: {} } };
        return { status: 'ok', observed, note: { code: 'observed', params: { text: observed.join(' | ') } } };
      }
      default:
        return unsupportedStep(step, 'in-page');
    }
  }

  async capture(): Promise<Evidence> {
    const doc = this.host.document();
    const location = doc.defaultView?.location;
    const evidence: Evidence = {
      takenAt: Date.now(),
      url: this.hide(location ? `${location.pathname}${location.search}${location.hash}` : ''),
      title: this.hide(doc.title),
      visibleText: visibleText(doc, undefined, [...this.secrets]),
    };
    const picture = pictureOf(doc, [...this.secrets]);
    if (picture.html) evidence.html = picture.html;
    else if (picture.unsafe) evidence.pictureLeftOut = 'secret';
    return evidence;
  }
}
