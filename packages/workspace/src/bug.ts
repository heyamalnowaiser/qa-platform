import type { Result, RunResult, TestCase } from '@qa/core';
import { stepsMark } from '@qa/proof';
import type { SavedRun, SavedTest } from './workspace';

/**
 * A test made from a bug report is read the other way round until the bug was seen once: it checks what
 * should happen, so it has to FAIL while the bug is there. A pass before that is not good news. It says
 * that the report could not be reproduced, and it is never shown or counted as a pass.
 */

export interface FromBug {
  /** The issue it was made from. */
  issueId: string;
  at: number;
  /** Texts the report says the bug shows, without passwords. */
  saw: string[];
  /** The first time the bug was seen with these steps. Other steps are another test: it has to be seen again. */
  seen?: { at: number; steps: string };
}

export type BugAnswer =
  /** The expected result did not come: the bug is there. */
  | 'reproduced'
  /** It failed, but the text the report speaks of was not on the screen. Maybe the same bug, maybe another one. */
  | 'other-failure'
  /** It passed and the bug was never seen with these steps. */
  | 'not-reproduced'
  /** It passes, and the same steps showed the bug before. */
  | 'fixed'
  /** Blocked or inconclusive. */
  | 'undecided';

export function bugAnswer(bug: Pick<FromBug, 'seen'>, run: Pick<SavedRun, 'at' | 'result' | 'cause' | 'sawBug'>, steps: string): BugAnswer {
  if (run.result === 'failed' && run.cause === 'product-bug') return run.sawBug === false ? 'other-failure' : 'reproduced';
  if (run.result === 'passed') return bug.seen && bug.seen.steps === steps && bug.seen.at <= run.at ? 'fixed' : 'not-reproduced';
  return 'undecided';
}

/** What the last run says about the report a saved test was made from. Null for any other test, and before the first run. */
export const savedBugAnswer = (saved: Pick<SavedTest, 'fromBug' | 'lastRun' | 'test'>): BugAnswer | null => (saved.fromBug && saved.lastRun ? bugAnswer(saved.fromBug, saved.lastRun, stepsMark(saved.test)) : null);

/** The result a run counts with. A report that was not reproduced counts as "inconclusive": a pass would be good news that nobody checked. */
export const runCounts = (saved: Pick<SavedTest, 'fromBug' | 'test'>, run: SavedRun): Result => (saved.fromBug && bugAnswer(saved.fromBug, run, run.steps ?? stepsMark(saved.test)) === 'not-reproduced' ? 'inconclusive' : run.result);
export const resultOf = (saved: Pick<SavedTest, 'fromBug' | 'lastRun' | 'test'>): Result | null => (saved.lastRun ? runCounts(saved, saved.lastRun) : null);

/**
 * Does a run still speak for the test as it is now? The one place that decides it. "unknown": the run is from a version
 * that did not write down which steps ran. It is shown as it is, and never counts for a release or for trust.
 */
export function speaksFor(saved: Pick<SavedTest, 'test' | 'typed'>, run: SavedRun): 'yes' | 'no' | 'unknown' {
  if (run.typed !== saved.typed) return 'no';
  return run.steps === undefined ? 'unknown' : run.steps === stepsMark(saved.test) ? 'yes' : 'no';
}

/** "changed": not run since its steps changed. */
export type Standing = Result | 'changed';
/** Where a test stands now, for every place that shows or counts it. A failure is not forgotten by editing the test: only a newer run takes it back. */
export function standingOf(saved: Pick<SavedTest, 'fromBug' | 'lastRun' | 'test' | 'typed'>): Standing | null {
  const result = resultOf(saved);
  return saved.lastRun && result !== 'failed' && speaksFor(saved, saved.lastRun) === 'no' ? 'changed' : result;
}

/** Was a text of the report on the screen when the check failed? Undefined when the report names none, or nothing failed. */
export function sawBug(bug: Pick<FromBug, 'saw'>, run: RunResult): boolean | undefined {
  if (run.verdict.result !== 'failed' || bug.saw.length === 0) return undefined;
  const record = run.attempts.find((a) => a.number === run.verdict.citedAttempt)?.steps.find((r) => r.stepId === run.verdict.failedStepId);
  const digits = (text: string): string => text.replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x660)).replace(/٫/g, '.');
  const flat = (text: string): string => digits(text).replace(/\s+/g, ' ').trim().toLowerCase();
  const screen = flat(record?.evidence.visibleText ?? '');
  // A number is compared as a number: "27" is not in "270", and "31.50" is "31.5".
  const numbers = new Set((screen.match(/\d+(?:[.,]\d+)*/g) ?? []).map((n) => Number(n.replace(/,/g, ''))));
  return bug.saw.some((text) => (/^\d+(?:[.,]\d+)*$/.test(flat(text)) ? numbers.has(Number(flat(text).replace(/,/g, ''))) : screen.includes(flat(text))));
}

/** Notes the first time the bug was seen, so a later pass of the same steps means "fixed" and not "did not reproduce". */
export function noteSeen(bug: FromBug, run: SavedRun, test: TestCase): void {
  const steps = run.steps ?? stepsMark(test);
  if (bugAnswer(bug, run, steps) === 'reproduced' && bug.seen?.steps !== steps) bug.seen = { at: run.at, steps };
}

export function parseFromBug(value: unknown): FromBug | undefined {
  if (typeof value !== 'object' || value === null) return undefined;
  const v = value as Record<string, unknown>;
  if (typeof v.issueId !== 'string' || v.issueId.length > 80) return undefined;
  const bug: FromBug = { issueId: v.issueId, at: typeof v.at === 'number' ? v.at : 0, saw: Array.isArray(v.saw) ? v.saw.filter((one): one is string => typeof one === 'string').map((one) => one.slice(0, 300)).slice(0, 20) : [] };
  const seen = v.seen as Record<string, unknown> | undefined;
  if (typeof seen === 'object' && seen !== null && typeof seen.at === 'number' && typeof seen.steps === 'string' && seen.steps.length <= 80) bug.seen = { at: seen.at, steps: seen.steps };
  return bug;
}
