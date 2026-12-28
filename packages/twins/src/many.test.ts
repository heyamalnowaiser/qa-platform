import { stepsMark } from '@qa/proof';
import type { TestCase } from '@qa/core';
import { expect, it } from 'vitest';
import { differencesIn, DIFFERENCES_KEPT, parseTwins, twinState, type TwinReport } from './index';

const test: TestCase = { id: 't', title: 'T', locale: 'en', appId: 'a', startPath: '', source: '', steps: [{ id: 's1', kind: 'expectVisible', source: '', text: 'x' }] };
const report = (n: number): TwinReport => ({ at: 1, steps: stepsMark(test), engine: 'in-page', from: 'en', to: 'ar', first: { result: 'passed', reason: 'all-checks-held' }, twin: { result: 'passed', reason: 'all-checks-held' }, differences: Array.from({ length: n }, (_, i) => ({ kind: 'cut' as const, in: 'ar' as const, text: `t${i}` })), unsure: 0, open: [], screens: 1, texts: n });

it('a comparison with very many differences is read back with its true number, however often it is saved', () => {
  let read = parseTwins(JSON.parse(JSON.stringify(report(431))));
  for (let i = 0; i < 3; i++) read = parseTwins(JSON.parse(JSON.stringify(read)));
  expect(read?.differences).toHaveLength(DIFFERENCES_KEPT);
  expect(read && differencesIn(read)).toBe(431);
  expect(read && twinState(read, test)).toBe('differs');
  expect(parseTwins(JSON.parse(JSON.stringify(report(200))))).toEqual(report(200));
});
it('a number of differences without one that is listed is still a difference', () => {
  expect(twinState({ ...report(0), more: 1 }, test)).toBe('differs');
});
