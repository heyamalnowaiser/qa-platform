import {
  HELD_CODES,
  isCheck,
  type Attempt,
  type CheckStep,
  type AttemptOutcome,
  type Cause,
  type Driver,
  type Evidence,
  type ExpectationResult,
  type HeldCode,
  type ReasonCode,
  type RunResult,
  type Step,
  type StepObservation,
  type StepRecord,
  type TestCase,
  type Verdict,
} from './model';

export type RunEvent =
  | { type: 'attempt-start'; attempt: number }
  | { type: 'step-start'; attempt: number; step: Step; index: number }
  | { type: 'step-end'; attempt: number; record: StepRecord }
  | { type: 'attempt-end'; attempt: Attempt };

export interface RunOptions {
  onEvent?: (event: RunEvent) => void;
  /** Pause after each step so a person can follow a live run. */
  stepDelayMs?: number;
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
}

const EMPTY_EVIDENCE = (at: number): Evidence => ({ takenAt: at, url: '', title: '', visibleText: '' });

const defaultSleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** Decide what one attempt means. Pure: depends only on the test and its records. */
export function judgeAttempt(test: TestCase, records: StepRecord[]): AttemptOutcome {
  const bad = records.find((r) => r.status !== 'ok');
  if (bad) {
    if (bad.status === 'check-failed') return { result: 'failed', reason: 'check-failed', failedStepId: bad.stepId };
    if (bad.status === 'not-found') return { result: 'blocked', reason: 'element-not-found', failedStepId: bad.stepId };
    // The check held on a screen the app had not been seen to change: no evidence either way.
    if (bad.status === 'unconfirmed') return { result: 'inconclusive', reason: 'check-unconfirmed', failedStepId: bad.stepId };
    // The engine stopped on purpose (no approval to change data, a bot check, another site): nobody's bug, and no verdict on the app.
    if (bad.status === 'held') return { result: 'blocked', reason: heldCode(bad.note.code), failedStepId: bad.stepId };
    return { result: 'blocked', reason: 'driver-error', failedStepId: bad.stepId };
  }
  // No evidence means "inconclusive", never "passed".
  if (!test.steps.some(isCheck)) {
    // An "observe" step shows a person what happened; only they can judge it.
    if (test.steps.some((s) => s.kind === 'observe')) return { result: 'inconclusive', reason: 'needs-judgement' };
    return { result: 'inconclusive', reason: 'no-checks' };
  }
  return { result: 'passed', reason: 'all-checks-held' };
}

const CAUSE_BY_REASON: Record<ReasonCode, Cause | null> = {
  'all-checks-held': null,
  'check-failed': 'product-bug',
  'no-checks': 'test-problem',
  'element-not-found': 'test-problem',
  'driver-error': 'environment-problem',
  'attempts-disagree': 'test-problem',
  'needs-judgement': null,
  'check-unconfirmed': null,
  'needs-approval': null,
  'bot-check': null,
  'left-site': null,
};

function heldCode(code: string): HeldCode {
  return (HELD_CODES as readonly string[]).includes(code) ? (code as HeldCode) : 'needs-approval';
}

const isHeld = (reason: ReasonCode): boolean => (HELD_CODES as readonly string[]).includes(reason);

function sameOutcome(a: AttemptOutcome, b: AttemptOutcome): boolean {
  return a.result === b.result && a.reason === b.reason && a.failedStepId === b.failedStepId;
}

function checkSubject(step: CheckStep): string {
  return step.kind === 'expectValue' ? step.label : step.text;
}

function expectationsFor(test: TestCase, attempt: Attempt): ExpectationResult[] {
  const out: ExpectationResult[] = [];
  for (const step of test.steps) {
    if (!isCheck(step)) continue;
    const record = attempt.steps.find((r) => r.stepId === step.id);
    if (!record || record.status === 'error' || record.status === 'not-found' || record.status === 'unconfirmed' || record.status === 'held') {
      out.push({ stepId: step.id, kind: step.kind, text: checkSubject(step), outcome: 'not-evaluated', evidenceStepIds: [], attempt: attempt.number });
      continue;
    }
    // The check's own record plus the last action before it: what was done, and what was seen.
    const cited = [step.id];
    for (let i = record.index - 1; i >= 0; i--) {
      const prev = attempt.steps[i];
      const prevStep = test.steps[i];
      if (prev && prevStep && !isCheck(prevStep)) {
        cited.unshift(prev.stepId);
        break;
      }
    }
    const result: ExpectationResult = {
      stepId: step.id,
      kind: step.kind,
      text: checkSubject(step),
      outcome: record.status === 'ok' ? 'met' : 'not-met',
      evidenceStepIds: cited,
      attempt: attempt.number,
    };
    if (record.status === 'ok' && record.heldBefore) result.weak = true;
    out.push(result);
  }
  return out;
}

/** Combine attempts into the final verdict (principles 1, 2 and 3 of the spec). */
export function judgeRun(test: TestCase, attempts: Attempt[]): Verdict {
  const first = attempts[0];
  if (!first) throw new Error('judgeRun needs at least one attempt');
  const last = attempts[attempts.length - 1] ?? first;

  let cited = last;
  let outcome = last.outcome;
  if (attempts.length > 1 && !sameOutcome(first.outcome, last.outcome)) {
    const errored = attempts.find((a) => a.outcome.reason === 'driver-error');
    if (errored) {
      // Evidence of an environment failure outranks a disagreement.
      cited = errored;
      outcome = errored.outcome;
    } else {
      cited = attempts.find((a) => a.outcome.result !== 'passed') ?? last;
      outcome = { result: 'inconclusive', reason: 'attempts-disagree', failedStepId: cited.outcome.failedStepId };
    }
  }

  const expectations = expectationsFor(test, cited);
  // Guard for principle 1: a pass must cite evidence for every expectation.
  if (outcome.result === 'passed' && expectations.some((e) => e.outcome !== 'met' || e.evidenceStepIds.length === 0)) {
    outcome = { result: 'inconclusive', reason: 'no-checks' };
  }

  const verdict: Verdict = {
    result: outcome.result,
    reason: outcome.reason,
    cause: CAUSE_BY_REASON[outcome.reason],
    expectations,
    citedAttempt: cited.number,
    attempts: attempts.length,
  };
  if (outcome.failedStepId) verdict.failedStepId = outcome.failedStepId;
  return verdict;
}

async function runAttempt(test: TestCase, driver: Driver, number: number, options: RunOptions): Promise<Attempt> {
  const now = options.now ?? Date.now;
  const sleep = options.sleep ?? defaultSleep;
  const records: StepRecord[] = [];
  options.onEvent?.({ type: 'attempt-start', attempt: number });

  let resetError: string | null = null;
  try {
    await driver.reset(test.startPath);
  } catch (error) {
    resetError = errorText(error);
  }

  /** Visible-checks whose text was already on the screen before the press they follow. */
  const heldBefore = new Set<string>();

  for (const [index, step] of test.steps.entries()) {
    options.onEvent?.({ type: 'step-start', attempt: number, step, index });
    const startedAt = now();
    // Just before a press or typing, look at what the checks right after it will look for. A text that is
    // already there proves nothing about the press. Opening a page is a fresh load, so it is not looked at.
    if (resetError === null && driver.seesNow && (step.kind === 'click' || step.kind === 'fill')) {
      heldBefore.clear();
      for (let ahead = index + 1; ahead < test.steps.length; ahead++) {
        const next = test.steps[ahead];
        if (!next || !isCheck(next)) break;
        if (next.kind !== 'expectVisible') continue;
        try {
          if (await driver.seesNow(next.text)) heldBefore.add(next.id);
        } catch {
          // Not knowing is not a mark: the check is judged as usual.
        }
      }
    } else if (!isCheck(step)) heldBefore.clear();
    let observation: StepObservation;
    if (resetError !== null) {
      observation = { status: 'error', note: { code: 'reset-failed', params: { message: resetError } } };
    } else {
      try {
        observation = await driver.perform(step);
      } catch (error) {
        observation = { status: 'error', note: { code: 'driver-threw', params: { message: errorText(error) } } };
      }
    }
    let evidence: Evidence;
    try {
      evidence = await driver.capture();
    } catch {
      evidence = EMPTY_EVIDENCE(now());
    }
    const record: StepRecord = {
      stepId: step.id,
      index,
      kind: step.kind,
      status: observation.status,
      note: observation.note,
      startedAt,
      durationMs: Math.max(0, now() - startedAt),
      evidence,
    };
    if (observation.locator) record.locator = observation.locator;
    if (observation.observed) record.observed = observation.observed;
    if (observation.status === 'ok' && heldBefore.has(step.id)) record.heldBefore = true;
    records.push(record);
    options.onEvent?.({ type: 'step-end', attempt: number, record });
    if (observation.status !== 'ok') break;
    if (options.stepDelayMs) await sleep(options.stepDelayMs);
  }

  const attempt: Attempt = { number, steps: records, outcome: judgeAttempt(test, records) };
  options.onEvent?.({ type: 'attempt-end', attempt });
  return attempt;
}

/**
 * Run a test on any driver. A non-passing first attempt is re-run once before
 * anything is called a bug; a test with no checks is not re-run because the
 * result cannot change, and a held step is not tried again: asking a real site
 * twice for something the user has not approved would be wrong.
 */
export async function runTest(test: TestCase, driver: Driver, options: RunOptions = {}): Promise<RunResult> {
  const now = options.now ?? Date.now;
  const startedAt = now();
  const attempts: Attempt[] = [await runAttempt(test, driver, 1, options)];
  const first = attempts[0];
  if (first && first.outcome.result !== 'passed' && first.outcome.reason !== 'no-checks' && first.outcome.reason !== 'needs-judgement' && !isHeld(first.outcome.reason)) {
    attempts.push(await runAttempt(test, driver, 2, options));
  }
  return {
    testId: test.id,
    driver: driver.kind,
    startedAt,
    finishedAt: now(),
    attempts,
    verdict: judgeRun(test, attempts),
  };
}
