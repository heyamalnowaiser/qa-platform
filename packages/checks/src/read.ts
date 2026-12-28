import type { Result } from '@qa/core';
import { keepChecks } from './keep';
import { CHECK_KINDS, type ApiExpectation, type CheckKind, type CheckProblem, type CheckResult } from './model';

/** Reads saved check results from storage or an imported file: data until every field is proven. */

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const words = (v: unknown, max: number): string | null => (typeof v === 'string' && v.length <= max ? v : null);
const number = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
const RESULTS: readonly Result[] = ['passed', 'failed', 'inconclusive', 'blocked'];

function noteOf(v: unknown): { code: string; params: Record<string, string> } | null {
  if (!isObject(v)) return null;
  const code = words(v.code, 60);
  if (!code) return null;
  return { code, params: isObject(v.params) ? Object.fromEntries(Object.entries(v.params).filter((pair): pair is [string, string] => typeof pair[1] === 'string').map(([key, value]) => [key, value.slice(0, 2000)])) : {} };
}
const notes = (v: unknown): Array<{ code: string; params: Record<string, string> }> => (Array.isArray(v) ? v.slice(0, 60).flatMap((one) => noteOf(one) ?? []) : []);

function expectedOf(v: unknown): ApiExpectation | null {
  if (!isObject(v) || typeof v.status !== 'number' || !Number.isInteger(v.status)) return null;
  const [contains, field, equals] = [words(v.contains, 500), words(v.field, 200), words(v.equals, 500)];
  return { status: v.status, ...(contains ? { contains } : {}), ...(field ? { field } : {}), ...(field && equals !== null ? { equals } : {}) };
}

export function parseCheck(v: unknown): CheckResult | null {
  if (!isObject(v)) return null;
  const id = words(v.id, 80);
  const appId = words(v.appId, 80);
  const address = words(v.address, 2000);
  const kind = CHECK_KINDS.find((k: CheckKind) => k === v.kind);
  const result = RESULTS.find((r) => r === v.result);
  const why = noteOf(v.why);
  if (!id || !appId || address === null || !kind || !result || !why || (v.locale !== 'en' && v.locale !== 'ar')) return null;
  const problems = (Array.isArray(v.problems) ? v.problems.slice(0, 60) : []).flatMap((one): CheckProblem[] => {
    const made = noteOf(one);
    if (!made || !isObject(one)) return [];
    const element = words(one.element, 600);
    return [{ ...made, weight: one.weight === 'look' ? 'look' : 'wrong', ...(element ? { element } : {}) }];
  });
  const out: CheckResult = { id, kind, appId, locale: v.locale, address, at: number(v.at), tookMs: number(v.tookMs), where: v.where === 'local' ? 'local' : 'lab', width: number(v.width), result, why, looked: notes(v.looked), problems, limits: notes(v.limits) };
  const expected = kind === 'api' ? expectedOf(v.expected) : null;
  if (expected) out.expected = expected;
  if (isObject(v.pictureIds)) {
    const ids = v.pictureIds;
    const one = (key: string): string | undefined => (typeof ids[key] === 'string' && /^[A-Za-z0-9_-]{1,60}$/.test(ids[key]) ? ids[key] : undefined);
    const before = one('before');
    const now = one('now');
    const diff = one('diff');
    out.pictureIds = { ...(before ? { before } : {}), ...(now ? { now } : {}), ...(diff ? { diff } : {}) };
  }
  return out;
}

export const parseChecks = (v: unknown): CheckResult[] => (Array.isArray(v) ? keepChecks(v.flatMap((one) => parseCheck(one) ?? [])) : []);
