import type { Result } from '@qa/core';
import { emptyWorkspace, type ManualCase, type ManualSession, type SavedRun, type SavedTest, type Workspace } from '@qa/workspace';
import { CHECK_KINDS, judgeAccessibility, judgeApi, judgeArabic, judgeConsole, judgeLayout, judgeLinks, judgeSpeed, judgeVisual, couldNot } from '@qa/checks';
import { describe, expect, it } from 'vitest';
import { CHECK_NOTE_CODES, checkAbout, checkName, checkNote } from './check-words';
import { coverageOf, dayOf, steadinessOf, trendOf } from './stats';

const DAY = 86_400_000;
const START = new Date(2026, 11, 1, 12).getTime();
const run = (day: number, result: Result, reason: SavedRun['reason'] = 'all-checks-held'): SavedRun => ({ at: START + day * DAY, result, reason, cause: null, attempts: 1 });
const saved = (id: string, history: SavedRun[], more: Partial<SavedTest> = {}): SavedTest => ({ id, title: id, locale: 'en', appId: 'a', test: { id, title: id, locale: 'en', appId: 'a', startPath: '', source: '', steps: [] }, type: 'automation', createdAt: 0, history, ...(history.at(-1) ? { lastRun: history.at(-1) as SavedRun } : {}), ...more });
const byHand = (id: string, requirementIds: string[]): ManualCase => ({ id, appId: 'a', locale: 'en', kind: 'case', title: id, priority: 'medium', before: '', steps: [{ id: 's', action: 'x', expected: '' }], featureId: 'f', requirementIds, createdAt: 0, updatedAt: 0 });
const session = (caseId: string, result: 'passed' | 'failed'): ManualSession => ({ id: `s-${caseId}`, caseId, appId: 'a', locale: 'en', kind: 'case', title: caseId, before: '', steps: [{ id: 's', action: 'x', expected: '', result, note: '' }], status: 'finished', startedAt: 1, updatedAt: 2, finishedAt: 2, pauses: 0 }) as unknown as ManualSession;

describe('coverage', () => {
  const ws: Workspace = {
    ...emptyWorkspace(),
    features: [{ id: 'f', appId: 'a', name: 'Cart', requirements: ['both', 'machine-only', 'never', 'none', 'bad', 'half'].map((id) => ({ id, ref: '', text: id })) }],
    tests: [
      saved('t1', [run(0, 'passed')], { featureId: 'f', requirementIds: ['both', 'machine-only', 'bad', 'half'] }),
      saved('t2', [], { featureId: 'f', requirementIds: ['never', 'half'] }),
      saved('t3', [run(0, 'failed')]),
      saved('t4', [run(0, 'failed')], { appId: 'other', featureId: 'f', requirementIds: ['none'] }),
    ],
    cases: [byHand('c1', ['both']), byHand('c2', ['bad'])],
    sessions: [session('c1', 'passed'), session('c2', 'failed')],
  };
  const cover = coverageOf(ws, 'a');
  it('says for each requirement what is known, and keeps a person and the machine apart', () => {
    const rows = Object.fromEntries((cover.features[0]?.requirements ?? []).map((row) => [row.requirement.id, row]));
    expect(Object.fromEntries(Object.entries(rows).map(([id, row]) => [id, row.state]))).toEqual({ both: 'passed', 'machine-only': 'passed', never: 'not-run', none: 'nothing', bad: 'failed', half: 'partly' });
    expect([rows.both?.machine.passed, rows.both?.person.passed]).toEqual([1, 1]);
    expect([rows.bad?.machine.failed, rows.bad?.person.failed]).toEqual([0, 1]);
  });
  it('counts what is covered, and what is linked to nothing', () => {
    expect(cover.requirements).toEqual({ total: 6, covered: 5, passed: 2 });
    expect(cover.unlinked).toEqual({ tests: 1, cases: 0 });
    expect(coverageOf(emptyWorkspace(), 'a')).toEqual({ features: [], requirements: { total: 0, covered: 0, passed: 0 }, unlinked: { tests: 0, cases: 0 } });
  });
});

describe('trend', () => {
  it('counts real runs by day, and claims a direction only with enough of them', () => {
    const few = { ...emptyWorkspace(), tests: [saved('t', [run(0, 'passed'), run(1, 'failed')])] };
    expect(trendOf(few, 'a')).toMatchObject({ runs: 2, enough: false });
    const oneDay = { ...emptyWorkspace(), tests: [saved('t', Array.from({ length: 9 }, () => run(0, 'passed')))] };
    expect(trendOf(oneDay, 'a')).toMatchObject({ runs: 9, enough: false });
    const good = { ...emptyWorkspace(), tests: [saved('t', [run(1, 'failed'), run(0, 'passed'), run(0, 'blocked'), run(3, 'passed'), run(3, 'inconclusive')])] };
    expect(trendOf(good, 'a')).toEqual({ runs: 5, enough: true, days: [
      { day: dayOf(START), runs: 2, passed: 1, failed: 0, inconclusive: 0, blocked: 1 },
      { day: dayOf(START + DAY), runs: 1, passed: 0, failed: 1, inconclusive: 0, blocked: 0 },
      { day: dayOf(START + 3 * DAY), runs: 2, passed: 1, failed: 0, inconclusive: 1, blocked: 0 },
    ] });
    expect(trendOf(emptyWorkspace(), 'a')).toEqual({ runs: 0, days: [], enough: false });
  });
  it('a damaged run from an old file is left out', () => {
    const broken = { ...emptyWorkspace(), tests: [saved('t', [run(0, 'passed'), { at: 'x' } as unknown as SavedRun, null as unknown as SavedRun])] };
    expect(trendOf(broken, 'a').runs).toBe(1);
    expect(steadinessOf(broken, 'a')[0]?.runs).toBe(1);
  });
});

describe('steadiness', () => {
  it('needs five runs, then says how often the answer changed', () => {
    const p = (): SavedRun => run(0, 'passed');
    const ws = { ...emptyWorkspace(), tests: [saved('few', [p(), p()]), saved('steady', [p(), p(), p(), p(), p()]), saved('shaky', [p(), run(0, 'failed'), p(), p(), run(0, 'inconclusive', 'attempts-disagree')])] };
    expect(steadinessOf(ws, 'a').map((one) => [one.test.id, one.state, one.changes, one.disagreed])).toEqual([['shaky', 'changes', 3, 1], ['steady', 'steady', 0, 0], ['few', 'not-enough', 0, 0]]);
  });
});

describe('words of the page checks', () => {
  it('every code a judge can give has words in both languages', () => {
    const one = [{ text: 'x', element: '<p>' }];
    const hit = [{ id: 'r', impact: 'serious', help: 'h', nodes: ['<b>'] }];
    const many = { elements: 1, controls: 1, sideways: 9, clipped: one, covered: [{ name: 'a', element: '', by: '' }], small: Array.from({ length: 50 }, () => ({ name: 'a', element: '', size: '' })), brokenImages: ['x'], images: 1, rawText: ['x'] };
    const load = (n: number) => ({ first: n, biggest: n, jump: n / 10_000, loaded: n, bytes: 1, requests: 1 });
    const link = (state: 'gone' | 'error' | 'unknown') => ({ name: 'a', href: '', state, detail: 'blank' });
    const arabic = { lang: 'ar', dir: 'rtl', arabicLetters: 9, latinLetters: 0, texts: 1, leftToRight: one, spaced: one, broken: ['x'], foreign: ['x'], digits: { arabic: 1, western: 1 } };
    const visual = { hasBefore: true, sameSize: false, before: '', now: '', pixels: 10, changed: 5, moving: 1 };
    const api = { status: 500, type: 'json', tookMs: 1, body: 'x', cut: false };
    const all = [
      judgeLayout(many), judgeLayout({ ...many, elements: 0, sideways: 0, clipped: [], covered: [], small: [], brokenImages: [], rawText: [] }), judgeAccessibility({ engine: '', passes: 1, violations: hit, unsure: hit }),
      judgeConsole({ errors: ['a', 'b', 'b'], failedRequests: [{ what: 'x', status: 0 }], fromStart: false, watchedMs: 1, foreign: 1 }), judgeLinks({ checked: [link('gone'), link('error'), link('unknown')], foreign: 1, skipped: 1, overLimit: 1 }),
      judgeArabic(arabic), judgeArabic({ ...arabic, dir: 'ltr' }), judgeArabic({ ...arabic, lang: '', arabicLetters: 99 }), judgeArabic({ ...arabic, lang: 'en', broken: [] }),
      judgeSpeed([load(9000), load(9000), load(9000)], true), judgeSpeed([load(2700), load(2700), load(2700)], true), judgeSpeed([load(1)], false), judgeVisual(visual), judgeVisual({ ...visual, hasBefore: false }), judgeVisual({ ...visual, moving: 9 }),
      judgeApi(api, { status: 200, contains: 'q', field: 'a' }), judgeApi({ ...api, body: '{"a":1}' }, { status: 200, field: 'a', equals: '2' }), judgeApi({ ...api, body: '{}' }, { status: 200, field: 'a' }), judgeApi({ ...api, cut: true }, { status: 200, contains: 'q', field: 'a' }),
      ...['why-could-not', 'why-bot', 'why-left', 'why-page-status', 'why-stopped', 'limit-frames'].map((code) => couldNot('m', code)),
    ];
    const used = new Set(all.flatMap((judged) => [judged.why, ...judged.looked, ...judged.problems, ...judged.limits]).map((note) => note.code));
    for (const code of used) expect(CHECK_NOTE_CODES, code).toContain(code);
    for (const judged of all) for (const note of [judged.why, ...judged.looked, ...judged.problems, ...judged.limits]) for (const locale of ['en', 'ar'] as const) expect(checkNote(locale, note), note.code).not.toMatch(/\{\w+\}/);
    for (const kind of CHECK_KINDS) for (const locale of ['en', 'ar'] as const) expect(checkName(locale, kind) && checkAbout(locale, kind)).toBeTruthy();
  });
});
