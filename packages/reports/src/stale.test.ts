import type { TestCase } from '@qa/core';
import { stepsMark } from '@qa/proof';
import { emptyWorkspace, type SavedRun, type SavedTest, type Workspace } from '@qa/workspace';
import { describe, expect, it } from 'vitest';
import { coverageOf, steadinessOf, standingLabel, trustOf, twinBrief, workTables } from './index';

const make = (text: string): TestCase => ({ id: 't', title: 'T', locale: 'en', appId: 'a', startPath: '', source: '', steps: [{ id: 's1', kind: 'expectVisible', source: '', text }] });
const run = (at: number, more: Partial<SavedRun> = {}): SavedRun => ({ at, result: 'passed', cause: null, reason: 'all-checks-held', attempts: 1, steps: stepsMark(make('105')), ...more });
const history = [1, 2, 3, 4, 5, 6].map((at) => run(at));
const saved = (more: Partial<SavedTest> = {}): SavedTest => ({ id: 't', title: 'T', locale: 'en', appId: 'a', type: 'automation', createdAt: 0, test: make('105'), history, lastRun: run(6), featureId: 'f', requirementIds: ['r'], ...more });
const work = (test: SavedTest): Workspace => ({ ...emptyWorkspace(), tests: [test], features: [{ id: 'f', appId: 'a', name: 'Cart', requirements: [{ id: 'r', ref: '', text: 'x' }] }] });

describe('a pass from before the steps changed', () => {
  it.each([['another step', saved({ test: make('999') })], ['another typed value', saved({ typed: 'v-1' })]])('%s: is not a pass anywhere', (_, test) => {
    const ws = work(test);
    expect(coverageOf(ws, 'a').features[0]).toMatchObject({ state: 'not-run', machine: { passed: 0, none: 1 } });
    expect(steadinessOf(ws, 'a')[0]).toMatchObject({ runs: 0, state: 'not-enough' });
    expect(trustOf(test, []).facts).toMatchObject({ runs: 0, uncounted: 6 });
    expect(standingLabel('en', test)).toBe('Not run since its steps changed');
    expect(JSON.stringify(workTables(ws, { locale: 'en', appId: 'a', hide: [] }).tests.rows)).not.toContain('Passed');
  });
  it('and the same test unchanged is one', () => {
    expect(coverageOf(work(saved()), 'a').features[0]?.state).toBe('passed');
    expect(steadinessOf(work(saved()), 'a')[0]).toMatchObject({ runs: 6, state: 'steady' });
    expect(trustOf(saved(), []).facts.runs).toBe(6);
    expect(standingLabel('en', saved())).toBe('Passed');
  });
});

it('a comparison says the true number of differences', () => {
  const twins: NonNullable<SavedTest['twins']> = { at: 1, steps: stepsMark(make('105')), engine: 'in-page', from: 'en', to: 'ar', twin: { result: 'passed', reason: 'all-checks-held' }, differences: [{ kind: 'cut', in: 'ar', text: 'x' }], more: 230, unsure: 0, open: [], screens: 1, texts: 1 };
  expect(twinBrief('en', saved({ twins })).join(' ')).toContain('231');
});
