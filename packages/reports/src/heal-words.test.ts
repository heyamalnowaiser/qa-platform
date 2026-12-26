import { healStats, type HealRecord } from '@qa/workspace';
import { describe, expect, it } from 'vitest';
import { healSummary } from './heal-words';

const one = (rest: Partial<HealRecord>): HealRecord => ({ id: 'h', at: 1, testId: 't', title: '', appId: 'a', stepId: 's', kind: 'click', from: 'a', to: 'b', decision: 'accepted', ...rest });

describe('the user\'s own repairs in words', () => {
  it('never calls an unreviewed repair right', () => {
    const said = healSummary('en', healStats([one({}), one({})])).join(' ');
    expect(said).toContain('Known to be right: 0');
    expect(said).toContain('not known');
  });
  it('gives both numbers with their size', () => {
    const list = healStats([one({ review: 'right' }), one({ review: 'wrong' }), one({})]);
    expect(healSummary('en', list)[1]).toBe('A person reviewed 2 of 3: right 1, wrong 1. Not reviewed: 1; these are not counted as right.');
    expect(healSummary('ar', list)[1]).toContain('غلط 1');
  });
});
