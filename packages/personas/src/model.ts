import { HELD_CODES, type Note, type ReasonCode, type Result, type TestCase } from '@qa/core';
import { stepsMark } from '@qa/proof';

/**
 * Tester personalities: a saved test done again the way another kind of person would do it. A
 * personality is a different way of using the page, in the engine; it has no opinions and no feelings.
 * It never changes the test, its last result or its history.
 *
 *  new        does not know the addresses, and sends a form too early once
 *  impatient  presses twice, does not wait, loads the page again or goes back mid-way
 *  keyboard   has no mouse: real Tab presses, real keys
 */
export const PERSONAS = ['new', 'impatient', 'keyboard'] as const;
export type Persona = (typeof PERSONAS)[number];

/**
 * One thing a personality does differently, at one place of the test. One at a time, so that what
 * goes wrong has one possible reason.
 *
 *  links    every page is reached by a link that can be seen, never by its address
 *  early    the button of a form is pressed once before anything is filled in, then the form is done right
 *  double   the press is done twice, quickly
 *  hurry    the next thing is done at once, without waiting for the answer to the press
 *  reload   the page is loaded again before it answered, and everything is done again from the start
 *  back     back and forward again before the page answered
 *  keys     the whole test without a mouse
 */
export const WAYS = ['links', 'early', 'double', 'hurry', 'reload', 'back', 'keys'] as const;
export type Way = (typeof WAYS)[number];
export const WAYS_OF: Record<Persona, readonly Way[]> = { new: ['links', 'early'], impatient: ['double', 'hurry', 'reload', 'back'], keyboard: ['keys'] };

/** Where a way is tried when it is about the whole test. */
export const WHOLE = 'all';

export interface Moment {
  way: Way;
  /** The step it is done at, or WHOLE. */
  stepId: string;
}

/**
 * fine       done this way, the test passed as before
 * bug        done this way a check of the test failed twice (or a control could not be used at all, twice),
 *            and done calmly, right after, the test passed
 * undecided  neither
 */
export type MomentOutcome = 'fine' | 'bug' | 'undecided';
export const MOMENT_OUTCOMES: readonly MomentOutcome[] = ['fine', 'bug', 'undecided'];

/**
 * Why nothing was decided.
 *  same-slowly  the same things done slowly end the same way: it is not about haste, and only a person knows what is meant
 *  held         it needs a step that sends or changes data; a personality never does that on a real site
 *  stopped      the test could not go on
 *  unclear      no clear verdict, or two tries that disagree
 *  not-done     the page left no place for it
 */
export const UNDECIDED = ['same-slowly', 'held', 'stopped', 'unclear', 'not-done'] as const;
export type UndecidedWhy = (typeof UNDECIDED)[number];

/**
 * Things a control did, or did not do, that no check of the test speaks about. Observed, never felt.
 * A "hard" one means the step cannot be done this way at all.
 */
export const HARD_FACTS = ['unreachable', 'trapped', 'keys-dead', 'dead-link'] as const;
/** Advice: true and seen, but no check of the test is broken by it. */
export const ADVICE = ['no-focus-sign', 'no-way', 'no-answer', 'no-words', 'no-label'] as const;
export type HardCode = (typeof HARD_FACTS)[number];
export type AdviceCode = (typeof ADVICE)[number];
export type FactCode = HardCode | AdviceCode;

export interface Fact {
  code: FactCode;
  /** The control or page as the screen names it, and counts. Never what was typed. */
  params: Record<string, string>;
}
export interface Advice extends Fact {
  code: AdviceCode;
  stepId: string;
}

/** What was on the screen when it went wrong. */
export interface Saw {
  /** The step the run ended at, and what the engine recorded there. */
  stepId: string;
  note: Note;
  url: string;
  /** The beginning of the visible text, without secrets. */
  screen: string;
}

export interface MomentResult extends Moment {
  outcome: MomentOutcome;
  why?: UndecidedWhy;
  /** For everything that did not pass. */
  saw?: Saw;
  /** The control could not be used at all. */
  fact?: Fact;
}

/** Why a personality could not begin. */
export const NOT_STARTED = ['no-checks', 'not-passing', 'nothing-to-do'] as const;
export type NotStarted = (typeof NOT_STARTED)[number];

export interface PersonaReport {
  persona: Persona;
  at: number;
  /** Which steps this was about: after an edit it no longer speaks for the test. */
  steps: string;
  /** Where it ran. The keyboard and going back need a real browser. */
  engine: 'in-page' | 'playwright';
  why?: NotStarted;
  /** The ordinary run just before, when it did not pass. */
  first?: { result: Result; reason: ReasonCode; stepId?: string };
  moments: MomentResult[];
  advice: Advice[];
  /** Places left out because the test has more of them than are tried at once. */
  left: number;
  /** Ways this engine cannot do. */
  cannot: Way[];
  /** Tab presses in the whole test, for the keyboard. */
  tabs?: number;
}

export type PersonaState = 'bug' | 'fine' | 'undecided' | 'old';

/** One word for the whole. A bug outweighs the rest; "fine" is only said when at least one thing was really tried and nothing stayed open. */
export function stateOf(report: PersonaReport, test: TestCase): PersonaState {
  if (report.steps !== stepsMark(test)) return 'old';
  if (report.moments.some((one) => one.outcome === 'bug')) return 'bug';
  return report.why === undefined && report.moments.some((one) => one.outcome === 'fine') && report.moments.every((one) => one.outcome === 'fine') ? 'fine' : 'undecided';
}

/* ---------- Reading a kept report back ---------- */

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const oneOf = <T extends string>(list: readonly T[], v: unknown): T | undefined => list.find((item) => item === v);
const isId = (v: unknown): v is string => typeof v === 'string' && /^[A-Za-z0-9_-]{1,20}$/.test(v);
const code = (v: unknown): v is string => typeof v === 'string' && /^[a-z0-9-]{1,40}$/.test(v);
const textOf = (v: unknown, max: number): string => (typeof v === 'string' ? v.slice(0, max) : '');
const countOf = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.floor(v) : 0);
const paramsOf = (v: unknown): Record<string, string> => (isObject(v) ? Object.fromEntries(Object.entries(v).filter(([key, value]) => code(key.toLowerCase()) && typeof value === 'string').slice(0, 12).map(([key, value]) => [key, textOf(value, 600)])) : {});
const RESULTS: readonly Result[] = ['passed', 'failed', 'inconclusive', 'blocked'];
export const SCREEN_MAX = 400;

function parseMoment(v: unknown, persona: Persona): MomentResult | null {
  if (!isObject(v) || !isId(v.stepId)) return null;
  const way = oneOf(WAYS_OF[persona], v.way);
  const outcome = oneOf(MOMENT_OUTCOMES, v.outcome);
  if (!way || !outcome) return null;
  const why = oneOf(UNDECIDED, v.why);
  if (outcome === 'undecided' && !why) return null;
  const out: MomentResult = { way, stepId: v.stepId, outcome };
  if (outcome === 'undecided' && why) out.why = why;
  if (isObject(v.fact)) {
    const fact = oneOf(HARD_FACTS, v.fact.code);
    if (fact) out.fact = { code: fact, params: paramsOf(v.fact.params) };
  }
  if (isObject(v.saw) && isId(v.saw.stepId) && isObject(v.saw.note) && code(v.saw.note.code)) out.saw = { stepId: v.saw.stepId, note: { code: v.saw.note.code, params: paramsOf(v.saw.note.params) }, url: textOf(v.saw.url, 2000), screen: textOf(v.saw.screen, SCREEN_MAX) };
  // A bug without anything that was seen is no bug.
  return outcome === 'bug' && !out.saw ? null : out;
}

/** Reads a kept report from untrusted JSON. Anything that does not add up is no report at all. */
export function parsePersona(v: unknown): PersonaReport | null {
  if (!isObject(v)) return null;
  const persona = oneOf(PERSONAS, v.persona);
  const engine = oneOf(['in-page', 'playwright'] as const, v.engine);
  if (!persona || !engine || typeof v.at !== 'number' || !Number.isFinite(v.at) || typeof v.steps !== 'string' || !/^[a-z0-9]{1,8}-[a-z0-9]{1,8}$/.test(v.steps)) return null;
  if (!Array.isArray(v.moments) || v.moments.length > 40 || !Array.isArray(v.advice) || v.advice.length > 200) return null;
  const moments: MomentResult[] = [];
  for (const raw of v.moments as unknown[]) {
    const moment = parseMoment(raw, persona);
    if (!moment) return null;
    moments.push(moment);
  }
  const advice = (v.advice as unknown[]).flatMap((raw): Advice[] => {
    const known = isObject(raw) ? oneOf(ADVICE, raw.code) : undefined;
    return isObject(raw) && known && isId(raw.stepId) ? [{ code: known, stepId: raw.stepId, params: paramsOf(raw.params) }] : [];
  });
  const why = oneOf(NOT_STARTED, v.why);
  if (moments.length === 0 && !why) return null;
  const report: PersonaReport = { persona, at: v.at, steps: v.steps, engine, moments, advice, left: countOf(v.left), cannot: Array.isArray(v.cannot) ? WAYS.filter((way) => (v.cannot as unknown[]).includes(way)) : [] };
  if (why) report.why = why;
  if (countOf(v.tabs) > 0) report.tabs = countOf(v.tabs);
  if (isObject(v.first)) {
    const result = oneOf(RESULTS, v.first.result);
    if (result && code(v.first.reason)) report.first = { result, reason: v.first.reason as ReasonCode, ...(isId(v.first.stepId) ? { stepId: v.first.stepId } : {}) };
  }
  return report;
}

export const isHeldCode = (value: string): boolean => (HELD_CODES as readonly string[]).includes(value);
