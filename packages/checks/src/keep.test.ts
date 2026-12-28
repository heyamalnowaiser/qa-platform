import { describe, expect, it } from 'vitest';
import { expectedNote, keepChecks, newestChecks, parseCheck, parseChecks, type CheckResult } from './index';

const api = (id: string, at: number, result: CheckResult['result'], expected?: CheckResult['expected']): CheckResult => ({ id, kind: 'api', appId: 'a', locale: 'en', address: 'api/cart', at, tookMs: 1, where: 'local', width: 1280, result, why: { code: 'x', params: {} }, looked: [], problems: [], limits: [], ...(expected ? { expected } : {}) });
const ids = (list: readonly CheckResult[]): string[] => list.map((one) => one.id);

describe('which check is the same one again', () => {
  it('two API checks on one address that expect different things stand side by side', () => {
    const list = [api('total', 1, 'failed', { status: 200, field: 'total', equals: '105' }), api('status', 2, 'passed', { status: 200 }), api('text', 3, 'passed', { status: 200, contains: 'tea' })];
    expect(ids(newestChecks(list))).toEqual(['total', 'status', 'text']);
    expect(ids(newestChecks([...list, api('fixed', 4, 'passed', { status: 200, field: 'total', equals: '105' })]))).toEqual(['fixed', 'status', 'text']);
  });
  it('one saved before the expectation was written down still loads, and any newer one takes its place', () => {
    const old = api('old', 1, 'failed');
    expect(parseCheck(JSON.parse(JSON.stringify(old)))).toEqual(old);
    expect(ids(newestChecks([old]))).toEqual(['old']);
    expect(ids(newestChecks([old, api('new', 2, 'passed', { status: 200 })]))).toEqual(['new']);
    expect(ids(newestChecks([api('new', 1, 'passed', { status: 200 }), { ...old, at: 2 }]))).toEqual(['new', 'old']);
  });
  it('the expectation comes back as it was, and a damaged one is left out', () => {
    const one = api('x', 1, 'passed', { status: 200, contains: 'a', field: 'b.c', equals: 'd' });
    expect(parseCheck(JSON.parse(JSON.stringify(one)))).toEqual(one);
    expect(parseCheck({ ...one, expected: { status: 'ok' } })?.expected).toBeUndefined();
    expect(expectedNote(one.expected ?? { status: 1 }).params.what).toBe('200, "a", b.c = "d"');
  });
});

describe('what is kept', () => {
  it('goes by time, never drops the newest answer of a page that is no pass, and an old failure never comes back', () => {
    const page = (id: string, at: number, result: CheckResult['result'], address: string): CheckResult => ({ ...api(id, at, result), kind: 'ui', address });
    const list = [page('a-bad', 1, 'failed', 'a'), page('b-bad', 2, 'failed', 'b'), page('c-open', 3, 'inconclusive', 'c'), page('b-ok', 4, 'passed', 'b'), page('d-ok', 5, 'passed', 'd')];
    expect(ids(keepChecks(list, 4))).toEqual(['a-bad', 'c-open', 'b-ok', 'd-ok']);
    expect(ids(keepChecks(list, 2))).toEqual(['a-bad', 'c-open']);
    expect(ids(keepChecks(list, 1))).toEqual(['a-bad', 'c-open']);
  });
  it('reading old work follows the same rule', () => {
    const many = Array.from({ length: 310 }, (_, i) => ({ ...api(`p${i}`, 10 + i, 'passed'), kind: 'ui' as const }));
    expect(ids(parseChecks([{ ...api('bad', 1, 'failed'), kind: 'ui', address: 'pay' }, ...many]))[0]).toBe('bad');
  });
});
