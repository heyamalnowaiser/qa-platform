import type { TestCase } from '@qa/core';
import { stepsMark } from '@qa/proof';
import { emptyWorkspace, type ManualCase, type ManualSession, type SavedTest, type Workspace } from '@qa/workspace';
import { describe, expect, it } from 'vitest';
import { adviseRelease } from './advise';

const DAY = 86_400_000;
const NOW = 1_800_000_000_000;
const test: TestCase = { id: 'a', title: 'A', locale: 'en', appId: 'shop', startPath: '', source: '', steps: [{ id: 's1', kind: 'fill', source: '', target: { name: 'Quantity' }, value: '1' }] };
const run = { at: NOW - DAY, result: 'passed' as const, cause: null, reason: 'all-checks-held' as const, attempts: 1, steps: stepsMark(test) };
const work = (more: Partial<SavedTest> = {}, rest: Partial<Workspace> = {}): Workspace => ({ ...emptyWorkspace(), versions: { shop: [{ name: '1', at: NOW - 3 * DAY }] }, tests: [{ id: 'a', title: 'A', locale: 'en', appId: 'shop', type: 'automation', createdAt: 1, test, history: [run], lastRun: run, ...more }], ...rest });
const codes = (ws: Workspace): [string, string[]] => { const said = adviseRelease(ws, 'shop', NOW); return [said.answer, [...said.untested, ...said.found].filter((one) => one.weight !== 'note').map((one) => one.code)]; };

it('a pass with another typed value is no go', () => {
  expect(codes(work())).toEqual(['go', []]);
  expect(codes(work({ typed: 'v-1' }))).toEqual(['needs-review', ['steps-changed']]);
});

describe('by hand', () => {
  const session = (...at: number[]): Partial<Workspace> => ({
    cases: [{ id: 'm', kind: 'case', title: 'M', appId: 'shop', locale: 'en', before: '', priority: 'high', steps: at.map((_, i) => ({ id: `x${i}`, action: 'look', expected: '' })), requirementIds: [], createdAt: 1, updatedAt: 1 } as ManualCase],
    sessions: [{ id: 'n', source: 'manual', caseId: 'm', appId: 'shop', locale: 'en', kind: 'case', title: 'M', before: '', steps: at.map((one, i) => ({ id: `x${i}`, action: 'look', expected: '', result: 'passed', note: '', at: one })), requirementIds: [], status: 'finished', at: 0, startedAt: Math.min(...at), updatedAt: NOW, finishedAt: NOW, pauses: 1 } as ManualSession],
  });
  it('a session finished today is as old as its oldest step', () => {
    expect(codes(work({}, session(NOW - DAY, NOW)))).toEqual(['go', []]);
    expect(codes(work({}, session(NOW - 5 * DAY, NOW)))).toEqual(['needs-review', ['other-version']]);
    expect(codes(work({}, { ...session(NOW - 30 * DAY, NOW), versions: { shop: [{ name: '1', at: 1 }] } }))).toEqual(['needs-review', ['too-old']]);
  });
});
