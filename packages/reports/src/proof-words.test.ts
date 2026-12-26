import type { Step, TestCase } from '@qa/core';
import { stepsMark, type FaultResult, type Proof } from '@qa/proof';
import { describe, expect, it } from 'vitest';
import { proofState, proofWords } from './proof-words';

const test: TestCase = { id: 't', title: 't', locale: 'en', appId: 'a', startPath: '', source: '', steps: [{ id: 's1', kind: 'click', source: '', target: { name: 'Pay' } }, { id: 's2', kind: 'expectHidden', source: '', text: 'Error' }, { id: 's3', kind: 'expectVisible', source: '', text: 'Paid' }] };
const say = (step: Step): string => `<${step.id}>`;
const fault = (rest: Partial<FaultResult>): FaultResult => ({ kind: 'ignored', stepId: 's1', checks: ['s2', 's3'], outcome: 'caught', endedAt: 's3', silent: ['s2'], ...rest });
const proof = (rest: Partial<Proof>): Proof => ({ at: 1, steps: stepsMark(test), outcome: 'proven', faults: [fault({})], unchecked: [], left: 0, ...rest });

describe('the proof in words', () => {
  it('says which check failed and which noticed nothing', () => {
    const words = proofWords('en', test, proof({}), say);
    expect(words.summary[0]).toContain('Noticed: 1.');
    expect(words.faults[0]).toMatchObject({ what: expect.stringContaining('<s1>') as string, result: expect.stringContaining('<s3>') as string, silent: ['This check noticed nothing: <s2>'] });
    expect(words.faults[0]?.advice).toBeUndefined();
  });

  it('a weak test is told what to add, by what its checks are', () => {
    const seen = proofWords('en', test, proof({ outcome: 'weak', faults: [fault({ outcome: 'missed' })] }), say);
    expect(seen.faults[0]?.advice).toContain('appears only after this step');
    const hidden = proofWords('en', test, proof({ outcome: 'weak', faults: [fault({ outcome: 'missed', checks: ['s2'] })] }), say);
    expect(hidden.faults[0]?.advice).toContain('must be visible');
  });

  it('a stop or a failure elsewhere is called no proof, in both languages', () => {
    for (const why of ['stopped', 'undecided', 'elsewhere', 'not-placed'] as const) {
      const one = proof({ outcome: 'not-proven', why: 'all-unclear', faults: [fault({ outcome: 'unclear', why })] });
      expect(proofWords('en', test, one, say).faults[0]?.result).toMatch(/^No proof/);
      expect(proofWords('ar', test, one, say).faults[0]?.result).toMatch(/^مو إثبات/);
    }
  });

  it('an old proof is not shown as if it still held', () => {
    const edited = { ...test, steps: test.steps.slice(0, 2) };
    expect(proofState(edited, proof({}))).toBe('old');
    expect(proofWords('ar', edited, proof({}), say)).toMatchObject({ state: 'old', summary: [], faults: [] });
    expect(proofState(test, undefined)).toBe('none');
  });

  it('leaves no unfilled place in any sentence', () => {
    const all = [proof({ left: 2, unchecked: ['s1'] }), proof({ outcome: 'not-proven', why: 'not-passing', first: { result: 'blocked', reason: 'needs-approval', stepId: 's1' }, faults: [] }), ...(['no-checks', 'no-fault'] as const).map((why) => proof({ outcome: 'not-proven', why, faults: [] })), ...(['stayed', 'error-page'] as const).map((kind) => proof({ outcome: 'weak', faults: [fault({ kind, stepId: 'start', outcome: 'missed' })] }))];
    for (const locale of ['en', 'ar'] as const) for (const one of all) expect(JSON.stringify(proofWords(locale, test, one, say))).not.toMatch(/\{\w+\}|undefined/);
  });
});
