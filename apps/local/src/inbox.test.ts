import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { emptyWorkspace, parseWorkspace, type SavedRun, type Workspace } from '@qa/workspace';
import type { TestCase } from '@qa/core';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { stepsMark } from '@qa/proof';
import type { PersonaReport } from '@qa/personas';
import { onlyDemo, projectFrom } from './address';
import { putAway, takeIn, workOf } from './inbox';
import { Store } from './store';

const test: TestCase = { id: 't1', title: 'سلة', locale: 'ar', appId: 'p', startPath: '', source: 'x', steps: [{ id: 's1', kind: 'expectVisible', source: 'x', text: 'x' }] };
const run = (at: number, result: SavedRun['result'] = 'passed'): SavedRun => ({ at, result, cause: null, reason: 'all-checks-held', attempts: 1 });
const issue = { fingerprint: 'f', kind: 'failed-check' as const, appId: 'p', locale: 'ar' as const, what: { code: 'text-not-seen', params: { text: 'x' } }, steps: ['a'], testIds: ['t1'] };

let home = '';
let store: Store;
const saved = (): Workspace => parseWorkspace(store.workspace('p') ?? '') ?? emptyWorkspace();
beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), 'qa-inbox-'));
  store = new Store(home);
  store.saveProject({ id: 'p', name: 'p', origin: 'http://localhost:1/', startPath: '', writes: 'allow', createdAt: 1 });
  store.saveWorkspace('p', JSON.stringify({ ...emptyWorkspace(), tests: [{ id: 't1', title: 'سلة', test, type: 'automation', createdAt: 1, history: [run(5)], lastRun: run(5) }] }));
});
afterEach(() => rmSync(home, { recursive: true, force: true }));

describe('work done outside the page', () => {
  it('is seen at once, but the saved work is only changed when the app takes it in', () => {
    const before = store.workspace('p');
    putAway(store, 'p', { kind: 'run', testId: 't1', run: run(9, 'failed'), issue });
    expect(store.workspace('p')).toBe(before);
    expect(workOf(store, 'p').value.tests[0]?.lastRun?.result).toBe('failed');
    takeIn(store, 'p');
    expect(saved().tests[0]?.history.map((one) => one.at)).toEqual([5, 9]);
    expect(saved().issues[0]).toMatchObject({ count: 1, lastSeen: 9, status: 'open' });
    expect(store.waiting('p')).toEqual([]);
  });
  it('counts a run once, also when the app stopped half way through taking it in', () => {
    putAway(store, 'p', { kind: 'run', testId: 't1', run: run(9, 'failed'), issue });
    store.claimWaiting('p');
    putAway(store, 'p', { kind: 'run', testId: 't1', run: run(9, 'failed'), issue });
    putAway(store, 'p', { kind: 'run', testId: 't1', run: run(12) });
    takeIn(store, 'p');
    takeIn(store, 'p');
    expect(saved().tests[0]?.history.map((one) => one.at)).toEqual([5, 9, 12]);
    expect(saved().issues[0]?.count).toBe(1);
  });
  it('leaves damaged lines out and keeps waiting when the saved work cannot be read', () => {
    store.addWaiting('p', '{"kind":"run","testId":"t1"');
    store.addWaiting('p', '{"kind":"test","test":{"id":"evil","steps":"no"}}');
    store.addWaiting('p', JSON.stringify({ kind: 'issue', at: 3, issue: { fingerprint: 1 } }));
    putAway(store, 'p', { kind: 'run', testId: 'gone', run: run(20), issue });
    expect(workOf(store, 'p').value).toMatchObject({ issues: [], tests: [{ id: 't1', history: [{ at: 5 }] }] });
    store.saveWorkspace('p', 'not json');
    takeIn(store, 'p');
    expect(store.workspace('p')).toBe('not json');
    expect(store.waiting('p')).toHaveLength(4);
  });
  it('never writes a value that is asked for at every run', () => {
    putAway(store, 'p', { kind: 'test', test: { ...test, id: 't2', steps: [{ id: 's1', kind: 'fill', source: 'x', target: { name: 'Password' }, value: 'zq-secret-9', secret: 'ask' }] } });
    expect(store.waiting('p').join()).not.toContain('zq-secret-9');
    takeIn(store, 'p');
    expect(saved().tests.map((one) => one.id)).toEqual(['t1', 't2']);
    expect(readdirSync(join(home, 'projects', 'p')).filter((name) => name.startsWith('outside'))).toEqual([]);
  });
});

describe('an address becomes a project', () => {
  it('only when it is a web address, and never the app itself', () => {
    expect(projectFrom('example.com/shop', 4817)).toMatchObject({ origin: 'https://example.com/', startPath: 'shop', writes: 'ask' });
    expect(projectFrom('localhost:3000', 4817)).toMatchObject({ origin: 'http://localhost:3000/', writes: 'allow' });
    expect(projectFrom('127.0.0.1:4817', 4817)).toBe('own-address');
    for (const bad of ['', 'file:///etc/passwd', 'javascript:alert(1)', 'intranet', 5]) expect(projectFrom(bad, 1), String(bad)).toBe('bad-address');
  });
});

describe('what a tester personality found outside the page', () => {
  const report = (at: number, steps = stepsMark(test)): PersonaReport => ({ persona: 'impatient', at, steps, engine: 'playwright', moments: [{ way: 'double', stepId: 's1', outcome: 'fine' }], advice: [], left: 0, cannot: [] });
  it('is kept beside the test, the newest one stays, and the runs of the test do not change', () => {
    putAway(store, 'p', { kind: 'persona', testId: 't1', report: report(10) });
    putAway(store, 'p', { kind: 'persona', testId: 't1', report: report(8) });
    putAway(store, 'p', { kind: 'persona', testId: 't1', report: { ...report(12), persona: 'new', moments: [{ way: 'links', stepId: 'all', outcome: 'fine' }] } });
    // About other steps, about a test that is gone, or damaged: left out.
    putAway(store, 'p', { kind: 'persona', testId: 't1', report: report(20, 'other') });
    putAway(store, 'p', { kind: 'persona', testId: 'gone', report: report(20) });
    store.addWaiting('p', JSON.stringify({ kind: 'persona', testId: 't1', report: { ...report(30), persona: 'angry' } }));
    takeIn(store, 'p');
    const kept = saved().tests[0];
    expect(kept?.personas?.map((one) => [one.persona, one.at])).toEqual([['impatient', 10], ['new', 12]]);
    expect(kept?.history.map((one) => one.at)).toEqual([5]);
    expect(kept?.lastRun?.at).toBe(5);
  });
  it('is dropped when the steps of the test change, and work saved before there were personalities still opens', () => {
    expect(saved().tests[0]?.personas).toBeUndefined();
    const work = workOf(store, 'p');
    work.recordPersona('t1', report(10));
    expect(work.test('t1')?.personas).toHaveLength(1);
    work.saveTest({ ...test, title: 'new name' });
    expect(work.test('t1')?.personas).toHaveLength(1);
    work.saveTest({ ...test, steps: [{ id: 's1', kind: 'expectVisible', source: 'x', text: 'y' }] });
    expect(work.test('t1')?.personas).toBeUndefined();
  });
});

describe('our own demo apps', () => {
  it('are recognised by their address and nothing else is', () => {
    expect(onlyDemo('https://heyamalnowaiser.github.io/', ['qa-platform/demo/shop/?bugs=P1', '/qa-platform/demo/shop/#/cart'])).toBe(true);
    expect(onlyDemo('http://localhost:4173/', ['qa-platform/demo/clinic/'])).toBe(true);
    for (const [origin, path] of [['https://example.com/', 'qa-platform/demo/shop/'], ['http://heyamalnowaiser.github.io/', 'qa-platform/demo/shop/'], ['https://heyamalnowaiser.github.io.example.com/', 'qa-platform/demo/shop/'], ['http://localhost:4173/', 'qa-platform/demo/shop/../../admin/'], ['http://localhost:4173/', 'https://example.com/qa-platform/demo/shop/'], ['http://localhost:4173/', 'shop/']] as const) expect(onlyDemo(origin, [path])).toBe(false);
    // One page elsewhere is enough to say no.
    expect(onlyDemo('http://localhost:4173/', ['qa-platform/demo/shop/', 'pay'])).toBe(false);
  });
});
