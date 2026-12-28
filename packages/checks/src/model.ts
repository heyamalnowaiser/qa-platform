import type { Locale, Note, Result } from '@qa/core';

/**
 * Checks of one page, beside the step-by-step tests. A check collects facts from a page that is
 * really open, and a plain rule turns the facts into one of the same four answers a test gives:
 *
 *  - failed: at least one thing is wrong by a rule that needs no opinion;
 *  - inconclusive: something needs a person's eyes, or there was too little to judge;
 *  - blocked: the check could not be done;
 *  - passed: it looked at something, and found nothing wrong. Looking at nothing is never a pass.
 */

export type CheckKind = 'ui' | 'accessibility' | 'console' | 'links' | 'arabic' | 'speed' | 'visual' | 'api';
export const CHECK_KINDS: readonly CheckKind[] = ['ui', 'accessibility', 'console', 'links', 'arabic', 'speed', 'visual', 'api'];

/** Where a check can really run. Nothing here works on phones, so phones are not in the list. */
export const RUNS_IN: Record<CheckKind, { lab: boolean; local: boolean }> = {
  ui: { lab: true, local: true },
  accessibility: { lab: true, local: true },
  console: { lab: true, local: true },
  links: { lab: true, local: true },
  arabic: { lab: true, local: true },
  speed: { lab: true, local: true },
  visual: { lab: false, local: true },
  api: { lab: false, local: true },
};

export interface CheckProblem extends Note {
  /** "wrong" fails the check. "look" is for a person to decide. */
  weight: 'wrong' | 'look';
  /** Which element it is, in a few words of markup. */
  element?: string;
}

export interface ApiExpectation {
  status: number;
  /** Words the answer must hold. */
  contains?: string;
  /** A place inside a JSON answer, such as "items.0.name", and what it must be. */
  field?: string;
  equals?: string;
}

export interface CheckResult {
  id: string;
  kind: CheckKind;
  appId: string;
  locale: Locale;
  /** The page, as a path inside the site. */
  address: string;
  at: number;
  tookMs: number;
  where: 'lab' | 'local';
  /** Width of the window the page was looked at in. */
  width: number;
  result: Result;
  /** The one sentence behind the result. */
  why: Note;
  /** What was looked at, with numbers. */
  looked: Note[];
  problems: CheckProblem[];
  /** What this check did not or could not look at. */
  limits: Note[];
  /** What an API check expected, without secrets. Checks saved by earlier versions do not have it. */
  expected?: ApiExpectation;
  /** Pictures kept beside the work (visual change): before, now, difference. */
  pictureIds?: { before?: string; now?: string; diff?: string };
}

/** What a judge returns; whoever ran the check adds the page, the time and the id. */
export type Judged = Pick<CheckResult, 'result' | 'why' | 'looked' | 'problems' | 'limits'>;
