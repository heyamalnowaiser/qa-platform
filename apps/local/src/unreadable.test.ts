import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { TestCase } from '@qa/core';
import { judgeArabic, judgeLayout, judgeLinks } from '@qa/checks';
import { stepsMark } from '@qa/proof';
import { emptyWorkspace, parseWorkspace, type SavedRun, type SavedTest } from '@qa/workspace';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { checkOrder, doesNotApply } from './checks';
import { Desk } from './desk';
import type { Engine } from './engine';
import { putAway, takeIn, workOf } from './inbox';
import { buildMcp } from './mcp';
import { Store } from './store';

const make = (text: string, value = '1'): TestCase => ({ id: 't1', title: 'T', locale: 'en', appId: 'p', startPath: '', source: 'x', steps: [{ id: 's1', kind: 'fill', source: 'x', target: { name: 'Quantity' }, value }, { id: 's2', kind: 'expectVisible', source: 'x', text }] });
const run = (at: number, test: TestCase, result: SavedRun['result'] = 'passed'): SavedRun => ({ at, result, cause: null, reason: 'all-checks-held', attempts: 1, steps: stepsMark(test) });
const issue = { fingerprint: 'f', kind: 'failed-check' as const, appId: 'p', locale: 'en' as const, what: { code: 'text-not-seen', params: {} }, steps: ['a'], testIds: ['t1'] };
let home = '';
let store: Store;
const save = (test: TestCase): void => store.saveWorkspace('p', JSON.stringify({ ...emptyWorkspace(), tests: [{ id: 't1', title: 'T', test, type: 'automation', createdAt: 1, history: [] }] }));
const kept = (): SavedTest | undefined => parseWorkspace(store.workspace('p') ?? '')?.tests[0];
beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), 'qa-unread-'));
  store = new Store(home);
  store.saveProject({ id: 'p', name: 'p', origin: 'http://localhost:1/', startPath: '', writes: 'allow', createdAt: 1 });
});
afterEach(() => rmSync(home, { recursive: true, force: true }));

describe('a run from outside counts only for the test it was a run of', () => {
  it('other steps or another typed value: the test keeps what it had, and a failure is still an issue, once', () => {
    save(make('999'));
    putAway(store, 'p', { kind: 'run', testId: 't1', run: run(5, make('105')), test: make('105') });
    putAway(store, 'p', { kind: 'run', testId: 't1', run: run(6, make('999', '2')), test: make('999', '2') });
    putAway(store, 'p', { kind: 'run', testId: 't1', run: run(7, make('105')) });
    putAway(store, 'p', { kind: 'run', testId: 't1', run: run(8, make('105'), 'failed'), test: make('105'), issue });
    store.claimWaiting('p');
    putAway(store, 'p', { kind: 'run', testId: 't1', run: run(8, make('105'), 'failed'), test: make('105'), issue });
    expect(workOf(store, 'p').value.tests[0]?.history).toEqual([]);
    takeIn(store, 'p');
    takeIn(store, 'p');
    expect(kept()?.history).toEqual([]);
    expect(parseWorkspace(store.workspace('p') ?? '')?.issues).toMatchObject([{ fingerprint: 'f', count: 1 }]);
  });
  it('the same steps count', () => {
    save(make('999'));
    putAway(store, 'p', { kind: 'run', testId: 't1', run: run(5, make('999')), test: make('999') });
    takeIn(store, 'p');
    expect(kept()?.lastRun?.at).toBe(5);
  });
});

describe('saved work that cannot be read', () => {
  const good = JSON.stringify({ ...emptyWorkspace(), tests: [{ id: 't1', title: 'T', test: make('x'), type: 'automation', createdAt: 1, history: [] }] });
  const broken: Array<[string, string]> = [['half a file', good.slice(0, 60)], ['an empty file', ''], ['another version', '{"version":7}'], ['one test that cannot be read', JSON.stringify({ ...emptyWorkspace(), tests: [{ id: 'x' }] })]];
  it.each(broken)('%s is said, and is never "no work"', async (_, text) => {
    writeFileSync(join(home, 'projects', 'p', 'workspace.json'), text);
    const desk = new Desk(store, {} as Engine);
    expect(() => desk.savedTests(desk.project('p'))).toThrow(/unreadable/);
    expect(() => desk.setVersion(desk.project('p'), '2')).toThrow(/unreadable/);
    expect(store.waiting('p')).toEqual([]);
    const server = buildMcp(desk);
    const client = new Client({ name: 'test', version: '1' });
    const [a, b] = InMemoryTransport.createLinkedPair();
    await Promise.all([server.connect(a), client.connect(b)]);
    for (const name of ['list_saved_tests', 'release_advice', 'get_report', 'get_open_issues']) {
      const answer = await client.callTool({ name, arguments: { project: 'p' } });
      expect(answer.isError, name).toBe(true);
      expect(JSON.stringify(answer.content)).toMatch(/cannot be read/);
      expect(JSON.stringify(answer.content)).not.toMatch(/answer: /);
    }
    await client.close();
  });
  it('good work and no work yet are both fine', () => {
    const desk = new Desk(store, {} as Engine);
    expect(desk.savedTests(desk.project('p'))).toEqual([]);
    store.saveWorkspace('p', good);
    expect(desk.savedTests(desk.project('p'))).toHaveLength(1);
  });
  it('results that wait and cannot be opened are not "nothing waits"', () => {
    store.addWaiting('p', '{}');
    rmSync(join(home, 'projects', 'p', 'outside-work.ndjson'));
    new Store(join(home, 'projects', 'p', 'outside-work.ndjson'));
    expect(() => store.waiting('p')).toThrow();
  });
});

describe('the Arabic check nobody asked for by name', () => {
  const english = judgeArabic({ lang: 'en', dir: 'ltr', arabicLetters: 0, latinLetters: 90, texts: 5, leftToRight: [], spaced: [], broken: [], foreign: [], digits: { arabic: 0, western: 0 } });
  const order = checkOrder({ kinds: ['arabic'], path: '' });
  if (!order) throw new Error('no order');
  it('does not apply to an English page; asked for by name it answers as before', () => {
    expect(doesNotApply({ ...order, unasked: true }, english)).toBe(true);
    expect(doesNotApply(order, english)).toBe(false);
  });
  it('still speaks when letters are broken, or the page is Arabic', () => {
    expect(doesNotApply({ ...order, unasked: true }, judgeArabic({ lang: 'en', dir: 'ltr', arabicLetters: 0, latinLetters: 90, texts: 5, leftToRight: [], spaced: [], broken: ['Ø§'], foreign: [], digits: { arabic: 0, western: 0 } }))).toBe(false);
    expect(doesNotApply({ ...order, unasked: true }, judgeLayout({ elements: 0, controls: 0, sideways: 0, clipped: [], covered: [], small: [], brokenImages: [], images: 0, rawText: [] }))).toBe(false);
  });
});

it('an API field that must be empty is a real expectation', () => {
  expect(checkOrder({ kinds: ['api'], path: '', api: { status: 200, field: 'error', equals: '' } })?.api).toEqual({ status: 200, field: 'error', equals: '' });
});

describe('the links check of a page without links', () => {
  const order = checkOrder({ kinds: ['links'], path: '' });
  if (!order) throw new Error('no order');
  const none = { checked: [], foreign: 0, skipped: 0, overLimit: 0 };
  it('is left out when nobody asked for it by name, and answers when somebody did', () => {
    expect(doesNotApply({ ...order, unasked: true }, judgeLinks(none), 'links')).toBe(true);
    expect(doesNotApply(order, judgeLinks(none), 'links')).toBe(false);
    expect(doesNotApply({ ...order, unasked: true }, judgeLinks({ ...none, skipped: 2 }), 'links')).toBe(false);
  });
});
