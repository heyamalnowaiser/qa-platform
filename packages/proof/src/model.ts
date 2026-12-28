import type { ReasonCode, Result, TestCase } from '@qa/core';

/**
 * "Prove it can fail": a test that passes is only worth something if it would stop passing when the
 * app breaks. So the app is broken on purpose, one controlled fault at a time, inside the test
 * browser only, and the test is run again.
 *
 *  ignored      the app reacts to the press or the typing, but does not do what was asked
 *  stayed       the page that should open does not; the page before it stays on the screen
 *  error-page   the page opens, but shows only an error message instead of its content
 */
export const FAULT_KINDS = ['ignored', 'stayed', 'error-page'] as const;
export type FaultKind = (typeof FAULT_KINDS)[number];

/** Where a fault is put when the test looks at its first page without opening it by a step of its own. */
export const AT_START = 'start';

export interface Fault {
  kind: FaultKind;
  /** The step the fault is put on, or AT_START. */
  stepId: string;
  /** The checks right after that step: the ones that ought to notice. */
  checks: string[];
}

/**
 * caught    a check right after the fault failed: it can fail, and for the right reason
 * missed    the whole test still passed although the app was broken
 * unclear   neither: the test stopped, could not tell, or failed somewhere else
 */
export type FaultOutcome = 'caught' | 'missed' | 'unclear';
export const FAULT_OUTCOMES: readonly FaultOutcome[] = ['caught', 'missed', 'unclear'];

/**
 * Why an outcome is unclear.
 *  stopped      the test could not go on (a button was not found, a step was held, the browser failed)
 *  undecided    the run itself had no verdict
 *  elsewhere    it failed, but at a check that is not right after the fault
 *  not-placed   the fault did not take hold, so the run says nothing
 */
export const UNCLEAR = ['stopped', 'undecided', 'elsewhere', 'not-placed'] as const;
export type UnclearWhy = (typeof UNCLEAR)[number];

export interface FaultResult extends Fault {
  outcome: FaultOutcome;
  why?: UnclearWhy;
  /** The step the run ended at, when it did not pass. */
  endedAt?: string;
  /** Checks right after the fault that held although the app was broken: each noticed nothing by itself. */
  silent: string[];
}

/**
 * proven      every fault that gave a clear answer was caught, and at least one did
 * weak        at least one fault went unnoticed by the whole test
 * not-proven  nothing clear can be said, in either direction
 */
export type ProofOutcome = 'proven' | 'weak' | 'not-proven';
export const PROOF_OUTCOMES: readonly ProofOutcome[] = ['proven', 'weak', 'not-proven'];

/**
 * Why nothing could be proven.
 *  no-checks      the test checks nothing
 *  not-passing    without any fault it did not pass just now, so a failure would prove nothing
 *  no-fault       there is no place where one of our faults fits
 *  all-unclear    faults were tried and none gave a clear answer
 */
export const NOT_PROVEN = ['no-checks', 'not-passing', 'no-fault', 'all-unclear'] as const;
export type NotProvenWhy = (typeof NOT_PROVEN)[number];

/** What is kept with the saved test. Ids and codes only: no text of a page and nothing that was typed. */
export interface Proof {
  at: number;
  /** Which steps this was about. After an edit the proof no longer speaks for the test. */
  steps: string;
  outcome: ProofOutcome;
  why?: NotProvenWhy;
  /** The run without a fault, when it did not pass. */
  first?: { result: Result; reason: ReasonCode; stepId?: string };
  faults: FaultResult[];
  /** Presses and typing after the last check: nothing in the test would show whether they worked. */
  unchecked: string[];
  /** Faults left out because the test has more places than are tried at once. */
  left: number;
}

/** How a step was worded, and what it types (see below). */
const NOT_MARKED = new Set(['source', 'viaMacro', 'value', 'secret']);

/** A short mark of what a test does. Two tests with the same steps have the same mark; it cannot be turned back into the steps. */
export function stepsMark(test: TestCase): string {
  const text = JSON.stringify([
    test.startPath,
    test.steps.map((step) => {
      // What is typed is left out: the mark is kept in files that leave the app, and even a trace of a password has no
      // place there. Values are compared by `sameTyped`, and only where both tests are at hand.
      return Object.entries(step).filter(([key]) => !NOT_MARKED.has(key)).sort(([a], [b]) => (a < b ? -1 : 1));
    }),
  ]);
  let a = 0x811c9dc5;
  let b = 5381;
  for (let i = 0; i < text.length; i++) {
    a = Math.imul(a ^ text.charCodeAt(i), 0x01000193) >>> 0;
    b = (Math.imul(b, 33) + text.charCodeAt(i)) >>> 0;
  }
  return `${a.toString(36)}-${b.toString(36)}`;
}

const typedIn = (test: TestCase): Array<{ value: string; ask: boolean }> => test.steps.flatMap((step) => (step.kind === 'fill' ? [{ value: step.value, ask: step.secret === 'ask' }] : []));

/** Does the second test type what the first one does? A value that is now asked for at every run is no other value: it was only taken out. */
export function sameTyped(was: TestCase, now: TestCase): boolean {
  const [a, b] = [typedIn(was), typedIn(now)];
  return a.length === b.length && a.every((one, i) => b[i]?.ask === true || (!one.ask && one.value === b[i]?.value));
}

/** Do these two do the same, typed values included? Where one of them asks for a value at every run, any value is the right one. */
export const sameTest = (one: TestCase, other: TestCase): boolean => {
  const [a, b] = [typedIn(one), typedIn(other)];
  return stepsMark(one) === stepsMark(other) && a.every((each, i) => each.ask || b[i]?.ask === true || each.value === b[i]?.value);
};

/** Does this proof still speak for the test as it is now? */
export const isCurrent = (proof: Proof, test: TestCase): boolean => proof.steps === stepsMark(test);

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const oneOf = <T extends string>(list: readonly T[], v: unknown): T | undefined => list.find((item) => item === v);
const id = (v: unknown): v is string => typeof v === 'string' && /^[A-Za-z0-9_-]{1,20}$/.test(v);
const ids = (v: unknown): string[] => (Array.isArray(v) ? v.filter(id).slice(0, 200) : []);
const RESULTS: readonly Result[] = ['passed', 'failed', 'inconclusive', 'blocked'];

/** Reads a kept proof from untrusted JSON. Anything that does not add up is no proof at all. */
export function parseProof(v: unknown): Proof | null {
  if (!isObject(v) || typeof v.at !== 'number' || !Number.isFinite(v.at) || typeof v.steps !== 'string' || !/^[a-z0-9]{1,8}-[a-z0-9]{1,8}$/.test(v.steps) || !Array.isArray(v.faults) || v.faults.length > 50) return null;
  const faults: FaultResult[] = [];
  for (const f of v.faults as unknown[]) {
    if (!isObject(f) || !id(f.stepId)) return null;
    const kind = oneOf(FAULT_KINDS, f.kind);
    const outcome = oneOf(FAULT_OUTCOMES, f.outcome);
    if (!kind || !outcome) return null;
    const why = oneOf(UNCLEAR, f.why);
    if (outcome === 'unclear' && !why) return null;
    faults.push({ kind, stepId: f.stepId, checks: ids(f.checks), outcome, silent: ids(f.silent), ...(outcome === 'unclear' && why ? { why } : {}), ...(id(f.endedAt) ? { endedAt: f.endedAt } : {}) });
  }
  const outcome = oneOf(PROOF_OUTCOMES, v.outcome);
  // The word is worked out again from the faults, so an edited file cannot claim more than its own record shows.
  if (!outcome || outcome !== sumUp(faults)) return null;
  const why = oneOf(NOT_PROVEN, v.why);
  if (outcome === 'not-proven' && !why) return null;
  const proof: Proof = { at: v.at, steps: v.steps, outcome, faults, unchecked: ids(v.unchecked), left: typeof v.left === 'number' && v.left > 0 ? Math.floor(v.left) : 0 };
  if (outcome === 'not-proven' && why) proof.why = why;
  if (isObject(v.first)) {
    const result = oneOf(RESULTS, v.first.result);
    if (result && typeof v.first.reason === 'string' && /^[a-z-]{1,40}$/.test(v.first.reason)) proof.first = { result, reason: v.first.reason as ReasonCode, ...(id(v.first.stepId) ? { stepId: v.first.stepId } : {}) };
  }
  return proof;
}

/** What the faults together say. One that went unnoticed outweighs any number that were caught. */
export function sumUp(faults: ReadonlyArray<{ outcome: FaultOutcome }>): ProofOutcome {
  if (faults.some((f) => f.outcome === 'missed')) return 'weak';
  return faults.some((f) => f.outcome === 'caught') ? 'proven' : 'not-proven';
}
