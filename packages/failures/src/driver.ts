import { isCheck, type Driver, type DriverKind, type Evidence, type Step, type StepObservation, type TestCase } from '@qa/core';
import { formBefore, type ClickStep, type PersonaSite } from '@qa/personas';
import type { FailureKind, FailureOutcome, FailureWhy } from './model';

export type NetKind = Exclude<FailureKind, 'double'>;

/** What the page asked for since `listen`. */
export interface Asked {
  asked: number;
  pages: number;
  hit: number;
  hitSends: number;
  open: number;
  sent: string[];
}

/** What a person could see on the page right now. */
export interface Notice {
  texts: string[];
  busy: boolean;
  signIn: boolean;
  off: number;
}

/**
 * What an engine must be able to do to make a failure. All of it happens in the test browser: what is
 * answered there never leaves the computer, and a slow request still passes the engine's own rules.
 */
export interface FailureSite {
  listen(): Promise<void>;
  asked(): Promise<Asked>;
  /** From now on this happens to every request a script of the page makes to the site. */
  cause(kind: NetKind, delayMs?: number): Promise<void>;
  mend(): Promise<void>;
  /** Only reads. Secrets are hidden. */
  notice(): Promise<Notice>;
  typedIn(name: string): Promise<'kept' | 'empty' | 'gone'>;
  /** Every attempt starts with a sign-in that was saved for this site. */
  readonly signedIn?: boolean;
}

export type Site = Driver & PersonaSite & FailureSite;

export interface Timing {
  /** How much longer a slow answer takes. */
  slowMs: number;
  /** How long a person waits for a word after a failure. */
  patienceMs: number;
  /** The page is watched at least this long, also when it has said something. */
  leastMs: number;
  pollMs: number;
}
export const TIMING: Timing = { slowMs: 4000, patienceMs: 6000, leastMs: 1200, pollMs: 200 };

/** What one press did when nothing was wrong. */
export interface Usual {
  asked: Asked;
  gained: string[];
  /** Did anything a person can see change? */
  moved: boolean;
  signedIn: boolean;
}

export interface Judged {
  outcome: FailureOutcome;
  why: FailureWhy;
  said: string[];
  lost: string[];
  met: number;
}

const plain = ({ status, note, locator, observed }: StepObservation): StepObservation => ({ status, note, ...(locator ? { locator } : {}), ...(observed ? { observed } : {}) });
const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));
const fresh = (before: Notice, now: Notice): string[] => now.texts.filter((text) => !before.texts.includes(text));

/** Words that say something did not work, or what to do about it. Kept to words that are not used when all is well. */
const FAILURE_WORDS =
  /\b(?:error|failed|failure|fail|wrong|sorry|unable|unavailable|offline|try again|retry|expired|timed? ?out|no (?:internet|connection|network)|could ?n[o'’]t|can ?n[o'’]t|cannot|did(?: not|n['’]t) work|not (?:sent|saved|completed)|problem|has ended|log ?in again|sign ?in again|connection (?:lost|problem)|check your (?:internet|connection))\b|خطأ|خطا|فشل|تعذ|عذر|حاول مر|حاول(?:ي)? مجدد|أعد المحاولة|اعد المحاولة|المحاولة لاحق|مرة ثانية|مرة أخرى|انتهت (?:ال)?(?:جلسة|صلاحية)|انتهت جلستك|لا يوجد اتصال|ما فيه اتصال|غير متصل|انقطع|مشكلة|ما ضبط|لم (?:يتم|تتم|نتمكن|ينجح|تنجح)|تأكد من (?:ال)?(?:إنترنت|اتصال)|من جديد/i;
export const saysFailure = (text: string): boolean => FAILURE_WORDS.test(text);

/** How often each thing was sent. */
export function tally(sent: readonly string[]): Map<string, number> {
  const out = new Map<string, number>();
  for (const mark of sent) out.set(mark, (out.get(mark) ?? 0) + 1);
  return out;
}
/** Was anything sent more than once, and more often than in the other run? */
export function sentMore(now: readonly string[], usual: readonly string[]): boolean {
  const before = tally(usual);
  return [...tally(now)].some(([mark, n]) => n > 1 && n > (before.get(mark) ?? 0));
}

/** The ordinary run, with an eye on what every press asks for. */
export class WatchingDriver implements Driver {
  readonly kind: DriverKind;
  readonly usual = new Map<string, Usual>();
  readonly unanswered = new Set<string>();
  /** Fields the engine treated as secret. */
  readonly secretFields = new Set<string>();
  private signedIn = false;
  private typedSecret = false;

  constructor(protected readonly inner: Site) {
    this.kind = inner.kind;
  }

  async reset(startPath: string): Promise<void> {
    this.usual.clear();
    this.signedIn = this.inner.signedIn ?? false;
    this.typedSecret = false;
    await this.inner.reset(startPath);
  }

  async perform(step: Step): Promise<StepObservation> {
    if (step.kind !== 'click') {
      const seen = await this.inner.perform(step);
      if (seen.note.code === 'filled-secret') {
        this.typedSecret = true;
        this.secretFields.add(step.id);
      }
      return seen;
    }
    const before = await this.inner.notice();
    await this.inner.listen();
    const pressed = await this.inner.press(step, 'once');
    if (pressed.reacted === false) this.unanswered.add(step.id);
    const after = await this.inner.notice();
    const gained = fresh(before, after);
    const moved = gained.length > 0 || before.texts.some((text) => !after.texts.includes(text)) || after.busy !== before.busy || after.signIn !== before.signIn;
    this.usual.set(step.id, { asked: await this.inner.asked(), gained, moved, signedIn: this.signedIn });
    // The press after a password is the one that signs in; from the next one on somebody is signed in.
    if (this.typedSecret) this.signedIn = true;
    return plain(pressed);
  }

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

/** The same test with one failure at one press. What was seen there is judged at once; the evidence is the page as it was then. */
export class FailureDriver implements Driver {
  readonly kind: DriverKind;
  /** One for every attempt that came to the press. */
  readonly judged: Judged[] = [];
  private back = false;

  constructor(
    private readonly inner: Site,
    private readonly test: TestCase,
    private readonly failure: NetKind,
    private readonly stepId: string,
    private readonly usual: Usual,
    private readonly secretFields: ReadonlySet<string>,
    private readonly timing: Timing,
  ) {
    this.kind = inner.kind;
  }

  get heldBack(): boolean {
    return this.back || (this.inner.heldBack?.() ?? false);
  }

  async reset(startPath: string): Promise<void> {
    this.back = this.heldBack;
    await this.inner.reset(startPath);
  }

  async perform(step: Step): Promise<StepObservation> {
    if (step.id !== this.stepId || step.kind !== 'click') return this.inner.perform(step);
    const checks = await this.checksNotYetTrue(step);
    const fields: string[] = [];
    for (const field of formBefore(this.test, step.id)) if (field.value !== '' && field.secret === undefined && !this.secretFields.has(field.id) && (await this.inner.typedIn(field.target.name)) === 'kept') fields.push(field.target.name);
    const before = await this.inner.notice();
    await this.inner.listen();
    await this.inner.cause(this.failure, this.timing.slowMs);
    try {
      const pressed = await this.inner.press(step, 'no-wait');
      if (pressed.status === 'ok') this.judged.push(this.failure === 'slow' ? await this.whileSlow(before) : await this.afterFailure(before, checks, fields));
      return plain(pressed);
    } finally {
      await this.inner.mend();
      if (this.failure === 'slow') await this.inner.answer();
    }
  }

  /** The texts the checks right after this press look for, when they are not on the screen yet. */
  private async checksNotYetTrue(step: ClickStep): Promise<string[]> {
    const out: string[] = [];
    for (const next of this.test.steps.slice(this.test.steps.findIndex((one) => one.id === step.id) + 1)) {
      if (!isCheck(next)) break;
      if (next.kind === 'expectVisible' && !(await this.inner.seesNow?.(next.text))) out.push(next.text);
    }
    return out;
  }

  private async whileSlow(before: Notice): Promise<Judged> {
    const until = Date.now() + this.timing.slowMs + this.timing.patienceMs;
    let sign = false;
    let off = false;
    let said: string[] = [];
    for (;;) {
      await sleep(this.timing.pollMs);
      const asked = await this.inner.asked();
      // Once the answer is on its way, what appears is the answer and no sign of waiting.
      if ((asked.hit > 0 && asked.open === 0) || Date.now() > until || (asked.hit === 0 && Date.now() > until - this.timing.slowMs)) break;
      if (sign) continue;
      const now = await this.inner.notice();
      const still = await this.inner.asked();
      if (still.open === 0) break;
      said = fresh(before, now);
      sign = said.length > 0 || (now.busy && !before.busy);
      off ||= now.off > before.off;
    }
    await this.inner.mend();
    await this.inner.answer();
    const { hit, sent } = await this.inner.asked();
    const end = await this.inner.notice();
    const with_ = (outcome: FailureOutcome, why: FailureWhy): Judged => ({ outcome, why, said, lost: [], met: hit });
    if (hit === 0) return with_('not-tried', 'not-met');
    if (sentMore(sent, this.usual.asked.sent)) return with_('bad', 'sent-twice');
    if (end.busy && !before.busy) return with_('bad', 'endless');
    if (sign) return with_('well', 'waited');
    if (!this.usual.moved) return with_('undecided', 'quiet-press');
    return off ? with_('undecided', 'only-off') : with_('bad', 'no-sign');
  }

  private async afterFailure(before: Notice, checks: string[], fields: string[]): Promise<Judged> {
    const began = Date.now();
    let now: Notice;
    let said: string[] = [];
    for (;;) {
      await sleep(this.timing.pollMs);
      now = await this.inner.notice();
      said = fresh(before, now);
      const spent = Date.now() - began;
      const spoke = said.some(saysFailure) || (now.signIn && !before.signIn);
      if (spent >= this.timing.patienceMs || (spent >= this.timing.leastMs && spoke && !now.busy)) break;
    }
    const { hit, hitSends, pages } = await this.inner.asked();
    const lost: string[] = [];
    const signIn = now.signIn && !before.signIn;
    // A page that asks to sign in again has nowhere to show the form.
    if (!signIn) for (const name of fields) if ((await this.inner.typedIn(name)) !== 'kept') lost.push(name);
    const with_ = (outcome: FailureOutcome, why: FailureWhy): Judged => ({ outcome, why, said, lost, met: hit });
    if (hit === 0) return with_('not-tried', pages > 0 ? 'page-load' : 'not-met');
    const spoke = said.some((text) => saysFailure(text) && !this.usual.gained.includes(text));
    let confirmed = said.length > 0 && said.every((text) => this.usual.gained.includes(text));
    for (const text of checks) confirmed ||= (await this.inner.seesNow?.(text)) ?? false;
    if (confirmed && !spoke && !signIn) {
      // Without a connection an app may keep the work and send it later, and what was only read may have been kept from before.
      return this.failure === 'offline' || hitSends === 0 || said.some(saysFailure) ? with_('undecided', 'as-usual') : with_('bad', 'said-done');
    }
    // It says that it was done and that something went wrong: the two cannot both be true, and only a person can tell.
    if (confirmed && spoke && hitSends > 0) return with_('undecided', 'unclear');
    if (now.busy && !before.busy) return with_('bad', 'endless');
    if (lost.length > 0) return with_('bad', 'typed-lost');
    if (this.failure === 'session' && signIn) return with_('well', 'asks-sign-in');
    if (spoke) return with_('well', 'said-so');
    if (said.length > 0 || signIn) return with_('undecided', 'other-words');
    return this.usual.moved ? with_('bad', 'nothing-said') : with_('undecided', 'quiet-press');
  }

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
