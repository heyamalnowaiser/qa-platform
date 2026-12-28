import type { Evidence, Step, StepObservation, TestCase } from '@qa/core';
import type { ClickStep, How, Pressed } from '@qa/personas';
import { describe, expect, it } from 'vitest';
import { saysFailure, sentMore, type Asked, type NetKind, type Notice, type Site } from './driver';
import { FAILURES, failureState, parseFailures, wordFor, type FailureKind, type FailureReport, type FailureResult } from './model';
import { tryFailures } from './try';

const click = (id: string, name: string): Step => ({ id, kind: 'click', source: '', target: { name } });
const typed = (id: string, name: string, value: string): Step => ({ id, kind: 'fill', source: '', target: { name }, value });
const sees = (id: string, text: string): Step => ({ id, kind: 'expectVisible', source: '', text });
const test = (...steps: Step[]): TestCase => ({ id: 't', title: 't', locale: 'en', appId: 'a', startPath: 'home', source: '', steps });
const SEND = test(typed('s1', 'Note', 'milk'), click('s2', 'Send'), sees('s3', 'Sent'));

/** A page with one button that asks the server. `on` says what the page shows when that goes wrong. */
interface Rules {
  on?: Partial<Record<NetKind, { texts?: string[]; busy?: boolean; signIn?: boolean; loses?: boolean; sends?: number }>>;
  /** What the page shows while it waits for a slow answer. */
  waiting?: string[];
  reads?: boolean;
  silent?: boolean;
  asks?: number;
  pages?: number;
  signedIn?: boolean;
  held?: boolean;
  heldBack?: boolean;
  /** Requests a quick double press sends. */
  twice?: number;
  /** Only the first of two tries goes wrong. */
  once?: boolean;
}
class FakeSite implements Site {
  readonly kind = 'in-page' as const;
  texts = ['Shop'];
  resets = 0;
  private seen: Asked = { asked: 0, pages: 0, hit: 0, hitSends: 0, open: 0, sent: [] };
  private failure: NetKind | null = null;
  private busy = false;
  private signIn = false;
  private note = '';
  private failures = 0;
  constructor(readonly rules: Rules = {}) {}
  get signedIn(): boolean {
    return this.rules.signedIn ?? false;
  }
  async reset(): Promise<void> {
    this.resets++;
    this.texts = ['Shop'];
    this.busy = false;
    this.signIn = false;
    this.note = '';
    this.failure = null;
  }
  private said = (status: StepObservation['status'], code = 'x'): StepObservation => ({ status, note: { code, params: {} } });
  async perform(step: Step): Promise<StepObservation> {
    if (step.kind === 'click') return this.press(step, 'once');
    if (step.kind === 'fill') this.note = step.value;
    if (step.kind === 'expectVisible') return this.said(this.texts.includes(step.text) ? 'ok' : 'check-failed');
    return this.said('ok');
  }
  async press(step: ClickStep, how: How): Promise<Pressed> {
    if (this.rules.held) return this.said('held', 'needs-approval');
    const { failure, rules } = this;
    const asks = rules.asks ?? 1;
    const wrong = failure && asks > 0 ? (rules.on?.[failure] ?? { texts: ['Sorry, that did not work'] }) : null;
    const mark = `${step.target.name}`;
    const sends = failure === 'slow' ? (wrong?.sends ?? 1) : how === 'twice' ? (rules.twice ?? 1) : 1;
    this.seen.asked += asks;
    this.seen.pages += rules.pages ?? 0;
    if (asks > 0 && !rules.reads) for (let i = 0; i < sends; i++) this.seen.sent.push(mark);
    if (failure && asks > 0) {
      this.failures++;
      this.seen.hit++;
      if (!rules.reads) this.seen.hitSends++;
    }
    const ok = (): void => void (rules.silent ? undefined : this.texts.push('Sent'));
    if (!wrong || !failure || (rules.once && this.failures > 1)) ok();
    else if (failure === 'slow') {
      this.seen.open++;
      if (rules.waiting) this.texts.push(...rules.waiting);
      setTimeout(() => {
        this.seen.open--;
        if (!wrong.loses) ok();
      }, 30);
    } else {
      this.texts.push(...(wrong.texts ?? []));
      this.busy = wrong.busy ?? false;
      this.signIn = wrong.signIn ?? false;
      if (wrong.loses) this.note = '';
    }
    return this.said('ok');
  }
  answer = async (): Promise<void> => undefined;
  isThere = async (): Promise<boolean> => true;
  follow = async (): Promise<null> => null;
  look = async (): Promise<null> => null;
  heldBack = (): boolean => this.rules.heldBack ?? false;
  seesNow = async (text: string): Promise<boolean> => this.texts.includes(text);
  capture = async (): Promise<Evidence> => ({ takenAt: 0, url: 'u', title: '', visibleText: this.texts.join(' ') });
  listen = async (): Promise<void> => void (this.seen = { asked: 0, pages: 0, hit: 0, hitSends: 0, open: 0, sent: [] });
  asked = async (): Promise<Asked> => ({ ...this.seen, sent: [...this.seen.sent] });
  cause = async (kind: NetKind): Promise<void> => void (this.failure = kind);
  mend = async (): Promise<void> => void (this.failure = null);
  notice = async (): Promise<Notice> => ({ texts: [...this.texts], busy: this.busy, signIn: this.signIn, off: 0 });
  typedIn = async (): Promise<'kept' | 'empty'> => (this.note ? 'kept' : 'empty');
}
const FAST = { slowMs: 30, patienceMs: 25, leastMs: 5, pollMs: 4 };
const go = async (rules: Rules, one = SEND): Promise<FailureReport> => (await tryFailures(one, new FakeSite(rules), { timing: FAST, now: () => 7 })) as FailureReport;
const at = (report: FailureReport, kind: FailureKind): Pick<FailureResult, 'outcome' | 'why'> | undefined => {
  const found = report.results.find((one) => one.kind === kind);
  return found && { outcome: found.outcome, why: found.why };
};

describe('what counts as handled well, badly, undecided or not tried', () => {
  it('an app that says so is fine, and every failure has its line', async () => {
    const report = await go({ waiting: ['Please wait'], signedIn: true, on: { session: { texts: ['Sign in'], signIn: true } } });
    expect(report.results.map((one) => [one.kind, one.outcome, one.why])).toEqual([['slow', 'well', 'waited'], ['offline', 'well', 'said-so'], ['session', 'well', 'asks-sign-in'], ['api', 'well', 'said-so'], ['double', 'well', 'once']]);
    expect(failureState(report, SEND)).toBe('well');
    expect(parseFailures(JSON.parse(JSON.stringify(report)))).toEqual(report);
  });
  const table: Array<[string, Rules, FailureKind, FailureResult['outcome'], FailureResult['why']]> = [
    ['refused, yet confirmed', { on: { api: { texts: ['Sent'] } } }, 'api', 'bad', 'said-done'],
    ['refused, and it says both that it was sent and that it was not', { on: { api: { texts: ['Sent', 'Sorry, that did not work'] } } }, 'api', 'undecided', 'unclear'],
    ['refused, but only something was read', { reads: true, on: { api: { texts: ['Sent'] } } }, 'api', 'undecided', 'as-usual'],
    ['offline and confirmed: it may be sent later', { on: { offline: { texts: ['Sent'] } } }, 'offline', 'undecided', 'as-usual'],
    ['waits for ever', { on: { api: { texts: ['Loading'], busy: true } } }, 'api', 'bad', 'endless'],
    ['says nothing', { on: { offline: { texts: [] } } }, 'offline', 'bad', 'nothing-said'],
    ['says nothing, as always', { silent: true, on: { offline: { texts: [] } } }, 'offline', 'undecided', 'quiet-press'],
    ['loses what was typed', { on: { api: { texts: ['Sorry, an error'], loses: true } } }, 'api', 'bad', 'typed-lost'],
    ['says something nobody knows', { on: { api: { texts: ['E-17'] } } }, 'api', 'undecided', 'other-words'],
    ['no sign of waiting', {}, 'slow', 'bad', 'no-sign'],
    ['sent again while it waited', { waiting: ['Please wait'], on: { slow: { sends: 2 } } }, 'slow', 'bad', 'sent-twice'],
    ['the late answer is thrown away', { waiting: ['Please wait'], on: { slow: { loses: true } } }, 'slow', 'bad', 'broke'],
    ['a quick double press sends twice', { twice: 2 }, 'double', 'undecided', 'same-slowly'],
    ['something was kept from being sent', { heldBack: true }, 'api', 'undecided', 'held'],
    ['nothing is asked', { asks: 0 }, 'api', 'not-tried', 'no-request'],
    ['a whole page is opened', { asks: 0, pages: 1 }, 'offline', 'not-tried', 'page-load'],
    ['nobody is signed in', {}, 'session', 'not-tried', 'not-signed-in'],
    ['bad only once', { once: true, on: { api: { texts: [] } } }, 'api', 'undecided', 'unclear'],
  ];
  // The one-page fake sends at every calm press as well, so its double press can only be "the same slowly"; the seeded set has the real thing.
  for (const [what, rules, kind, outcome, why] of table)
    it(`${what}: ${outcome} (${why})`, async () => {
      if (rules.silent) {
        const quiet = test(typed('s1', 'Note', 'milk'), click('s2', 'Send'), sees('s3', 'Shop'));
        expect(at(await go(rules, quiet), kind)).toEqual({ outcome, why });
      } else if (rules.once) {
        // Only this failure is looked at: the count of tries is shared by all of them.
        const site = new FakeSite({ on: { api: { texts: [] } } });
        const real = site.cause;
        let tries = 0;
        site.cause = async (each) => (each === 'api' && ++tries > 1 ? undefined : real(each));
        const report = (await tryFailures(SEND, site, { timing: FAST })) as FailureReport;
        expect(at(report, 'api')).toEqual({ outcome, why });
      } else expect(at(await go(rules), kind)).toEqual({ outcome, why });
    });

  it('a test that is held or fails by itself says nothing about failures', async () => {
    expect(await go({ held: true })).toMatchObject({ why: 'not-passing', first: { result: 'blocked', reason: 'needs-approval' }, results: [] });
    expect(await go({}, test(click('s1', 'Send')))).toMatchObject({ why: 'no-checks', results: [] });
    const none = await go({}, test(sees('s1', 'Shop')));
    expect(none.results.map((one) => [one.outcome, one.why])).toEqual(FAILURES.map(() => ['not-tried', 'no-press']));
    expect(wordFor(none.results)).toBe('not-tried');
  });
  it('stopped: nothing is kept', async () => {
    expect(await tryFailures(SEND, new FakeSite(), { timing: FAST, stopped: () => true })).toBeNull();
  });
});

describe('a kept report', () => {
  it('is dropped when it claims something it cannot have seen', async () => {
    const report = await go({});
    const bend = (change: (copy: FailureReport) => void): unknown => {
      const copy = JSON.parse(JSON.stringify(report)) as FailureReport;
      change(copy);
      return parseFailures(copy);
    };
    expect(bend((copy) => (copy.results = copy.results.filter((one) => one.outcome !== 'not-tried')))).toBeNull();
    expect(bend((copy) => copy.results.forEach((one) => (one.met = 0)))).toBeNull();
    expect(bend((copy) => copy.results.forEach((one) => Object.assign(one, { outcome: 'well', why: 'no-request' })))).toBeNull();
    expect(failureState(report, test(click('x', 'Other')))).toBe('old');
  });
  it('knows failure words in both languages, and not those of a success', () => {
    for (const text of ['Something went wrong', 'No connection. Check your internet and try again', 'Could not save', 'تعذر الحفظ', 'حدث خطأ، حاول مرة أخرى', 'انتهت الجلسة', 'ما فيه اتصال']) expect(saysFailure(text), text).toBe(true);
    for (const text of ['Order placed', 'Welcome back', 'Added to cart', 'Terror films', 'تم استلام طلبك', 'أهلاً بك من', 'تمت الإضافة للسلة']) expect(saysFailure(text), text).toBe(false);
  });
  it('counts what was sent more often than usual', () => {
    expect(sentMore(['a', 'a'], ['a'])).toBe(true);
    expect(sentMore(['a', 'a'], ['a', 'a'])).toBe(false);
    expect(sentMore(['a', 'b'], [])).toBe(false);
  });
});
