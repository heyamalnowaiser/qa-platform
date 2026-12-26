import type { Step, TestCase } from '@qa/core';
import { stepsMark, type FaultResult, type Proof } from '@qa/proof';
import type { HealRecord, SavedRun, SavedTest } from '@qa/workspace';
import { describe, expect, it } from 'vitest';
import { TRUST_CAPS, TRUST_WEIGHTS, trustOf } from './trust';
import { trustWords } from './trust-words';

const press: Step = { id: 's1', kind: 'click', source: '', target: { name: 'Add' } };
const see: Step = { id: 's2', kind: 'expectVisible', source: '', text: 'Added' };
const caseOf = (...steps: Step[]): TestCase => ({ id: 't', title: 'T', locale: 'en', appId: 'a', startPath: '', source: '', steps });
const good = caseOf(press, see);

const run = (test: TestCase, more: Partial<SavedRun> = {}): SavedRun => ({ at: 1, result: 'passed', cause: null, reason: 'all-checks-held', attempts: 1, steps: stepsMark(test), ...more });
const runs = (n: number, more: Partial<SavedRun> = {}, test = good): SavedRun[] => Array.from({ length: n }, () => run(test, more));
const fault = (outcome: FaultResult['outcome']): FaultResult => ({ kind: 'ignored', stepId: 's1', checks: ['s2'], outcome, silent: [], ...(outcome === 'unclear' ? { why: 'stopped' as const } : {}) });
const proof = (outcome: Proof['outcome'], faults: FaultResult[], test = good): Proof => ({ at: 1, steps: stepsMark(test), outcome, faults, unchecked: [], left: 0, ...(outcome === 'not-proven' ? { why: 'all-unclear' as const } : {}) });
const proven = proof('proven', [fault('caught')]);
const saved = (history: SavedRun[], more: Partial<SavedTest> = {}): SavedTest => ({ id: 't', title: 'T', locale: 'en', appId: 'a', test: good, type: 'automation', createdAt: 1, history, ...more });
const heal = (more: Partial<HealRecord> = {}): HealRecord => ({ id: 'h', at: 1, testId: 't', title: 'T', appId: 'a', stepId: 's1', kind: 'click', from: 'Put', to: 'Add', decision: 'accepted', ...more });

describe('the Trust Score', () => {
  it('the parts add up to 100, and only a proven, steady, well evidenced test gets there', () => {
    expect(Object.values(TRUST_WEIGHTS).reduce((sum, n) => sum + n, 0)).toBe(100);
    expect(trustOf(saved(runs(5), { proof: proven }), [])).toMatchObject({ state: 'scored', score: 100, level: 'high', next: 'nothing' });
  });

  it('gives no number below five runs of the test as it is now', () => {
    const few = trustOf(saved(runs(4), { proof: proven }), []);
    expect(few).toMatchObject({ state: 'not-enough', missing: 1, next: 'run-more' });
    expect(few.score).toBeUndefined();
    // Runs from before a change, or from a version that did not note the steps, do not speak for this test.
    const old = saved([...runs(9, { steps: 'a-b' }), ...Array.from({ length: 9 }, () => { const old = run(good); delete old.steps; return old; })]);
    expect(trustOf(old, [])).toMatchObject({ state: 'not-enough', facts: { runs: 0, uncounted: 18 } });
    expect(trustOf(saved([]), [])).toMatchObject({ state: 'not-enough', missing: 5 });
  });

  it('a weak or never proven test cannot get a top score, however good the rest is', () => {
    const weak = trustOf(saved(runs(10), { proof: proof('weak', [fault('caught'), fault('missed')]) }), []);
    expect(weak).toMatchObject({ score: TRUST_CAPS.weak, level: 'low', capped: 'weak', next: 'fix-weak' });
    const never = trustOf(saved(runs(10)), []);
    expect(never).toMatchObject({ score: 65, level: 'medium', next: 'prove', facts: { proof: 'none' } });
    expect(TRUST_CAPS.unproven).toBeLessThan(80);
    expect(trustOf(saved(runs(10), { proof: proof('not-proven', [fault('unclear')]) }), [])).toMatchObject({ level: 'medium', next: 'make-provable' });
    // A proof of other steps is no proof of these.
    expect(trustOf(saved(runs(10), { proof: { ...proven, steps: 'x-y' } }), [])).toMatchObject({ level: 'medium', facts: { proof: 'old' }, next: 'prove' });
  });

  it('does not know whether the product is good: a test that always fails is as trustworthy as one that always passes', () => {
    const failing = runs(6, { result: 'failed', cause: 'product-bug', reason: 'check-failed' });
    expect(trustOf(saved(failing, { proof: proven }), []).score).toBe(trustOf(saved(runs(6), { proof: proven }), []).score);
  });

  it('one bug that came and was fixed costs nothing; an answer that keeps changing does', () => {
    const failed = (n: number): SavedRun[] => runs(n, { result: 'failed', cause: 'product-bug', reason: 'check-failed' });
    expect(trustOf(saved([...runs(3), ...failed(2), ...runs(3)], { proof: proven }), []).score).toBe(100);
    const odd = trustOf(saved([...runs(1), ...failed(1), ...runs(1), ...failed(1), ...runs(1), ...failed(1)], { proof: proven }), []);
    expect(odd.points?.steady).toBe(10);
    expect(odd.next).toBe('steady');
    const split = trustOf(saved([...runs(3), ...runs(2, { result: 'inconclusive', reason: 'attempts-disagree' })], { proof: proven }), []);
    expect(split.points?.steady).toBe(5);
    expect(split.next).toBe('steady');
  });

  it('a test that mostly reaches no verdict stays low, proven or not', () => {
    const stuck = trustOf(saved([...runs(1), ...runs(5, { result: 'blocked', cause: 'environment-problem', reason: 'driver-error' })], { proof: proven }), []);
    expect(stuck.level).toBe('low');
    expect(stuck.next).toBe('decide');
  });

  it('counts a repair only as far as a person vouched for it', () => {
    const of = (...heals: HealRecord[]): ReturnType<typeof trustOf> => trustOf(saved(runs(5), { proof: proven }), heals);
    expect(of(heal({ review: 'right' })).score).toBe(100);
    expect(of(heal())).toMatchObject({ points: { repairs: 7 }, next: 'review-repair' });
    expect(of(heal({ review: 'wrong' }))).toMatchObject({ score: TRUST_CAPS['wrong-repair'], capped: 'wrong-repair', next: 'undo-repair' });
    // Not in the test any more, of another test, or never accepted: it says nothing about this one.
    expect(of(heal({ review: 'wrong', to: 'Other' }), heal({ review: 'wrong', testId: 'z' }), heal({ decision: 'rejected' })).score).toBe(100);
  });

  it('checks that showed nothing new, and presses nobody checked, cost points', () => {
    expect(trustOf(saved(runs(5, { weakChecks: 1 }), { proof: proven }), [])).toMatchObject({ points: { evidence: 15 }, next: 'new-check' });
    const longer = caseOf(press, see, { ...press, id: 's3' });
    expect(trustOf(saved(runs(5, {}, longer), { test: longer, proof: proof('proven', [fault('caught')], longer) }), [])).toMatchObject({ points: { evidence: 20 }, next: 'check-last' });
  });

  it('only the newest ten runs count', () => {
    expect(trustOf(saved([...runs(20, { result: 'inconclusive', reason: 'attempts-disagree' }), ...runs(10)], { proof: proven }), []).score).toBe(100);
  });
});

describe('the Trust Score in words', () => {
  it('always gives every part with its reason, and one next step, in both languages', () => {
    const all = [saved([]), saved(runs(10)), saved(runs(6), { proof: proven }), saved(runs(6), { proof: proof('weak', [fault('missed')]) }), saved(runs(6, { result: 'blocked', reason: 'driver-error' }))];
    for (const one of all) {
      for (const locale of ['en', 'ar'] as const) {
        const said = trustWords(locale, trustOf(one, [heal()]));
        expect(said.parts).toHaveLength(4);
        for (const text of [said.label, said.next, ...said.parts.map((part) => part.why)]) {
          expect(text.length).toBeGreaterThan(3);
          expect(text).not.toMatch(/[{}]|undefined|NaN/);
        }
      }
    }
  });
  it('shows no number when there is not enough data', () => {
    const said = trustWords('en', trustOf(saved(runs(2)), []));
    expect(said.label).toBe('Not enough data');
    expect(said.parts.every((part) => part.points === '')).toBe(true);
    expect(said.next).toContain('Run it 3 more');
  });
  it('says why the score is less than its parts', () => {
    expect(trustWords('en', trustOf(saved(runs(9), { proof: proof('weak', [fault('missed')]) }), [])).cap).toContain('49');
  });
});
