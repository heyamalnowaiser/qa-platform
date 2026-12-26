import type { TestCase } from '@qa/core';
import { describe, expect, it } from 'vitest';
import { exportWorkspace, importWorkspace } from './exchange';
import { healStats, HEALS_KEPT } from './heals';
import { parseWorkspace, WorkspaceStore } from './workspace';

const store = (): WorkspaceStore => {
  const data = new Map<string, string>();
  return new WorkspaceStore({ get: (key) => data.get(key) ?? null, set: (key, value) => void data.set(key, value), remove: (key) => void data.delete(key) });
};
const test = (name = 'Log in'): TestCase => ({ id: 't', title: 'T', locale: 'en', appId: 'dukkan', startPath: '', source: '', steps: [{ id: 's1', kind: 'click', source: '', target: { name } }] });
const heal = { stepId: 's1', kind: 'click', from: 'Log in', to: 'Sign in' } as const;

describe('the list of repairs', () => {
  it('accepting or rejecting is a decision, not a word about whether it was right', () => {
    const ws = store();
    const [a] = ws.recordHeals(test(), [heal]);
    ws.decideHeals([a ?? ''], 'accepted');
    const [b] = ws.recordHeals(test(), [heal]);
    ws.decideHeals([b ?? ''], 'rejected');
    expect(healStats(ws.value.heals)).toEqual({ proposed: 2, accepted: 1, rejected: 1, waiting: 0, right: 0, wrong: 0, notReviewed: 2 });
    ws.reviewHeal(a ?? '', 'wrong', 5);
    expect(healStats(ws.value.heals)).toMatchObject({ wrong: 1, right: 0, notReviewed: 1 });
    ws.reviewHeal(a ?? '', undefined);
    expect(healStats(ws.value.heals)).toMatchObject({ wrong: 0, notReviewed: 2 });
  });

  it('the same proposal is counted once while it waits', () => {
    const ws = store();
    expect(ws.recordHeals(test(), [heal])).toEqual(ws.recordHeals(test(), [heal]));
    expect(ws.value.heals).toHaveLength(1);
  });

  it('a wrong repair can be taken out of the test, and stays in the list', () => {
    const ws = store();
    const [id = ''] = ws.recordHeals(test(), [heal]);
    ws.decideHeals([id], 'accepted');
    expect(ws.undoHeal(id)).toBe(false); // the test is not saved
    ws.saveTest(test('Sign in'));
    ws.reviewHeal(id, 'wrong');
    expect(ws.undoHeal(id)).toBe(true);
    expect(ws.test('t')?.test.steps[0]).toMatchObject({ target: { name: 'Log in' } });
    expect(ws.undoHeal(id)).toBe(false);
    expect(ws.value.heals[0]?.review).toBe('wrong');
  });

  it('older work has none, broken records are dropped, and the list does not grow without end', () => {
    expect(parseWorkspace('{"version":2,"tests":[]}')?.heals).toEqual([]);
    const ws = store();
    for (let i = 0; i < HEALS_KEPT + 5; i++) ws.recordHeals(test(), [{ ...heal, to: `Name ${i}` }]);
    expect(ws.value.heals).toHaveLength(HEALS_KEPT);
    const good = ws.value.heals[0];
    const read = parseWorkspace(JSON.stringify({ version: 2, heals: [good, null, { id: 'x' }, { ...good, review: 'maybe', decision: 'odd' }] }))?.heals;
    expect(read).toEqual([good, good]);
  });

  it('leaves in the export file and comes back whole', () => {
    const ws = store();
    const [id = ''] = ws.recordHeals(test(), [heal]);
    ws.decideHeals([id], 'accepted');
    ws.reviewHeal(id, 'right', 9);
    expect(importWorkspace(exportWorkspace(ws.value, ['accepted', 'right']).text, [])?.workspace.heals).toEqual(ws.value.heals);
  });
});
