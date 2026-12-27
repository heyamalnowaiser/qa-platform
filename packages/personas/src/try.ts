import { isCheck, runTest, type Driver, type RunResult, type StepRecord, type TestCase } from '@qa/core';
import { stepsMark } from '@qa/proof';
import { PersonaDriver, type PersonaDriverOptions, type PersonaSite } from './driver';
import { isHeldCode, SCREEN_MAX, type Moment, type MomentResult, type Persona, type PersonaReport, type Saw, type UndecidedWhy, type Way } from './model';
import { planMoments } from './plan';

export type PersonaEvent = { type: 'first' } | { type: 'moment'; moment: Moment; n: number; of: number };

export interface PersonaOptions {
  onEvent?: (event: PersonaEvent) => void;
  /** Asked between runs. A try that was stopped is not kept. */
  stopped?: () => boolean;
  now?: () => number;
}

/** The step the run ended at, as it was recorded. */
function endOf(run: RunResult): StepRecord | undefined {
  const cited = run.attempts.find((attempt) => attempt.number === run.verdict.citedAttempt);
  return cited?.steps.find((record) => record.stepId === run.verdict.failedStepId) ?? cited?.steps.at(-1);
}

function sawOf(run: RunResult): Saw | undefined {
  const end = endOf(run);
  return end ? { stepId: end.stepId, note: end.note, url: end.evidence.url, screen: end.evidence.visibleText.replace(/\s+/g, ' ').trim().slice(0, SCREEN_MAX) } : undefined;
}

/**
 * What a run says about one moment, before the calm run is asked.
 * "suspect": a check of the test failed twice, or a control could not be used at all, twice.
 */
export function weigh(run: RunResult, driver: Pick<PersonaDriver, 'placed' | 'hard' | 'heldBack'>): 'fine' | 'suspect' | UndecidedWhy {
  const { result, reason } = run.verdict;
  if (isHeldCode(reason)) return 'held';
  if (result === 'passed') return driver.placed ? 'fine' : 'not-done';
  // Something was kept from being sent, so what the page did next may be our doing.
  if (driver.heldBack) return 'held';
  if (driver.hard && run.attempts.length > 1) return 'suspect';
  if (!driver.placed) return 'not-done';
  if (result === 'failed') return 'suspect';
  return result === 'blocked' ? 'stopped' : 'unclear';
}

/** One go through the test with one thing done differently (or nothing, for null). */
async function goOnce(test: TestCase, driver: Driver & PersonaSite, moment: Moment | null, how: PersonaDriverOptions = {}): Promise<{ run: RunResult; as: PersonaDriver }> {
  const as = new PersonaDriver(driver, test, moment, how);
  return { run: await runTest(test, as), as };
}

/** The same thing done slowly, as a calm person would. */
export const goCalmly = async (test: TestCase, driver: Driver & PersonaSite, moment: Moment): Promise<RunResult> => (await goOnce(test, driver, moment, { calm: true })).run;

/**
 * One moment, judged. Whatever fails twice is done once more calmly; only when that passes is it the
 * haste, the address or the mouse that made the difference. Null when it was stopped.
 * The failure simulation (@qa/failures) uses this as it is for its double press.
 */
export async function tryMoment(test: TestCase, driver: Driver & PersonaSite, moment: Moment, silent: ReadonlySet<string>, stopped: () => boolean = () => false): Promise<{ result: MomentResult; as: PersonaDriver } | null> {
  let { run, as } = await goOnce(test, driver, moment, { silent });
  if (stopped()) return null;
  if (as.late) {
    // There were no two quick presses on the control. That says nothing about the app, so it is done once more.
    ({ run, as } = await goOnce(test, driver, moment, { silent }));
    if (stopped()) return null;
  }
  let said = weigh(run, as);
  if (said === 'suspect') {
    const { result } = (await goCalmly(test, driver, moment)).verdict;
    if (stopped()) return null;
    said = result === 'passed' ? 'suspect' : result === 'failed' ? 'same-slowly' : 'unclear';
  }
  const saw = sawOf(run);
  if (said === 'fine') return { as, result: { ...moment, outcome: 'fine' } };
  if (said === 'suspect' && saw) return { as, result: { ...moment, outcome: 'bug', saw, ...(as.hard ? { fact: as.hard } : {}) } };
  return { as, result: { ...moment, outcome: 'undecided', why: said === 'suspect' ? 'unclear' : said, ...(saw ? { saw } : {}) } };
}

/**
 * Does a saved test again as one personality. First the ordinary run: a test that does not pass by
 * itself says nothing about a personality. Then one difference at a time. Whatever then fails twice is
 * done once more calmly; only when that passes is it the haste, the address or the mouse that made the
 * difference, and only then it is called a bug.
 *
 * None of these runs is a run of the test: nothing here reaches its history or its last result.
 * Returns null when it was stopped.
 */
export async function tryPersona(test: TestCase, driver: Driver & PersonaSite, persona: Persona, options: PersonaOptions = {}): Promise<PersonaReport | null> {
  const now = options.now ?? Date.now;
  const stopped = (): boolean => options.stopped?.() ?? false;
  const can = (way: Way): boolean => (way === 'back' ? !!driver.backAndForth : way === 'keys' ? !!driver.type : way === 'reload' ? !!driver.reload : true);
  const plan = planMoments(test, persona, can);
  const report: PersonaReport = { persona, at: now(), steps: stepsMark(test), engine: driver.kind === 'playwright' ? 'playwright' : 'in-page', moments: [], advice: [], left: plan.left, cannot: plan.cannot };
  const end = (rest: Partial<PersonaReport> = {}): PersonaReport => ({ ...report, at: now(), ...rest });
  if (!test.steps.some(isCheck)) return end({ why: 'no-checks', left: 0 });

  options.onEvent?.({ type: 'first' });
  const first = await goOnce(test, driver, null, { look: persona === 'new' });
  if (stopped()) return null;
  if (first.run.verdict.result !== 'passed') {
    const { result, reason, failedStepId } = first.run.verdict;
    return end({ why: 'not-passing', first: { result, reason, ...(failedStepId ? { stepId: failedStepId } : {}) }, left: 0 });
  }
  report.advice.push(...first.as.advice);
  if (plan.moments.length === 0) return end({ why: 'nothing-to-do' });

  for (const [i, moment] of plan.moments.entries()) {
    options.onEvent?.({ type: 'moment', moment, n: i + 1, of: plan.moments.length });
    const done = await tryMoment(test, driver, moment, first.as.unanswered, stopped);
    if (!done) return null;
    const { as, result } = done;
    for (const one of as.advice) if (!report.advice.some((known) => known.stepId === one.stepId && known.code === one.code)) report.advice.push(one);
    if (as.tabs > 0) report.tabs = (report.tabs ?? 0) + as.tabs;
    report.moments.push(result);
  }
  return end();
}
