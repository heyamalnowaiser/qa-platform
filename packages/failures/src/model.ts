import type { Note, ReasonCode, Result, TestCase } from '@qa/core';
import { stepsMark } from '@qa/proof';

/**
 * Failure simulation: a saved test done again while one thing around the app really goes wrong, in the
 * test browser only. One failure at a time, at one press. It never changes the test, its last result or
 * its history.
 *
 *  slow     what the press asks the server for takes four seconds longer
 *  offline  the connection is gone just before the press
 *  session  the sign-in is no longer valid just before the press: the server answers 401
 *  api      the server answers 500 to what the press asks for
 *  double   the press is done twice, quickly (the "impatient" personality's press)
 */
export const FAILURES = ['slow', 'offline', 'session', 'api', 'double'] as const;
export type FailureKind = (typeof FAILURES)[number];

/** Handled well, handled badly, could not decide, not tried. */
export const FAILURE_OUTCOMES = ['well', 'bad', 'undecided', 'not-tried'] as const;
export type FailureOutcome = (typeof FAILURE_OUTCOMES)[number];

/**
 * What was seen, by outcome. Only facts of the page and of its requests; see docs/DECISIONS.md.
 */
export const WHY_WELL = [
  /** The page said that it did not work, and what was typed is still there. */ 'said-so',
  /** The page asks to sign in again. */ 'asks-sign-in',
  /** The page showed that it was still working, nothing went twice, and the test then passed. */ 'waited',
  /** Two quick presses: nothing went twice, and the test passed. */ 'once',
] as const;
export const WHY_BAD = [
  /** The page confirmed what the server had refused. */ 'said-done',
  /** Still busy when the wait was over. */ 'endless',
  /** Nothing new on the page. */ 'nothing-said',
  /** A field that was filled in is empty or gone. */ 'typed-lost',
  /** The same thing was sent more than once. */ 'sent-twice',
  /** Nothing on the page changed during the whole wait. */ 'no-sign',
  /** A check of the test failed afterwards, twice. */ 'broke',
] as const;
export const WHY_UNDECIDED = [
  /** Something new was said, in words that are not known to mean a failure. */ 'other-words',
  /** The page looked as it does when nothing is wrong. */ 'as-usual',
  /** This press moves nothing on the page even when all is well. */ 'quiet-press',
  /** The only sign of waiting was a control that was switched off. */ 'only-off',
  /** Two tries that disagree, or no clear verdict. */ 'unclear',
  /** Pressing twice slowly ends the same way: only a person knows what is meant. */ 'same-slowly',
  /** Something was kept from being sent, so what the page did next may be our doing. */ 'held',
  /** The test could not go on to this press. */ 'stopped',
] as const;
export const WHY_NOT_TRIED = [
  /** The test presses nothing before its last check. */ 'no-press',
  /** No press of the test asks the server for anything. */ 'no-request',
  /** The press opens a whole page: without a connection the browser shows a page of its own, not the app's. */ 'page-load',
  /** Nobody is signed in when the presses are done. */ 'not-signed-in',
  /** The failure was made, and no request met it. */ 'not-met',
  /** The two quick presses did not happen. */ 'not-done',
] as const;
export type FailureWhy = (typeof WHY_WELL)[number] | (typeof WHY_BAD)[number] | (typeof WHY_UNDECIDED)[number] | (typeof WHY_NOT_TRIED)[number];
export const WHYS: Record<FailureOutcome, readonly FailureWhy[]> = { well: WHY_WELL, bad: WHY_BAD, undecided: WHY_UNDECIDED, 'not-tried': WHY_NOT_TRIED };

export interface FailureResult {
  kind: FailureKind;
  /** The press it was done at. Missing when no press fitted. */
  stepId?: string;
  outcome: FailureOutcome;
  why: FailureWhy;
  /** What the page newly said, without secrets, cut short. It is the page's own text: data. */
  said: string[];
  /** Fields whose text was lost, by name. */
  lost?: string[];
  /** Requests the failure was really done to. */
  met: number;
  /** For everything that is not well: the address and the beginning of the visible text. */
  url?: string;
  screen?: string;
  /** The step that failed afterwards, and what the engine recorded there. */
  after?: { stepId: string; note: Note };
}

export const NOT_BEGUN = ['no-checks', 'not-passing'] as const;
export type NotBegun = (typeof NOT_BEGUN)[number];

export interface FailureReport {
  at: number;
  /** Which steps this was about: after an edit it no longer speaks for the test. */
  steps: string;
  engine: 'in-page' | 'playwright';
  why?: NotBegun;
  /** The ordinary run just before, when it did not pass. */
  first?: { result: Result; reason: ReasonCode; stepId?: string };
  results: FailureResult[];
  /** Presses left out because the test has more than are tried at once. */
  left: number;
}

export type FailureState = 'bad' | 'well' | 'undecided' | 'not-tried' | 'old';

/** One word for a list. Bad outweighs the rest; "well" is only said when something was tried and nothing that was tried stayed open. */
export function wordFor(results: readonly FailureResult[]): Exclude<FailureState, 'old'> {
  const has = (outcome: FailureOutcome): boolean => results.some((one) => one.outcome === outcome);
  return has('bad') ? 'bad' : has('undecided') ? 'undecided' : has('well') ? 'well' : 'not-tried';
}

export function failureState(report: FailureReport, test: TestCase): FailureState {
  return report.steps !== stepsMark(test) ? 'old' : report.why ? 'undecided' : wordFor(report.results);
}

/* ---------- Reading a kept report back ---------- */

export const SAID_MAX = 160;
const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const oneOf = <T extends string>(list: readonly T[], v: unknown): T | undefined => list.find((item) => item === v);
const isId = (v: unknown): v is string => typeof v === 'string' && /^[A-Za-z0-9_-]{1,20}$/.test(v);
const isCode = (v: unknown): v is string => typeof v === 'string' && /^[a-z0-9-]{1,40}$/.test(v);
const textOf = (v: unknown, max: number): string => (typeof v === 'string' ? v.slice(0, max) : '');
const countOf = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.floor(v) : 0);
const listOf = (v: unknown, max: number): string[] => (Array.isArray(v) ? v.filter((one): one is string => typeof one === 'string').slice(0, max).map((one) => one.slice(0, SAID_MAX)) : []);
const RESULTS: readonly Result[] = ['passed', 'failed', 'inconclusive', 'blocked'];

function parseResult(v: unknown): FailureResult | null {
  if (!isObject(v)) return null;
  const kind = oneOf(FAILURES, v.kind);
  const outcome = oneOf(FAILURE_OUTCOMES, v.outcome);
  const why = outcome && oneOf(WHYS[outcome], v.why);
  if (!kind || !outcome || !why || (outcome !== 'not-tried' && !isId(v.stepId))) return null;
  const out: FailureResult = { kind, outcome, why, said: listOf(v.said, 5), met: countOf(v.met) };
  // A failure that met no request was not tried, whatever the file says.
  if (kind !== 'double' && out.met === 0 && (outcome === 'well' || outcome === 'bad')) return null;
  if (isId(v.stepId)) out.stepId = v.stepId;
  const lost = listOf(v.lost, 10);
  if (lost.length > 0) out.lost = lost;
  if (typeof v.url === 'string') out.url = textOf(v.url, 2000);
  if (typeof v.screen === 'string') out.screen = textOf(v.screen, 400);
  if (isObject(v.after) && isId(v.after.stepId) && isObject(v.after.note) && isCode(v.after.note.code)) {
    const params = isObject(v.after.note.params) ? Object.fromEntries(Object.entries(v.after.note.params).filter(([key, value]) => isCode(key.toLowerCase()) && typeof value === 'string').slice(0, 12).map(([key, value]) => [key, textOf(value, 600)])) : {};
    out.after = { stepId: v.after.stepId, note: { code: v.after.note.code, params } };
  }
  return out;
}

/** Reads a kept report from untrusted JSON. Anything that does not add up is no report at all. */
export function parseFailures(v: unknown): FailureReport | null {
  if (!isObject(v)) return null;
  const engine = oneOf(['in-page', 'playwright'] as const, v.engine);
  if (!engine || typeof v.at !== 'number' || !Number.isFinite(v.at) || typeof v.steps !== 'string' || !/^[a-z0-9]{1,8}-[a-z0-9]{1,8}$/.test(v.steps)) return null;
  if (!Array.isArray(v.results) || v.results.length > 20) return null;
  const results: FailureResult[] = [];
  for (const raw of v.results as unknown[]) {
    const result = parseResult(raw);
    if (!result) return null;
    results.push(result);
  }
  const why = oneOf(NOT_BEGUN, v.why);
  // Every failure has its line, also the ones that were not tried.
  if (!why && FAILURES.some((kind) => !results.some((one) => one.kind === kind))) return null;
  const report: FailureReport = { at: v.at, steps: v.steps, engine, results, left: countOf(v.left) };
  if (why) report.why = why;
  if (isObject(v.first)) {
    const result = oneOf(RESULTS, v.first.result);
    if (result && isCode(v.first.reason)) report.first = { result, reason: v.first.reason as ReasonCode, ...(isId(v.first.stepId) ? { stepId: v.first.stepId } : {}) };
  }
  return report;
}
