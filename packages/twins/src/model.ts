import type { Locale, ReasonCode, Result, TestCase } from '@qa/core';
import { stepsMark } from '@qa/proof';

/** Twin runs: one test, done in Arabic and in English, and only what differs between the two. */

export const DIFFERENCES = ['verdict', 'missing', 'untranslated', 'cut', 'direction', 'not-mirrored'] as const;
export type DifferenceKind = (typeof DIFFERENCES)[number];

export interface Difference {
  kind: DifferenceKind;
  /** The language in which it is wrong. */
  in: Locale;
  /** The step after which it was seen, in the words of the saved test. */
  stepId?: string;
  /** The text on that page, or of the missing element on the other one. */
  text: string;
  /** The same place in the other language. */
  other?: string;
  url?: string;
}

export const NOT_COMPARED = ['absence', 'value-words', 'same-name', 'never-reached'] as const;
/** Why a step says nothing about the other language. */
export type NotCompared = (typeof NOT_COMPARED)[number];

export const NO_TWIN = ['no-steps', 'not-passing', 'no-address', 'same-language', 'held'] as const;
export type NoTwin = (typeof NO_TWIN)[number];

export interface TwinReport {
  at: number;
  /** The steps the report speaks of (`stepsMark`). */
  steps: string;
  engine: 'in-page' | 'playwright';
  from: Locale;
  to: Locale;
  /** Nothing was compared, and why. */
  why?: NoTwin;
  first?: { result: Result; reason: ReasonCode };
  /** What the same test said in the other language. */
  twin?: { result: Result; reason: ReasonCode };
  differences: Difference[];
  /** Differences that were found and are not in the list, because it is cut when it is kept. */
  more?: number;
  /** Seen in one round and not in the other: not said to be a difference. */
  unsure: number;
  open: Array<{ stepId: string; why: NotCompared }>;
  /** Screens and texts that were laid side by side. */
  screens: number;
  texts: number;
}

/** Differences kept in the list. The true number is `differencesIn`. */
export const DIFFERENCES_KEPT = 200;
export const differencesIn = (report: Pick<TwinReport, 'differences' | 'more'>): number => report.differences.length + (report.more ?? 0);

export type TwinState = 'same' | 'part' | 'differs' | 'none' | 'old';
export const twinState = (report: TwinReport, test: TestCase): TwinState => {
  if (report.steps !== stepsMark(test)) return 'old';
  if (report.why) return 'none';
  if (differencesIn(report) > 0) return 'differs';
  // The other run stopped half way: nothing is known about the steps after that.
  return report.open.some((one) => one.why === 'same-name' || one.why === 'never-reached') ? 'part' : 'same';
};

/* ---------- Reading it back ---------- */

export const TEXT_MAX = 160;
const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const oneOf = <T extends string>(all: readonly T[], v: unknown): T | undefined => all.find((one) => one === v);
const isCode = (v: unknown): v is string => typeof v === 'string' && /^[a-z0-9-]{1,40}$/.test(v);
const isId = (v: unknown): v is string => typeof v === 'string' && v !== '' && v.length <= 80;
const countOf = (v: unknown): number => (typeof v === 'number' && Number.isInteger(v) && v >= 0 ? v : 0);
const RESULTS = ['passed', 'failed', 'blocked', 'inconclusive'] as const satisfies readonly Result[];
const LOCALES = ['en', 'ar'] as const;

const verdictOf = (v: unknown): { result: Result; reason: ReasonCode } | undefined => {
  if (!isObject(v)) return undefined;
  const result = oneOf(RESULTS, v.result);
  return result && isCode(v.reason) ? { result, reason: v.reason as ReasonCode } : undefined;
};

export function parseTwins(v: unknown): TwinReport | null {
  if (!isObject(v)) return null;
  const engine = oneOf(['in-page', 'playwright'] as const, v.engine);
  const [from, to] = [oneOf(LOCALES, v.from), oneOf(LOCALES, v.to)];
  if (!engine || !from || !to || from === to || typeof v.at !== 'number' || !Number.isFinite(v.at) || typeof v.steps !== 'string' || !/^[a-z0-9]{1,8}-[a-z0-9]{1,8}$/.test(v.steps)) return null;
  if (!Array.isArray(v.differences) || !Array.isArray(v.open)) return null;
  const differences: Difference[] = [];
  for (const raw of (v.differences as unknown[]).slice(0, DIFFERENCES_KEPT)) {
    if (!isObject(raw)) return null;
    const [kind, where] = [oneOf(DIFFERENCES, raw.kind), oneOf(LOCALES, raw.in)];
    // A difference that cannot be read must not turn the answer into "the same".
    if (!kind || !where || typeof raw.text !== 'string') return null;
    differences.push({ kind, in: where, text: raw.text.slice(0, TEXT_MAX), ...(isId(raw.stepId) ? { stepId: raw.stepId } : {}), ...(typeof raw.other === 'string' ? { other: raw.other.slice(0, TEXT_MAX) } : {}), ...(typeof raw.url === 'string' ? { url: raw.url.slice(0, 500) } : {}) });
  }
  const more = countOf(v.more) + Math.max(0, v.differences.length - DIFFERENCES_KEPT);
  const why = oneOf(NO_TWIN, v.why);
  const [first, twin] = [verdictOf(v.first), verdictOf(v.twin)];
  if (!why && !twin) return null;
  return {
    at: v.at, steps: v.steps, engine, from, to, differences, unsure: countOf(v.unsure), screens: countOf(v.screens), texts: countOf(v.texts),
    open: (v.open as unknown[]).slice(0, 1000).flatMap((one) => { const reason = isObject(one) ? oneOf(NOT_COMPARED, one.why) : undefined; return isObject(one) && reason && isId(one.stepId) ? [{ stepId: one.stepId, why: reason }] : []; }),
    ...(more > 0 ? { more } : {}), ...(why ? { why } : {}), ...(first ? { first } : {}), ...(twin ? { twin } : {}),
  };
}
