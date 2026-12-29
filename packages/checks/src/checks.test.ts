import { describe, expect, it } from 'vitest';
import { isArabicPage, judgeAccessibility, judgeApi, judgeArabic, judgeConsole, judgeLayout, judgeLinks, hasNoLinks, judgeSpeed, judgeVisual, median, parseCheck, parseChecks, valueAt, type ArabicFacts, type CheckResult, type Judged, type LayoutFacts } from './index';

const codes = (judged: Judged): string[] => judged.problems.map((problem) => problem.code);
const layout: LayoutFacts = { elements: 40, controls: 5, sideways: 0, clipped: [], covered: [], small: [], brokenImages: [], images: 1, rawText: [] };
const arabic: ArabicFacts = { lang: 'ar', dir: 'rtl', arabicLetters: 400, latinLetters: 10, texts: 20, leftToRight: [], spaced: [], broken: [], foreign: [], digits: { arabic: 0, western: 4 } };

describe('the four answers', () => {
  it('a clean page passes, and looking at nothing is never a pass', () => {
    expect(judgeLayout(layout).result).toBe('passed');
    expect(judgeLayout({ ...layout, elements: 0 }).result).toBe('inconclusive');
    expect(judgeLinks({ checked: [], foreign: 3, skipped: 0, overLimit: 0 })).toMatchObject({ result: 'inconclusive', why: { code: 'why-nothing' } });
    expect(judgeAccessibility({ engine: 'x', passes: 0, violations: [], unsure: [] }).result).toBe('inconclusive');
  });
  it('a clear fault fails; a matter of opinion is left to a person', () => {
    expect(judgeLayout({ ...layout, sideways: 40, widest: '<table>' })).toMatchObject({ result: 'failed', problems: [{ code: 'ui-sideways', element: '<table>', params: { px: '40' } }] });
    expect(judgeLayout({ ...layout, small: [{ name: 'x', element: '<a>', size: '12x12' }] }).result).toBe('inconclusive');
  });
  it('keeps the worst first and says how many were left out', () => {
    const small = Array.from({ length: 60 }, (_, i) => ({ name: `b${i}`, element: '<a>', size: '9x9' }));
    const judged = judgeLayout({ ...layout, small, sideways: 9 });
    expect(judged.problems).toHaveLength(40);
    expect(judged.problems[0]?.code).toBe('ui-sideways');
    expect(judged.limits.at(-1)).toEqual({ code: 'limit-more', params: { n: '21' } });
  });
});

describe('each check', () => {
  it('accessibility: serious fails, minor is for a person, and "not sure" never decides', () => {
    const hit = (impact: string) => ({ id: 'r', impact, help: 'h', nodes: ['<b>'] });
    expect(judgeAccessibility({ engine: 'x', passes: 9, violations: [hit('serious')], unsure: [] }).result).toBe('failed');
    expect(judgeAccessibility({ engine: 'x', passes: 9, violations: [hit('moderate')], unsure: [] }).result).toBe('inconclusive');
    const unsure = judgeAccessibility({ engine: 'x', passes: 9, violations: [], unsure: [hit('serious')] });
    expect(unsure.result).toBe('passed');
    expect(unsure.limits.map((note) => note.code)).toContain('limit-a11y-unsure');
  });
  it('console: a watch that began late cannot give a pass', () => {
    const quiet = { errors: [], failedRequests: [], fromStart: true, watchedMs: 900, foreign: 0 };
    expect(judgeConsole(quiet).result).toBe('passed');
    expect(judgeConsole({ ...quiet, fromStart: false }).result).toBe('inconclusive');
    expect(judgeConsole({ ...quiet, fromStart: false, errors: ['boom', 'boom'] })).toMatchObject({ result: 'failed', problems: [{ code: 'console-error-times', params: { n: '2' } }] });
    expect(judgeConsole({ ...quiet, foreign: 4 }).result).toBe('passed');
    expect(codes(judgeConsole({ ...quiet, failedRequests: [{ what: 'GET /x.js', status: 404 }] }))).toEqual(['console-request']);
  });
  it('links: gone and server errors fail, no answer is not called broken', () => {
    const link = (state: 'ok' | 'gone' | 'error' | 'unknown') => ({ name: 'a', href: '/a', state, detail: '' });
    const facts = { foreign: 0, skipped: 0, overLimit: 0 };
    expect(judgeLinks({ ...facts, checked: [link('ok')] }).result).toBe('passed');
    expect(judgeLinks({ ...facts, checked: [link('ok'), link('gone')] }).result).toBe('failed');
    expect(judgeLinks({ ...facts, checked: [link('error')] }).result).toBe('failed');
    expect(judgeLinks({ ...facts, checked: [link('ok'), link('unknown')] }).result).toBe('inconclusive');
  });
  it('arabic: an English page is not judged', () => {
    expect(judgeArabic(arabic).result).toBe('passed');
    expect(judgeArabic({ ...arabic, lang: 'en', arabicLetters: 3, latinLetters: 500 })).toMatchObject({ result: 'inconclusive', why: { code: 'why-not-arabic' } });
    expect(isArabicPage({ lang: '', arabicLetters: 100, latinLetters: 20 })).toBe(true);
  });
  it('arabic: direction, spacing, language and lost letters fail; mixed digits are for a person', () => {
    const one = [{ text: 'نص عربي', element: '<p>' }];
    expect(codes(judgeArabic({ ...arabic, dir: 'ltr', leftToRight: one }))).toEqual(['ar-page-direction']);
    expect(codes(judgeArabic({ ...arabic, leftToRight: one, spaced: one }))).toEqual(['ar-spaced', 'ar-block-direction']);
    expect(codes(judgeArabic({ ...arabic, lang: 'en' }))).toEqual(['ar-lang']);
    expect(judgeArabic({ ...arabic, lang: 'en', arabicLetters: 0, latinLetters: 90, broken: ['Ø§Ù„'] }).result).toBe('failed');
    expect(judgeArabic({ ...arabic, digits: { arabic: 2, western: 3 } }).result).toBe('inconclusive');
  });
  it('speed: the middle of at least three loads decides', () => {
    const load = (first: number) => ({ first, biggest: first + 100, jump: 0, loaded: first + 200 });
    expect(median([5, 1, 3])).toBe(3);
    expect(median([4, 1, 3, 2])).toBe(2.5);
    expect(judgeSpeed([load(300), load(9000), load(320)], false).result).toBe('passed');
    expect(judgeSpeed([load(2000), load(2100), load(2200)], false).result).toBe('inconclusive');
    expect(codes(judgeSpeed([load(5000), load(5100), load(5200)], false))).toEqual(['speed-first-poor', 'speed-biggest-poor']);
    expect(judgeSpeed([load(300), load(300)], false)).toMatchObject({ result: 'inconclusive', why: { code: 'why-few-loads' } });
    expect(judgeSpeed([1, 2, 3].map(() => ({ jump: 0, loaded: 20 })), false).result).toBe('inconclusive');
    expect(judgeSpeed([], false).result).toBe('inconclusive');
  });
  it('visual: the first picture is not a pass, noise is not a change, a restless page is not judged', () => {
    const facts = { hasBefore: true, sameSize: true, pixels: 1_000_000, changed: 0, moving: 0 };
    expect(judgeVisual({ ...facts, hasBefore: false })).toMatchObject({ result: 'inconclusive', why: { code: 'why-no-picture' } });
    expect(judgeVisual(facts).result).toBe('passed');
    expect(judgeVisual({ ...facts, changed: 200 }).result).toBe('passed');
    expect(judgeVisual({ ...facts, changed: 2000 })).toMatchObject({ result: 'failed', why: { code: 'why-visual' } });
    // A price that changed is a handful of pixels, all in one place.
    expect(judgeVisual({ ...facts, changed: 60, together: 60 }).result).toBe('failed');
    expect(judgeVisual({ ...facts, changed: 60, together: 4 }).result).toBe('passed');
    expect(judgeVisual({ ...facts, cutFrom: 9000 }).limits).toContainEqual({ code: 'limit-visual-cut', params: { height: '9000' } });
    expect(judgeVisual({ ...facts, sameSize: false, before: '1x1', now: '1x2' }).result).toBe('failed');
    expect(judgeVisual({ ...facts, moving: 400_000, changed: 9000 })).toMatchObject({ result: 'inconclusive', why: { code: 'why-moving' } });
  });
  it('api: status, words and fields', () => {
    const answer = { status: 200, type: 'application/json; charset=utf-8', tookMs: 12, body: '{"items":[{"name":"شاي","price":12}]}', cut: false };
    expect(judgeApi(answer, { status: 200 }).result).toBe('passed');
    expect(judgeApi(answer, { status: 200, field: 'items.0.name', equals: 'شاي' }).result).toBe('passed');
    expect(judgeApi(answer, { status: 200, field: 'items.0.price', equals: '12' }).result).toBe('passed');
    expect(codes(judgeApi(answer, { status: 201, contains: 'قهوة', field: 'items.0.price', equals: '13' }))).toEqual(['api-status', 'api-text', 'api-field']);
    expect(codes(judgeApi(answer, { status: 200, field: 'items.1' }))).toEqual(['api-field-missing']);
    expect(codes(judgeApi({ ...answer, body: '<html>' }, { status: 200 }))).toEqual(['api-json']);
    expect(judgeApi({ ...answer, body: '{"a', cut: true }, { status: 200, contains: 'z', field: 'a' }).result).toBe('inconclusive');
  });
  it('a field path never reaches into the language itself', () => {
    expect(valueAt({}, 'constructor.name').found).toBe(false);
    expect(valueAt([1], 'length').found).toBe(true);
    expect(valueAt(null, 'a').found).toBe(false);
  });
});

describe('saved results', () => {
  const saved: CheckResult = { id: 'k-1', kind: 'ui', appId: 'dukkan', locale: 'ar', address: 'demo/shop/#/', at: 5, tookMs: 10, where: 'lab', width: 800, ...judgeLayout({ ...layout, sideways: 5 }) };
  it('come back as they were', () => {
    expect(parseChecks(JSON.parse(JSON.stringify([saved])))).toEqual([saved]);
  });
  it('anything malformed is dropped', () => {
    expect(parseChecks('x')).toEqual([]);
    for (const bad of [null, {}, { ...saved, kind: 'magic' }, { ...saved, result: 'great' }, { ...saved, why: 3 }]) expect(parseCheck(bad)).toBeNull();
    expect(parseCheck({ ...saved, pictureIds: { now: '../../x', before: 'ok-1' } })?.pictureIds).toEqual({ before: 'ok-1' });
  });
});

describe('a page without links', () => {
  const none = { checked: [], foreign: 0, skipped: 0, overLimit: 0 };
  it('is told apart from a page whose links could not be looked at', () => {
    expect(hasNoLinks({ kind: 'links', ...judgeLinks(none) })).toBe(true);
    expect(hasNoLinks({ kind: 'links', ...judgeLinks({ ...none, foreign: 3 }) })).toBe(false);
    expect(hasNoLinks({ kind: 'links', ...judgeLinks({ ...none, skipped: 1 }) })).toBe(false);
    expect(hasNoLinks({ kind: 'ui', ...judgeLinks(none) })).toBe(false);
  });
  it('says how many links were not asked for because the site stopped answering', () => {
    expect(judgeLinks({ ...none, checked: [{ name: 'A', href: '/a', state: 'unknown', detail: 'no answer' }], unanswered: 4 })).toMatchObject({ result: 'inconclusive', limits: [{ code: 'limit-links-unanswered', params: { n: '4' } }] });
  });
});
