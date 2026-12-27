import type { RunResult, TestCase } from '@qa/core';
import { describe, expect, it } from 'vitest';
import { parseWorkspace, summariseRun, testsAndPages, visitedPages, WorkspaceStore, type KeyValueStore } from './index';

const memory = (): KeyValueStore => {
  const data = new Map<string, unknown>();
  return { get: (key: string) => data.get(key) ?? null, set: (key: string, value: unknown) => void data.set(key, value), remove: (key: string) => void data.delete(key) } as unknown as KeyValueStore;
};
const TEST = { id: 't1', title: 'Cart', locale: 'en', appId: 'shop', startPath: '', source: '', steps: [{ id: 's1', kind: 'open', source: '', path: 'cart' }, { id: 's2', kind: 'click', source: '', target: { name: 'Checkout' } }, { id: 's3', kind: 'expectVisible', source: '', text: 'Order placed' }] } as unknown as TestCase;
const runOn = (urls: string[], result = 'passed'): RunResult =>
  ({ finishedAt: 10, verdict: { result, cause: null, reason: 'all-held', attempts: 1, citedAttempt: 1, expectations: [] }, attempts: [{ number: 1, steps: urls.map((url, i) => ({ stepId: `s${i + 1}`, note: { code: 'x' }, evidence: { takenAt: 1, url, title: '', visibleText: '' } })) }] }) as unknown as RunResult;
const known = (urls: string[], routes: string[] = [], basePath = ''): ReturnType<typeof testsAndPages> => {
  const work = new WorkspaceStore(memory());
  work.saveTest(TEST);
  work.recordRun(TEST, runOn(urls));
  return testsAndPages(work.value, 'shop', routes, basePath);
};

describe('the pages a passing run was on', () => {
  it('keeps the page and leaves out the query, which holds values', () => {
    expect(visitedPages(runOn(['/shop/cart?token=abc', '/shop/#/login?next=1', '/shop/cart?token=def', '/shop/help#top']))).toEqual(['/shop/cart', '/shop/#/login', '/shop/help']);
  });
  it('only a passing run counts, and a list that is not whole is no list', () => {
    expect(summariseRun(TEST, runOn(['/a'], 'failed')).pages).toBeUndefined();
    expect(visitedPages(runOn(['/a', '']))).toBeNull();
    expect(visitedPages(runOn(Array.from({ length: 41 }, (_, i) => `/p${i}`)))).toBeNull();
  });
  it('hash routes, their start page without a hash, and the pages of the profile share one kind of address', () => {
    const { tests, routes } = known(['/shop/', '/shop/#/cart'], ['#/', '#/cart?bugs=none', 'help/']);
    expect(tests).toEqual([{ id: 't1', title: 'Cart', pages: ['', 'cart'], words: ['Checkout', 'Order placed'] }]);
    expect(routes).toEqual(['', 'cart', 'help']);
    expect(known(['/x/demo/shop/?lang=en'], [], 'demo/shop/').tests[0]?.pages).toEqual(['']);
  });
  it('changed steps, and a run of an earlier version, leave the pages unknown', () => {
    const work = new WorkspaceStore(memory());
    work.saveTest(TEST);
    work.recordRun(TEST, runOn(['/cart']));
    work.updateTest('t1', (saved) => (saved.test = { ...saved.test, steps: saved.test.steps.slice(0, 2) }));
    expect(testsAndPages(work.value, 'shop', [], '').tests[0]?.pages).toBeNull();
    const old = parseWorkspace(JSON.stringify({ version: 2, tests: [{ id: 't1', title: 'Cart', test: TEST, history: [{ at: 1, result: 'passed' }] }] }));
    expect(old && testsAndPages(old, 'shop', [], '').tests[0]?.pages).toBeNull();
  });
  it('a stored list with something wrong in it is dropped whole', () => {
    const read = parseWorkspace(JSON.stringify({ version: 2, tests: [{ id: 't1', title: 'Cart', test: TEST, history: [{ at: 1, result: 'passed', pages: ['/cart', 7] }] }] }));
    expect(read?.tests[0]?.history[0]?.pages).toBeUndefined();
  });
});
