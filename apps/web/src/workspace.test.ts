import { describe, expect, it } from 'vitest';
import type { RunResult, TestCase } from '@qa/core';
import type { KeyValueStore } from './storage';
import { stepsMark, type Proof } from '@qa/proof';
import { emptyWorkspace, exportWorkspace, homeSummary, importWorkspace, parseWorkspace, WorkspaceStore } from './workspace';

class MemoryStore implements KeyValueStore {
  data = new Map<string, string>();
  get = (key: string): string | null => this.data.get(key) ?? null;
  set = (key: string, value: string): void => void this.data.set(key, value);
  remove = (key: string): void => void this.data.delete(key);
}

const test = (id: string): TestCase => ({ id, title: `Test ${id}`, locale: 'en', appId: 'dukkan', startPath: 'demo/shop/?lang=en#/', source: 'x', steps: [{ id: 's1', kind: 'expectVisible', source: 'x', text: 'Hello' }] });
const run = (result: RunResult['verdict']['result']): RunResult => ({
  testId: 't', driver: 'in-page', startedAt: 1, finishedAt: 2, attempts: [{ number: 1, outcome: { result, reason: 'check-failed' }, steps: [{ stepId: 's1', index: 0, kind: 'expectVisible', status: result === 'passed' ? 'ok' : 'check-failed', note: { code: 'text-not-seen', params: { text: 'Hello' } }, locator: { strategy: 'text', text: 'Hello' }, startedAt: 1, durationMs: 1, evidence: { takenAt: 1, url: '', title: '', visibleText: '' } }] }],
  verdict: { result, reason: result === 'passed' ? 'all-checks-held' : 'check-failed', cause: result === 'failed' ? 'product-bug' : null, ...(result === 'failed' ? { failedStepId: 's1' } : {}), expectations: [], citedAttempt: 1, attempts: 1 },
});

describe('workspace: save, export, import, reset', () => {
  it('saves to the store and loads again', () => {
    const store = new MemoryStore();
    const ws = new WorkspaceStore(store);
    ws.saveTest(test('a'));
    ws.addGlossary({ term: 'the basket', locale: 'en', kind: 'page', value: 'cart' });
    const again = new WorkspaceStore(store);
    expect(again.value.tests.map((t) => t.id)).toEqual(['a']);
    expect(again.value.glossary).toHaveLength(1);
  });

  it('exports, resets and imports back the same work', () => {
    const ws = new WorkspaceStore(new MemoryStore());
    ws.saveTest(test('a'));
    ws.recordRun(test('a'), run('failed'));
    ws.decideScenario('sc-1', 'rejected');
    const file = ws.exportJson();
    ws.reset();
    expect(ws.value).toEqual(emptyWorkspace());
    expect(ws.importJson(file)).toBe(true);
    expect(ws.value.tests[0]?.lastRun).toMatchObject({ result: 'failed', cause: 'product-bug', failedStep: 1 });
    expect(ws.value.scenarios).toEqual({ 'sc-1': 'rejected' });
  });

  it('refuses a file that is not a workspace and changes nothing', () => {
    const ws = new WorkspaceStore(new MemoryStore());
    ws.saveTest(test('a'));
    expect(ws.importJson('not json')).toBe(false);
    expect(ws.importJson('{"version":1}')).toBe(false);
    expect(ws.value.tests).toHaveLength(1);
  });

  it('drops an imported test that points at another site', () => {
    const evil = { version: 2, tests: [{ id: 'x', title: 'x', test: { ...test('x'), startPath: 'https://example.com/' } }, { id: 'y', title: 'y', test: { ...test('y'), steps: [{ id: 's1', kind: 'open', pageId: 'p', source: '', path: '//example.com' }] } }, { id: 'ok', title: 'ok', test: test('ok') }] };
    expect(parseWorkspace(JSON.stringify(evil))?.tests.map((t) => t.id)).toEqual(['ok']);
  });

  it('replaces a glossary term instead of keeping two meanings', () => {
    const ws = new WorkspaceStore(new MemoryStore());
    ws.addGlossary({ term: 'Pay', locale: 'en', kind: 'button', value: 'Checkout' });
    ws.addGlossary({ term: 'pay', locale: 'en', kind: 'button', value: 'Apply' });
    expect(ws.value.glossary).toEqual([{ term: 'pay', locale: 'en', kind: 'button', value: 'Apply' }]);
  });

  it('counts the same issue again instead of listing it twice', () => {
    const ws = new WorkspaceStore(new MemoryStore());
    const issue = { fingerprint: 'f1', kind: 'failed-check' as const, appId: 'dukkan', locale: 'en' as const, what: { code: 'text-not-seen', params: {} }, steps: ['Open the cart'], testIds: ['a'] };
    ws.reportIssue(issue);
    ws.setIssueStatus(ws.value.issues[0]?.id ?? '', 'closed');
    const again = ws.reportIssue({ ...issue, testIds: ['b'] });
    expect(ws.value.issues).toHaveLength(1);
    expect(again).toMatchObject({ count: 2, status: 'open', testIds: ['a', 'b'] });
  });
});

describe('home summary', () => {
  it('says there is not enough evidence when nothing passed yet', () => {
    const ws = new WorkspaceStore(new MemoryStore());
    expect(homeSummary(ws.value, 'dukkan').release).toBe('no-evidence');
    ws.saveTest(test('a'));
    const summary = homeSummary(ws.value, 'dukkan');
    expect(summary.release).toBe('no-evidence');
    expect(summary.needsYou.neverRun).toHaveLength(1);
  });

  it('says no when a saved test failed or an issue is open', () => {
    const ws = new WorkspaceStore(new MemoryStore());
    ws.saveTest(test('a'));
    ws.saveTest(test('b'));
    ws.recordRun(test('a'), run('passed'));
    ws.recordRun(test('b'), run('failed'));
    const summary = homeSummary(ws.value, 'dukkan');
    expect(summary.release).toBe('no');
    expect(summary.broken.tests.map((t) => t.id)).toEqual(['b']);
    expect(summary.counts).toEqual({ tests: 2, passed: 1, failed: 1, other: 0, notRun: 0 });
  });

  it('says yes only when every saved automation test passed, and review when something is unsettled', () => {
    const ws = new WorkspaceStore(new MemoryStore());
    ws.saveTest(test('a'));
    ws.recordRun(test('a'), run('passed'));
    expect(homeSummary(ws.value, 'dukkan').release).toBe('yes');
    ws.saveTest(test('m'), 'first-manual');
    expect(homeSummary(ws.value, 'dukkan').release).toBe('needs-review');
    expect(homeSummary(ws.value, 'another-app').release).toBe('no-evidence');
  });

  it('remembers how elements were found only from a passing run', () => {
    const ws = new WorkspaceStore(new MemoryStore());
    ws.saveTest(test('a'));
    ws.recordRun(test('a'), run('failed'));
    expect(ws.test('a')?.locators).toBeUndefined();
    ws.recordRun(test('a'), run('passed'));
    expect(ws.test('a')?.locators).toEqual({ s1: { strategy: 'text', text: 'Hello' } });
  });
});

describe('the proof that a test can fail, kept with the test', () => {
  const proofFor = (t: TestCase): Proof => ({ at: 5, steps: stepsMark(t), outcome: 'proven', faults: [{ kind: 'error-page', stepId: 'start', checks: ['s1'], outcome: 'caught', endedAt: 's1', silent: [] }], unchecked: [], left: 0 });

  it('is kept beside the test and touches neither its last run, its history nor the answer on Home', () => {
    const store = new MemoryStore();
    const ws = new WorkspaceStore(store);
    ws.saveTest(test('a'));
    ws.recordRun(test('a'), run('passed'));
    const before = structuredClone(ws.value.tests[0]);
    const home = homeSummary(ws.value, 'dukkan').release;
    ws.recordProof('a', { ...proofFor(test('a')), outcome: 'weak', faults: [{ kind: 'error-page', stepId: 'start', checks: ['s1'], outcome: 'missed', silent: ['s1'] }] });
    const saved = new WorkspaceStore(store).value.tests[0];
    expect(saved?.proof?.outcome).toBe('weak');
    expect({ ...saved, proof: undefined }).toEqual({ ...before, proof: undefined });
    expect(homeSummary(ws.value, 'dukkan').release).toBe(home);
  });

  it('is dropped when the test is saved with other steps or another typed value, and kept when nothing changed', () => {
    const typed = (value: string): TestCase => ({ ...test('a'), steps: [{ id: 's0', kind: 'fill', source: '', target: { name: 'Code' }, value }, ...test('a').steps] });
    const ws = new WorkspaceStore(new MemoryStore());
    ws.saveTest(typed('one'));
    ws.recordProof('a', proofFor(typed('one')));
    ws.saveTest(typed('one'));
    expect(ws.test('a')?.proof).toBeDefined();
    ws.saveTest(typed('two'));
    expect(ws.test('a')?.proof).toBeUndefined();
    // A proof that comes back after the test was edited is about a test that is gone.
    ws.recordProof('a', proofFor(test('a')));
    expect(ws.test('a')?.proof).toBeUndefined();
  });

  it('work saved before this feature opens as it is, and a broken proof is dropped without the test', () => {
    const old = JSON.stringify({ version: 2, tests: [{ id: 'a', title: 'A', type: 'automation', createdAt: 1, history: [], test: test('a') }] });
    expect(parseWorkspace(old)?.tests[0]).toMatchObject({ id: 'a' });
    expect(parseWorkspace(old)?.tests[0]).not.toHaveProperty('proof');
    const bad = JSON.stringify({ version: 2, tests: [{ id: 'a', title: 'A', type: 'automation', createdAt: 1, history: [], test: test('a'), proof: { ...proofFor(test('a')), faults: [] } }] });
    expect(parseWorkspace(bad)?.tests).toHaveLength(1);
    expect(parseWorkspace(bad)?.tests[0]).not.toHaveProperty('proof');
  });

  it('leaves in the export file and comes back whole', () => {
    const ws = new WorkspaceStore(new MemoryStore());
    ws.saveTest(test('a'));
    ws.recordProof('a', proofFor(test('a')));
    const file = exportWorkspace(ws.value, ['s1', 'proven', 'caught']).text;
    expect(importWorkspace(file, [])?.workspace.tests[0]?.proof).toEqual(proofFor(test('a')));
  });
});
