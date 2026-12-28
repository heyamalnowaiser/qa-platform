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
import { hideInRecord, hideSecrets, holdsSecret, secretsIn } from './secrets';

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
  /** True once the user stopped the run: nothing more is pressed, and nothing is tried again. */
  stopped?: () => boolean;
}

/** How long a failed check is left before it is looked at again, when its steps cannot be repeated. */
const SECOND_LOOK_MS = 2000;

const EMPTY_EVIDENCE = (at: number): Evidence => ({ takenAt: at, url: '', title: '', visibleText: '' });

const defaultSleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** Decide what one attempt means. Pure: depends only on the test and its records. */
export function judgeAttempt(test: TestCase, records: StepRecord[]): AttemptOutcome {
  const bad = records.find((r) => r.status !== 'ok');
  if (bad) {
    // A check that fails after a control was replaced may only show that the replacement was the wrong one. The user decides on the repair first.
    if (bad.status === 'check-failed' && records.some((r) => r.note.code === 'healed')) return { result: 'inconclusive', reason: 'repair-unproven', failedStepId: bad.stepId };
    if (bad.status === 'check-failed') return { result: 'failed', reason: 'check-failed', failedStepId: bad.stepId };
    if (bad.status === 'not-found') return { result: 'blocked', reason: 'element-not-found', failedStepId: bad.stepId };
    // It failed and then held a moment later, on the same screen.
    if (bad.status === 'unconfirmed' && bad.note.code === 'held-late') return { result: 'inconclusive', reason: 'attempts-disagree', failedStepId: bad.stepId };
    // The app itself was gone, as after a crash: what is not on the screen of another app says nothing.
    if (bad.status === 'unconfirmed' && bad.note.code === 'app-not-in-front') return { result: 'inconclusive', reason: 'app-not-in-front', failedStepId: bad.stepId };
    // The check held on a page that was empty, an error or a sign-in page: what is missing there says nothing.
    if (bad.status === 'unconfirmed' && bad.note.code.startsWith('page-')) return { result: 'inconclusive', reason: 'page-in-doubt', failedStepId: bad.stepId };
    // The check held on a screen the app had not been seen to change: no evidence either way.
    if (bad.status === 'unconfirmed') return { result: 'inconclusive', reason: 'check-unconfirmed', failedStepId: bad.stepId };
    // The engine stopped on purpose (no approval to change data, a bot check, another site): nobody's bug, and no verdict on the app.
    if (bad.status === 'held') return { result: 'blocked', reason: heldCode(bad.note.code), failedStepId: bad.stepId };
    // The platform cannot do this step. Nothing after it ran, so nothing is known about the app.
    if (bad.status === 'unsupported') return { result: 'blocked', reason: 'step-unsupported', failedStepId: bad.stepId };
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
  'page-in-doubt': null,
  'app-not-in-front': null,
  'repair-unproven': 'test-problem',
  'step-unsupported': 'test-problem',
  'needs-approval': null,
  'bot-check': null,
  'left-site': null,
  'dialog-dismissed': null,
};

function heldCode(code: string): HeldCode {
  return (HELD_CODES as readonly string[]).includes(code) ? (code as HeldCode) : 'needs-approval';
}

const isHeld = (reason: ReasonCode): boolean => (HELD_CODES as readonly string[]).includes(reason);

function sameOutcome(a: AttemptOutcome, b: AttemptOutcome): boolean {
  return a.result === b.result && a.reason === b.reason && a.failedStepId === b.failedStepId;
}

function checkSubject(step: CheckStep): string {
  switch (step.kind) {
    case 'expectValue':
      return step.label;
    case 'expectKeyboard':
      return 'keyboard';
    case 'expectOrder':
      return `${step.first}, ${step.second}`;
    default:
      return step.text;
  }
}

function expectationsFor(test: TestCase, attempt: Attempt): ExpectationResult[] {
  const out: ExpectationResult[] = [];
  for (const step of test.steps) {
    if (!isCheck(step)) continue;
    const record = attempt.steps.find((r) => r.stepId === step.id);
    if (!record || record.status === 'error' || record.status === 'not-found' || record.status === 'unconfirmed' || record.status === 'held' || record.status === 'unsupported') {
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

/** The secrets of one run, and what has to be cleaned when a new one turns up late. */
class Secrets {
  readonly values: string[];
  constructor(
    test: TestCase,
    private readonly driver: Driver,
  ) {
    this.values = secretsIn(test.steps);
    driver.protect?.(this.values);
  }

  /** Records taken before this value was known to be a secret are cleaned again. A picture that showed it is left out. */
  add(value: string, attempts: ReadonlyArray<{ steps: StepRecord[] }>, raw: ReadonlyMap<StepRecord, Evidence>): void {
    if (value === '' || this.values.includes(value)) return;
    this.values.push(value);
    this.driver.protect?.(this.values);
    for (const { steps } of attempts) {
      for (const [i, record] of steps.entries()) {
        const taken = raw.get(record) ?? record.evidence;
        const shown = this.driver.showed?.(taken, value) ?? holdsSecret([taken.url, taken.title, taken.visibleText].join('\n'), [value]);
        const clean = hideInRecord(record, this.values, shown);
        Object.assign(record, clean);
        if (!clean.locator) delete record.locator;
        steps[i] = record;
      }
    }
  }
}

/** A step as events speak of it: what is typed is never repeated, because only the driver learns whether the field is a secret one. */
function spokenOf(step: Step, secrets: readonly string[]): Step {
  const hide = (text: string): string => hideSecrets(text, step.kind === 'fill' ? [...secrets, step.value] : secrets);
  const source = hide(step.source);
  switch (step.kind) {
    case 'open':
      return { ...step, source, path: hide(step.path) };
    case 'click':
      return { ...step, source, target: { name: hide(step.target.name) } };
    case 'fill':
      return { ...step, source, target: { name: hideSecrets(step.target.name, secrets) }, value: '' };
    case 'expectVisible':
    case 'expectHidden':
      return { ...step, source, text: hide(step.text) };
    case 'expectValue':
      return { ...step, source, label: hide(step.label), expected: step.expected.text === undefined ? step.expected : { ...step.expected, text: hide(step.expected.text) } };
    case 'longPress':
    case 'swipe':
      return { ...step, source, target: { name: hide(step.target.name) } };
    case 'expectOrder':
      return { ...step, source, first: hide(step.first), second: hide(step.second) };
    case 'observe':
    case 'scroll':
    case 'pressKey':
    case 'rotate':
    case 'background':
    case 'network':
    case 'expectKeyboard':
      return { ...step, source };
  }
}

/** Actions a visible-check right after them is meant to show the effect of. */
const TOUCHES: ReadonlyArray<Step['kind']> = ['click', 'fill', 'longPress', 'swipe', 'pressKey'];

async function runAttempt(test: TestCase, driver: Driver, number: number, options: RunOptions, secrets: Secrets, earlier: readonly Attempt[], raw: Map<StepRecord, Evidence>): Promise<Attempt> {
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
    if (options.stopped?.()) break;
    options.onEvent?.({ type: 'step-start', attempt: number, step: spokenOf(step, secrets.values), index });
    const startedAt = now();
    // Just before a press or typing, look at what the checks right after it will look for. A text that is
    // already there proves nothing about the press. Opening a page is a fresh load, so it is not looked at.
    if (resetError === null && driver.seesNow && TOUCHES.includes(step.kind)) {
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
        // A failure is looked at twice before it is called one. Steps that sent data are not done again, so the check is.
        if (observation.status === 'check-failed' && number === 1 && driver.sentData?.() && !options.stopped?.()) {
          await sleep(SECOND_LOOK_MS);
          const again = await driver.perform(step);
          // Held only the second time: the two looks disagree, and that is no failure and no pass.
          observation = again.status === 'check-failed' ? again : { ...again, status: again.status === 'ok' ? 'unconfirmed' : again.status, ...(again.status === 'ok' ? { note: { code: 'held-late', params: again.note.params } } : {}) };
        }
      } catch (error) {
        // The error may quote what was being typed, and nobody knows yet whether that is a secret.
        const message = step.kind === 'fill' ? hideSecrets(errorText(error), [step.value]) : errorText(error);
        observation = { status: 'error', note: { code: 'driver-threw', params: { message } } };
      }
    }
    if (step.kind === 'fill' && (step.secret !== undefined || observation.note.code === 'filled-secret')) secrets.add(step.value, [...earlier, { steps: records }], raw);
    let evidence: Evidence;
    try {
      evidence = await driver.capture();
    } catch {
      evidence = EMPTY_EVIDENCE(now());
    }
    const taken: StepRecord = {
      stepId: step.id,
      index,
      kind: step.kind,
      status: observation.status,
      note: observation.note,
      startedAt,
      durationMs: Math.max(0, now() - startedAt),
      evidence,
    };
    if (observation.locator) taken.locator = observation.locator;
    if (observation.observed) taken.observed = observation.observed;
    if (observation.status === 'ok' && heldBefore.has(step.id)) taken.heldBefore = true;
    // The driver hides what it gathers; this is the same rule once more over everything that is kept.
    const record = hideInRecord(taken, secrets.values);
    raw.set(record, evidence);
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
 * twice for something the user has not approved would be wrong. Steps that sent
 * data are never done again either: nobody wants a second order. A check that
 * failed then was looked at twice on the same screen (see runAttempt).
 */
export async function runTest(test: TestCase, driver: Driver, options: RunOptions = {}): Promise<RunResult> {
  const now = options.now ?? Date.now;
  const startedAt = now();
  const secrets = new Secrets(test, driver);
  /** The evidence as the driver gave it, so a driver can be asked about it again. Never leaves this function. */
  const raw = new Map<StepRecord, Evidence>();
  const attempts: Attempt[] = [await runAttempt(test, driver, 1, options, secrets, [], raw)];
  const first = attempts[0];
  const sent = driver.sentData?.() ?? false;
  const again = first !== undefined && !options.stopped?.();
  if (again && !sent && first.outcome.result !== 'passed' && first.outcome.reason !== 'no-checks' && first.outcome.reason !== 'needs-judgement' && first.outcome.reason !== 'step-unsupported' && !isHeld(first.outcome.reason)) {
    attempts.push(await runAttempt(test, driver, 2, options, secrets, attempts, raw));
  }
  const verdict = judgeRun(test, attempts);
  if (sent && first && first.outcome.result !== 'passed' && !isHeld(first.outcome.reason)) verdict.notRepeated = true;
  // A check may be worded with the secret itself ("Hello <password>"): judged as written, kept without it.
  for (const expectation of verdict.expectations) expectation.text = hideSecrets(expectation.text, secrets.values);
  return { testId: test.id, driver: driver.kind, startedAt, finishedAt: now(), attempts, verdict };
}
