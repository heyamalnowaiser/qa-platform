import type { RunResult, TestCase } from '@qa/core';
import { stepsMark } from '@qa/proof';
import type { CheckResult } from '@qa/checks';
import { describe, expect, it } from 'vitest';
import { speaksFor, standingOf } from './bug';
import { HEALS_KEPT, keepHeals, type HealRecord } from './heals';
import { judgedAt, type ManualSession } from './manual';
import type { KeyValueStore } from './storage';
import { homeSummary, latestChecks, parseWorkspace, WorkspaceStore } from './workspace';

const memory = (): KeyValueStore => {
  const kept = new Map<string, string>();
  return { get: (key) => kept.get(key) ?? null, set: (key, value) => void kept.set(key, value), remove: (key) => void kept.delete(key) };
};
const typing = (value: string, sees = '105', more: object = {}): TestCase => ({ id: 't', title: 'T', locale: 'en', appId: 'a', startPath: '', source: 'x', steps: [{ id: 's1', kind: 'fill', source: 'x', target: { name: 'Quantity' }, value, ...more }, { id: 's2', kind: 'expectVisible', source: 'x', text: sees }] });
const ran = (at: number, result: 'passed' | 'failed' | 'inconclusive' = 'passed'): RunResult => ({ testId: 't', driver: 'in-page', startedAt: at, finishedAt: at, attempts: [{ number: 1, outcome: { result, reason: 'check-failed' }, steps: [] }], verdict: { result, reason: result === 'passed' ? 'all-checks-held' : 'check-failed', cause: result === 'failed' ? 'product-bug' : null, expectations: [], citedAttempt: 1, attempts: 1 } });
const standing = (work: WorkspaceStore): unknown => { const saved = work.test('t'); return saved && standingOf(saved); };

describe('a run speaks only for the steps it did', () => {
  it('another typed value makes the old pass an old one, and a run with the new value counts again', () => {
    const work = new WorkspaceStore(memory());
    work.saveTest(typing('1'));
    work.recordRun(typing('1'), ran(5));
    expect(standing(work)).toBe('passed');
    work.saveTest(typing('2'));
    expect(standing(work)).toBe('changed');
    expect(homeSummary(work.value, 'a')).toMatchObject({ counts: { passed: 0, notRun: 1 }, needsYou: { neverRun: [], changed: [{ id: 't' }] } });
    expect(work.recordRun(typing('2'), ran(6))).toBe(true);
    expect(standing(work)).toBe('passed');
    // Back to the first value: the run in between was not of this test either.
    work.saveTest(typing('1'));
    expect(standing(work)).toBe('changed');
  });
  it('the mark of the change says nothing of the value: it is a word made by chance, and no run holds the value', () => {
    const work = new WorkspaceStore(memory());
    const secret = (value: string): TestCase => typing(value, '105', { target: { name: 'Password' }, secret: 'dummy' });
    const marks = ['Zx-first-1', 'Zx-second-2', 'Zx-first-1', 'Zx-second-2'].map((value) => {
      work.saveTest(secret(value));
      work.recordRun(secret(value), ran(5));
      return work.test('t')?.lastRun?.typed;
    });
    // The same password twice leaves two marks, so a mark cannot be tried against a list of passwords.
    expect(new Set(marks.slice(1)).size).toBe(3);
    expect(JSON.stringify(work.test('t')?.history)).not.toContain('Zx-');
    expect(stepsMark(secret('a'))).toBe(stepsMark(secret('b')));
  });
  it('a value that is taken out and asked for at every run changes nothing; one written in its place does', () => {
    const work = new WorkspaceStore(memory());
    work.saveTest(typing('one'));
    work.recordRun(typing('one'), ran(5));
    work.saveTest(typing('', '105', { secret: 'ask' }));
    expect(standing(work)).toBe('passed');
    work.saveTest(typing('two'));
    expect(standing(work)).toBe('changed');
  });
  it('saving the same steps, or only another title, keeps the pass; runs saved by an older version keep counting', () => {
    const work = new WorkspaceStore(memory());
    const old = { at: 5, result: 'passed', cause: null, reason: 'all-checks-held', attempts: 1, steps: stepsMark(typing('1')) };
    expect(work.importJson(JSON.stringify({ version: 2, tests: [{ id: 't', title: 'T', test: typing('1'), type: 'automation', createdAt: 1, history: [old], lastRun: old }] }))).toBe(true);
    work.saveTest({ ...typing('1'), title: 'New name' });
    expect(standing(work)).toBe('passed');
    work.saveTest(typing('2'));
    expect(standing(work)).toBe('changed');
    const again = parseWorkspace(work.exportJson())?.tests[0];
    expect(again && standingOf(again)).toBe('changed');
  });
  it('a run without a mark is neither yes nor no', () => {
    const saved = { test: typing('1') };
    const run = { at: 1, result: 'passed' as const, cause: null, reason: 'all-checks-held' as const, attempts: 1 };
    expect([speaksFor(saved, run), speaksFor(saved, { ...run, steps: 'x-y' }), speaksFor(saved, { ...run, steps: stepsMark(typing('9')) })]).toEqual(['unknown', 'no', 'yes']);
  });
  it('a failure is not forgotten by changing a step: only a newer run takes it back', () => {
    const work = new WorkspaceStore(memory());
    work.saveTest(typing('1'));
    work.recordRun(typing('1'), ran(5, 'failed'));
    work.saveTest(typing('1', '999'));
    expect(standing(work)).toBe('failed');
    expect(homeSummary(work.value, 'a').broken.tests).toHaveLength(1);
  });
});

describe('a result lands only on a test with the same steps', () => {
  it('the sentence typed again after the saved test was edited does not give it a pass', () => {
    const work = new WorkspaceStore(memory());
    work.saveTest(typing('1'));
    work.saveTest(typing('1', '999'));
    expect(work.keeps(typing('1'))).toBe(false);
    expect(work.recordRun(typing('1'), ran(5))).toBe(false);
    expect(work.recordRun(typing('2', '999'), ran(5))).toBe(false);
    expect(work.test('t')).toMatchObject({ history: [] });
    expect(work.test('t')?.lastRun).toBeUndefined();
    expect(work.recordRun(typing('1', '999'), ran(6))).toBe(true);
  });
  it('a summary from elsewhere with other steps is not taken', () => {
    const work = new WorkspaceStore(memory());
    work.saveTest(typing('1', '999'));
    expect(work.recordSummary('t', { at: 5, result: 'passed', cause: null, reason: 'all-checks-held', attempts: 1, steps: stepsMark(typing('1')) })).toBe(false);
    expect(work.test('t')?.history).toEqual([]);
  });
});

const check = (id: string, at: number, result: CheckResult['result'], more: Partial<CheckResult> = {}): CheckResult => ({ id, kind: 'ui', appId: 'a', locale: 'en', address: 'cart', at, tookMs: 1, where: 'local', width: 375, result, why: { code: 'x', params: {} }, looked: [], problems: [], limits: [], ...more });

describe('page checks', () => {
  it('the newest by its time counts, also when an older one arrives late', () => {
    const work = new WorkspaceStore(memory());
    work.recordCheck(check('new', 20, 'failed'));
    work.recordCheck(check('late', 10, 'passed'));
    expect(latestChecks(work.value, 'a').map((one) => one.id)).toEqual(['new']);
  });
  it('a failure that is still the newest of its page is there after hundreds of others, also after opening the work again', () => {
    const work = new WorkspaceStore(memory());
    work.recordCheck(check('bad', 1, 'failed', { address: 'pay' }));
    for (let i = 0; i < 320; i++) work.recordCheck(check(`c${i}`, 10 + i, 'passed'));
    expect(work.value.checks).toHaveLength(300);
    expect(latestChecks(parseWorkspace(work.exportJson()) ?? work.value, 'a').map((one) => one.id)).toEqual(['bad', 'c319']);
  });
});

describe('repairs', () => {
  const heal = (id: string, more: Partial<HealRecord> = {}): HealRecord => ({ id, at: 1, testId: 't', title: 'T', appId: 'a', stepId: 's1', kind: 'fill', from: 'Amount', to: 'Quantity', decision: 'accepted', ...more });
  it('one that was called wrong and is still used stays, however many come after it', () => {
    const work = new WorkspaceStore(memory());
    const many = Array.from({ length: HEALS_KEPT }, (_, i) => heal(`h${i}`, { to: `Name ${i}`, decision: 'rejected' }));
    work.importJson(JSON.stringify({ version: 2, tests: [{ id: 't', title: 'T', test: typing('1'), type: 'automation', createdAt: 1, history: [] }], heals: [heal('wrong', { review: 'wrong' }), heal('open'), ...many] }));
    work.recordHeals(typing('1'), [{ stepId: 's1', kind: 'fill', from: 'Quantity', to: 'Count' }]);
    expect(work.value.heals).toHaveLength(HEALS_KEPT);
    expect(work.value.heals.slice(0, 2).map((one) => one.id)).toEqual(['wrong', 'open']);
    // Once the test no longer uses it, it goes like any other.
    expect(keepHeals(work.value.heals.concat(heal('x', { decision: 'rejected' })), []).some((one) => one.id === 'wrong')).toBe(false);
  });
});

describe('work done by hand', () => {
  const session = (...at: Array<number | undefined>): ManualSession => ({ updatedAt: 100, steps: at.map((one, i) => ({ id: `x${i}`, action: 'a', expected: '', result: 'passed', note: '', ...(one === undefined ? {} : { at: one }) })) }) as unknown as ManualSession;
  it('is as old as its oldest step', () => {
    expect([judgedAt(session(50, 3, 99)), judgedAt(session(undefined, 40)), judgedAt(session(undefined)), judgedAt(session())]).toEqual([3, 40, 100, 100]);
  });
  it('a note written later does not make a step newer', () => {
    const work = new WorkspaceStore(memory());
    const made = work.saveCase({ appId: 'a', locale: 'en', kind: 'case', title: 'C', priority: 'high', before: '', requirementIds: [], steps: [{ action: 'look', expected: '' }] });
    const id = work.startSession(made.id)?.id ?? '';
    const step = work.session(id)?.steps[0];
    if (!step) throw new Error('no step');
    work.recordStep(id, step.id, { result: 'passed' });
    work.changeSession(id, (one) => { if (one.steps[0]) one.steps[0].at = 7; });
    work.recordStep(id, step.id, { note: 'fine' });
    expect(work.session(id)?.steps[0]).toMatchObject({ at: 7, note: 'fine' });
    work.recordStep(id, step.id, { result: 'failed' });
    expect(work.session(id)?.steps[0]?.at).toBeGreaterThan(7);
  });
});
