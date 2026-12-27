import { isCheck, runTest, type RunResult, type StepRecord, type TestCase } from '@qa/core';
import { goCalmly, isHeldCode, SCREEN_MAX, tryMoment, type Moment } from '@qa/personas';
import { stepsMark } from '@qa/proof';
import { FailureDriver, sentMore, TIMING, WatchingDriver, type Asked, type Judged, type NetKind, type Site, type Timing } from './driver';
import { FAILURES, SAID_MAX, type FailureKind, type FailureReport, type FailureResult, type FailureWhy } from './model';

/** Each place costs up to four runs of the test, so each failure is tried at the two presses nearest to the last check. */
export const PLACES = 2;

export type FailureEvent = { type: 'first' } | { type: 'failure'; kind: FailureKind; stepId: string; n: number; of: number };

export interface FailureOptions {
  onEvent?: (event: FailureEvent) => void;
  /** Asked between runs. A try that was stopped is not kept. */
  stopped?: () => boolean;
  now?: () => number;
  timing?: Partial<Timing>;
}

const lastOf = (run: RunResult): StepRecord | undefined => run.attempts.at(-1)?.steps.at(-1);
const screenOf = (record: StepRecord | undefined): Pick<FailureResult, 'url' | 'screen'> => (record ? { url: record.evidence.url, screen: record.evidence.visibleText.replace(/\s+/g, ' ').trim().slice(0, SCREEN_MAX) } : {});
const clip = (texts: readonly string[]): string[] => texts.slice(0, 5).map((text) => text.slice(0, SAID_MAX));

/** The steps up to a press and no further: after a failure the rest of the test has nothing to say. */
const upTo = (test: TestCase, stepId: string): TestCase => ({ ...test, steps: test.steps.slice(0, test.steps.findIndex((step) => step.id === stepId) + 1) });

/**
 * Does a saved test again while something around the app goes wrong. First the ordinary run: a test that
 * does not pass by itself says nothing here. "Bad" is only said about what was seen in two runs. A
 * failure that met no request is "not tried", never "handled well".
 *
 * None of these runs is a run of the test: nothing here reaches its history or its last result.
 * Returns null when it was stopped.
 */
export async function tryFailures(test: TestCase, site: Site, options: FailureOptions = {}): Promise<FailureReport | null> {
  const now = options.now ?? Date.now;
  const stopped = (): boolean => options.stopped?.() ?? false;
  const timing: Timing = { ...TIMING, ...options.timing };
  const report: FailureReport = { at: now(), steps: stepsMark(test), engine: site.kind === 'playwright' ? 'playwright' : 'in-page', results: [], left: 0 };
  const end = (rest: Partial<FailureReport> = {}): FailureReport => ({ ...report, at: now(), ...rest });
  if (!test.steps.some(isCheck)) return end({ why: 'no-checks' });

  options.onEvent?.({ type: 'first' });
  const watching = new WatchingDriver(site);
  const { verdict } = await runTest(test, watching);
  if (stopped()) return null;
  if (verdict.result !== 'passed') return end({ why: 'not-passing', first: { result: verdict.result, reason: verdict.reason, ...(verdict.failedStepId ? { stepId: verdict.failedStepId } : {}) } });

  const presses = test.steps.slice(0, test.steps.findLastIndex(isCheck)).filter((step) => step.kind === 'click').map((step) => step.id).reverse();
  const asking = presses.filter((id) => (watching.usual.get(id)?.asked.asked ?? 0) > 0);
  const signedIn = asking.filter((id) => watching.usual.get(id)?.signedIn);
  const places: Record<FailureKind, string[]> = { slow: asking, offline: asking, api: asking, session: signedIn, double: presses };
  const missing = (kind: FailureKind): FailureWhy => {
    if (presses.length === 0) return 'no-press';
    if (kind === 'session' && asking.length > 0) return 'not-signed-in';
    return presses.some((id) => (watching.usual.get(id)?.asked.pages ?? 0) > 0) ? 'page-load' : 'no-request';
  };
  const plan = FAILURES.flatMap((kind) => places[kind].slice(0, PLACES).map((stepId) => ({ kind, stepId })));
  const left = new Set(FAILURES.flatMap((kind) => places[kind].slice(PLACES)).filter((id) => !plan.some((one) => one.stepId === id))).size;

  for (const kind of FAILURES) {
    if (places[kind].length === 0) report.results.push({ kind, outcome: 'not-tried', why: missing(kind), said: [], met: 0 });
    for (const stepId of places[kind].slice(0, PLACES)) {
      options.onEvent?.({ type: 'failure', kind, stepId, n: plan.findIndex((one) => one.kind === kind && one.stepId === stepId) + 1, of: plan.length });
      const result = kind === 'double' ? await tryTwice(test, site, stepId, watching.unanswered, stopped) : await tryNet(test, site, kind, stepId, watching, timing, stopped);
      if (!result) return null;
      report.results.push(result);
    }
  }
  return end({ left });
}

async function tryNet(test: TestCase, site: Site, kind: NetKind, stepId: string, watched: WatchingDriver, timing: Timing, stopped: () => boolean): Promise<FailureResult | null> {
  const usual = watched.usual.get(stepId);
  if (!usual) return { kind, stepId, outcome: 'undecided', why: 'stopped', said: [], met: 0 };
  const once = async (): Promise<FailureResult> => {
    const driver = new FailureDriver(site, test, kind, stepId, usual, watched.secretFields, timing);
    const run = await runTest(kind === 'slow' ? test : upTo(test, stepId), driver);
    const seen: Judged | undefined = driver.judged.at(-1);
    const { result, reason } = run.verdict;
    const cited = run.attempts.find((attempt) => attempt.number === run.verdict.citedAttempt);
    const failed = cited?.steps.find((record) => record.stepId === run.verdict.failedStepId);
    const base = { kind, stepId, said: clip(seen?.said ?? []), met: seen?.met ?? 0, ...(seen && seen.lost.length > 0 ? { lost: seen.lost } : {}) };
    const undecided = (why: FailureWhy): FailureResult => ({ ...base, outcome: 'undecided', why, ...screenOf(failed ?? lastOf(run)) });
    if (driver.heldBack || isHeldCode(reason)) return undecided('held');
    if (!seen) return undecided('stopped');
    if (seen.outcome === 'not-tried' || seen.outcome === 'bad' || kind !== 'slow') return { ...base, outcome: seen.outcome, why: seen.why, ...(seen.outcome === 'bad' || seen.outcome === 'undecided' ? screenOf(run.attempts.at(-1)?.steps.find((record) => record.stepId === stepId)) : {}) };
    // A slow answer is still an answer: the rest of the test has to go as usual.
    if (result === 'failed' && failed) return { ...base, outcome: 'bad', why: 'broke', ...screenOf(failed), after: { stepId: failed.stepId, note: failed.note } };
    if (result !== 'passed') return undecided('unclear');
    return { ...base, outcome: seen.outcome, why: seen.why };
  };
  const first = await once();
  if (stopped()) return null;
  // "Broke" is already two attempts that failed at the same check.
  if (first.outcome !== 'bad' || first.why === 'broke') return first;
  const second = await once();
  if (stopped()) return null;
  return second.outcome === 'bad' && second.why === first.why ? first : { ...first, outcome: 'undecided', why: 'unclear' };
}

/** The impatient personality's double press, and besides it a count of what was sent. */
async function tryTwice(test: TestCase, site: Site, stepId: string, silent: ReadonlySet<string>, stopped: () => boolean): Promise<FailureResult | null> {
  const moment: Moment = { way: 'double', stepId };
  let heard: Asked | null = null;
  let listening = false;
  // The engine with an ear on it: from the first press on this control until the page has answered both.
  const counting = new Proxy(site, {
    get(target, key) {
      if (key === 'reset') return async (path: string): Promise<void> => { listening = false; heard = null; await target.reset(path); };
      if (key === 'press') return async (...[step, how]: Parameters<Site['press']>) => {
        if (step.id === stepId && !listening) {
          listening = true;
          await target.listen();
        }
        return target.press(step, how);
      };
      if (key === 'answer') return async (): Promise<void> => { await target.answer(); if (listening && !heard) heard = await target.asked(); };
      const value: unknown = Reflect.get(target, key, target);
      return typeof value === 'function' ? (value.bind(target) as unknown) : value;
    },
  });
  const sent = (): string[] => heard?.sent ?? [];
  const base = { kind: 'double' as const, stepId, said: [], met: 0 };
  const go = () => tryMoment(test, counting, moment, silent, stopped);

  const first = await go();
  if (!first) return null;
  const { result } = first;
  const screen = result.saw ? { url: result.saw.url, screen: result.saw.screen } : {};
  const after = result.saw ? { after: { stepId: result.saw.stepId, note: result.saw.note } } : {};
  if (result.outcome === 'bug') return { ...base, outcome: 'bad', why: 'broke', ...screen, ...after };
  if (result.outcome === 'undecided') {
    if (result.why === 'not-done') return { ...base, outcome: 'not-tried', why: 'not-done' };
    return { ...base, outcome: 'undecided', why: result.why ?? 'unclear', ...screen };
  }
  const quick = sent();
  if (!sentMore(quick, [])) return { ...base, outcome: 'well', why: 'once', met: quick.length };
  await goCalmly(test, counting, moment);
  if (stopped()) return null;
  const calm = sent();
  if (!sentMore(quick, calm)) return { ...base, outcome: 'undecided', why: 'same-slowly', met: quick.length };
  const again = await go();
  if (!again) return null;
  return { ...base, met: quick.length, ...(sentMore(sent(), calm) ? { outcome: 'bad', why: 'sent-twice' } : { outcome: 'undecided', why: 'unclear' }) };
}
