import type { Locale, ValueSpec } from '@qa/core';

/**
 * Must-reach situations: the user writes what the tests have to run into at least once ("the expired coupon message
 * is shown"). A run looks for each of them after every step and writes down whether it was on the screen.
 */
export type Condition =
  /** This text is visible, by the rule of a visible-check. */
  | { kind: 'text'; text: string }
  | { kind: 'value'; label: string; expected: ValueSpec }
  /** This page is open. `path` is the path of the site, `hash` the route behind "#", when the site has such routes. */
  | { kind: 'page'; name: string; path: string; hash?: string };

export const UNREAD = ['not-understood', 'action', 'absence', 'judgement', 'several', 'secret'] as const;
/** Why nothing can be looked for. "not-understood" is ours; the others were understood and still cannot be checked. */
export type Unread = (typeof UNREAD)[number];

export interface Situation {
  id: string;
  appId: string;
  locale: Locale;
  text: string;
  at: number;
  condition: Condition | null;
  why?: Unread;
}

/** What one run of a saved test says: which situations it looked for, and the first step (from 1) after which each was seen. */
export interface Looked {
  asked: string[];
  met: Array<{ id: string; step: number }>;
}

export type SituationState =
  | { state: 'reached'; by: Array<{ testId: string; title: string; at: number; step: number }> }
  /** Looked for in the last run of this many tests, and not seen. */
  | { state: 'never'; runs: number }
  /** No last run of a saved test has looked for it yet. */
  | { state: 'no-run' }
  | { state: 'unread'; why: Unread };

export function stateOfSituation(one: Situation, runs: ReadonlyArray<{ testId: string; title: string; at: number; looked?: Looked | undefined }>): SituationState {
  if (!one.condition) return { state: 'unread', why: one.why ?? 'not-understood' };
  const looked = runs.filter((run) => run.looked?.asked.includes(one.id));
  const by = looked.flatMap((run) => (run.looked?.met ?? []).filter((met) => met.id === one.id).map((met) => ({ testId: run.testId, title: run.title, at: run.at, step: met.step })));
  if (by.length > 0) return { state: 'reached', by };
  return looked.length > 0 ? { state: 'never', runs: looked.length } : { state: 'no-run' };
}

/* ---------- Reading it back ---------- */

export const SITUATIONS_KEPT = 200;
export const SITUATION_MAX = 300;
const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const text = (v: unknown, max: number): v is string => typeof v === 'string' && v !== '' && v.length <= max;

function parseCondition(v: unknown): Condition | null {
  if (!isObject(v)) return null;
  if (v.kind === 'text') return text(v.text, 300) ? { kind: 'text', text: v.text } : null;
  if (v.kind === 'page') return text(v.name, 200) && typeof v.path === 'string' && v.path.length <= 500 ? { kind: 'page', name: v.name, path: v.path, ...(typeof v.hash === 'string' && v.hash.length <= 500 ? { hash: v.hash } : {}) } : null;
  if (v.kind !== 'value' || !text(v.label, 200) || !isObject(v.expected)) return null;
  const { number, unit, text: words } = v.expected;
  if ((typeof number !== 'number' || !Number.isFinite(number)) && !text(words, 300)) return null;
  return { kind: 'value', label: v.label, expected: { ...(typeof number === 'number' ? { number } : {}), ...(text(unit, 40) ? { unit } : {}), ...(typeof number !== 'number' && text(words, 300) ? { text: words } : {}) } };
}

export function parseSituations(v: unknown): Situation[] {
  if (!Array.isArray(v)) return [];
  return (v as unknown[]).slice(0, SITUATIONS_KEPT).flatMap((one): Situation[] => {
    if (!isObject(one) || !text(one.id, 80) || !text(one.appId, 80) || (one.locale !== 'en' && one.locale !== 'ar') || !text(one.text, SITUATION_MAX) || typeof one.at !== 'number') return [];
    const condition = parseCondition(one.condition);
    return [{ id: one.id, appId: one.appId, locale: one.locale, text: one.text, at: one.at, condition, ...(condition ? {} : { why: UNREAD.find((why) => why === one.why) ?? 'not-understood' }) }];
  });
}

export function parseLooked(v: unknown): Looked | undefined {
  if (!isObject(v) || !Array.isArray(v.asked) || !Array.isArray(v.met)) return undefined;
  const asked = v.asked.filter((id): id is string => text(id, 80)).slice(0, SITUATIONS_KEPT);
  const met = (v.met as unknown[]).flatMap((one) => (isObject(one) && typeof one.id === 'string' && asked.includes(one.id) && typeof one.step === 'number' && Number.isInteger(one.step) && one.step > 0 ? [{ id: one.id, step: one.step }] : []));
  return asked.length > 0 ? { asked, met } : undefined;
}
