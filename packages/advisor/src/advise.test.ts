import type { Result, TestCase } from '@qa/core';
import { stepsMark } from '@qa/proof';
import { emptyWorkspace, type HealRecord, type Issue, type ManualCase, type ManualSession, type SavedTest, type Workspace } from '@qa/workspace';
import type { CheckResult } from '@qa/checks';
import { describe, expect, it } from 'vitest';
import { adviseRelease, FRESH_DAYS, type ReasonCode, type ReleaseAdvice } from './advise';

const DAY = 86_400_000;
const NOW = 1_800_000_000_000;
const APP = 'shop';

const test = (id: string): TestCase => ({ id, title: `Test ${id}`, locale: 'en', appId: APP, startPath: '', source: 'x', steps: [{ id: 's1', kind: 'expectVisible', source: 'x', text: 'Hello' }] });
const saved = (id: string, result: Result | null = 'passed', at = NOW - DAY, more: Partial<SavedTest> = {}): SavedTest => {
  const run = result && { at, result, cause: null, reason: 'all-checks-held' as const, attempts: 1, steps: stepsMark(test(id)) };
  return { id, title: `Test ${id}`, test: test(id), locale: 'en', appId: APP, type: 'automation', createdAt: 1, history: run ? [run] : [], ...(run ? { lastRun: run } : {}), ...more } as SavedTest;
};
const work = (...parts: Array<Partial<Workspace>>): Workspace => Object.assign(emptyWorkspace(), { tests: [saved('a')], versions: { [APP]: [{ name: '2.4', at: NOW - 3 * DAY }] } }, ...parts);
const advise = (ws: Workspace, now = NOW): ReleaseAdvice => adviseRelease(ws, APP, now);
const codes = (advice: ReleaseAdvice, weight?: string): ReasonCode[] => [...advice.untested, ...advice.found].filter((one) => !weight || one.weight === weight).map((one) => one.code);
const issue = (severity?: Issue['severity'], status: Issue['status'] = 'open'): Issue => ({ id: 'i1', fingerprint: 'f', kind: 'failed-check', appId: APP, locale: 'en', what: { code: 'x', params: {} }, steps: [], testIds: ['a'], count: 1, firstSeen: 1, lastSeen: 2, status, ...(severity ? { severity } : {}) }) as unknown as Issue;
const heal = (more: Partial<HealRecord>): HealRecord => ({ id: 'h1', at: 1, testId: 'a', title: 'a', appId: APP, stepId: 's1', kind: 'click', from: 'Buy', to: 'Order', decision: 'accepted', ...more });
const clicking = (): SavedTest => {
  const one: TestCase = { ...test('a'), steps: [{ id: 's1', kind: 'click', source: '', target: { name: 'Order' } }] };
  const base = saved('a');
  return { ...base, test: one, lastRun: { ...base.lastRun, steps: stepsMark(one) } } as SavedTest;
};
const check = (result: Result, at = NOW - DAY): CheckResult => ({ id: 'c1', kind: 'ui', appId: APP, locale: 'en', address: 'cart', at, tookMs: 1, where: 'lab', width: 375, result, why: { code: 'x', params: {} }, looked: [], problems: [], limits: [] });
const byHand = (result?: Result, updatedAt = 1): Partial<Workspace> => ({
  cases: [{ id: 'm1', kind: 'case', title: 'By hand', appId: APP, locale: 'en', before: '', priority: 'high', steps: [{ id: 'x1', action: 'look', expected: 'fine' }], requirementIds: [], createdAt: 1, updatedAt } as unknown as ManualCase],
  sessions: result ? [{ id: 'n1', source: 'manual', caseId: 'm1', appId: APP, locale: 'en', kind: 'case', title: 'By hand', before: '', steps: [{ id: 'x1', action: 'look', expected: 'fine', result }], requirementIds: [], status: 'finished', at: 0, startedAt: NOW - DAY, updatedAt: NOW - DAY } as unknown as ManualSession] : [],
});

describe('go', () => {
  it('is said only when everything passed, lately, on the version that is installed', () => {
    const advice = advise(work());
    expect(advice).toMatchObject({ answer: 'go', version: { name: '2.4' }, passed: [{ kind: 'test', id: 'a' }], oldest: NOW - DAY });
    // Even then it says first what nobody looked at.
    expect(codes(advice)).toEqual(['no-page-checks', 'no-failures', 'phones']);
  });
  it('knows nothing of another app', () => {
    expect(adviseRelease(work(), 'another', NOW)).toMatchObject({ answer: 'needs-review', passed: [], untested: [{ code: 'nothing-saved', evidence: [] }], found: [] });
  });
});

describe('a test that got weaker', () => {
  const drop = { id: 'd1', at: 1, appId: APP, testId: 'a', title: 'Test a', kind: 'drop' as const, was: { skipped: false, checks: [] }, now: null, drops: ['removed' as const], suite: { tests: 0, skipped: 0, checks: 0, exact: 0, absent: 0, onlyAbsent: 0 } };
  it('is no go until a person accepts it', () => {
    const advice = advise(work({ ledger: { base: {}, log: [drop] } }));
    expect(advice).toMatchObject({ answer: 'needs-review', found: [{ code: 'got-weaker', evidence: [{ kind: 'drop', id: 'd1' }] }] });
    expect(advise(work({ ledger: { base: {}, log: [{ ...drop, acceptedAt: 2 }] } })).answer).toBe('go');
    expect(advise(work({ ledger: { base: {}, log: [{ ...drop, appId: 'other' }] } })).answer).toBe('go');
  });
});

describe('an empty workspace', () => {
  it('is never a go, and says that there is nothing', () => {
    expect(advise(emptyWorkspace())).toEqual({ answer: 'needs-review', untested: [{ code: 'nothing-saved', weight: 'review', evidence: [] }], found: [], passed: [], version: null, oldest: null });
  });
});

/** One thing wrong at a time, on work that would otherwise be a go. */
const NOT_GO: Array<[string, Workspace, ReasonCode, ReleaseAdvice['answer']]> = [
  ['a test that never ran', work({ tests: [saved('a'), saved('b', null)] }), 'never-run', 'needs-review'],
  ['a suggestion nobody tested', work({ tests: [saved('a'), saved('b', null, 0, { type: 'first-manual' })] }), 'first-manual', 'needs-review'],
  ['a by-hand test without a case', work({ tests: [saved('a'), saved('b', null, 0, { type: 'manual' })] }), 'first-manual', 'needs-review'],
  ['a result that is too old', work({ tests: [saved('a', 'passed', NOW - FRESH_DAYS * DAY - 1)], versions: { [APP]: [{ name: '1', at: 1 }] } }), 'too-old', 'needs-review'],
  ['a result from the future', work({ tests: [saved('a', 'passed', NOW + 2 * DAY)] }), 'too-old', 'needs-review'],
  ['a result from another version', work({ versions: { [APP]: [{ name: '1', at: NOW - 3 * DAY }, { name: '2', at: NOW - 1000 }] } }), 'other-version', 'needs-review'],
  ['a result from before anybody named a version', work({ versions: { [APP]: [{ name: '2', at: NOW - 1000 }] } }), 'other-version', 'needs-review'],
  ['a version nobody named', work({ versions: {} }), 'version-unknown', 'needs-review'],
  ['steps that changed after the run', work({ tests: [{ ...saved('a'), test: { ...test('a'), steps: [{ id: 's1', kind: 'expectVisible', source: 'x', text: 'Other' }] } }] }), 'steps-changed', 'needs-review'],
  ['a run without a mark of its steps', work({ tests: [{ ...saved('a'), lastRun: { at: NOW - DAY, result: 'passed', cause: null, reason: 'all-checks-held', attempts: 1 } }] }), 'steps-changed', 'needs-review'],
  ['an inconclusive run', work({ tests: [saved('a'), saved('b', 'inconclusive')] }), 'no-verdict', 'needs-review'],
  ['a blocked run', work({ tests: [saved('a'), saved('b', 'blocked')] }), 'no-verdict', 'needs-review'],
  ['a failed run', work({ tests: [saved('a'), saved('b', 'failed')] }), 'test-failed', 'no-go'],
  ['a failed run that is old', work({ tests: [saved('a'), saved('b', 'failed', 5)] }), 'test-failed', 'no-go'],
  ['an open critical issue', work({ issues: [issue('high')] }), 'issue-open', 'no-go'],
  ['an open issue nobody rated', work({ issues: [issue()] }), 'issue-open', 'no-go'],
  ['an open issue called small', work({ issues: [issue('low')] }), 'issue-minor', 'needs-review'],
  ['a repair that waits', work({ tests: [clicking()], heals: [heal({ decision: 'waiting' })] }), 'repair-waiting', 'needs-review'],
  ['a repair in use that nobody reviewed', work({ tests: [clicking()], heals: [heal({})] }), 'repair-not-reviewed', 'needs-review'],
  ['a repair in use that was called wrong', work({ tests: [clicking()], heals: [heal({ review: 'wrong' })] }), 'repair-wrong', 'needs-review'],
  ['a page check that failed', work({ checks: [check('failed')] }), 'page-check-failed', 'needs-review'],
  ['a page check without a verdict', work({ checks: [check('inconclusive')] }), 'page-check-open', 'needs-review'],
  ['a page check that is too old', work({ checks: [check('passed', 5)] }), 'other-version', 'needs-review'],
  ['a manual case nobody did', work(byHand()), 'case-open', 'needs-review'],
  ['a manual case that was rewritten after it was done', work(byHand('passed', NOW)), 'case-open', 'needs-review'],
  ['a manual case that failed', work(byHand('failed')), 'case-bad', 'no-go'],
  ['only a manual pass', work(byHand('passed'), { tests: [] }), 'only-by-hand', 'needs-review'],
  ['a requirement nothing covers', work({ features: [{ id: 'f1', appId: APP, name: 'Cart', requirements: [{ id: 'r1', ref: '', text: 'It adds up' }] } as unknown as Workspace['features'][number]] }), 'requirement-bare', 'needs-review'],
];

describe('one thing is enough against a go', () => {
  it.each(NOT_GO)('%s', (_name, ws, code, answer) => {
    const advice = advise(ws);
    expect(codes(advice, answer === 'no-go' ? 'no-go' : 'review')).toEqual([code]);
    expect(advice.answer).toBe(answer);
    // Every reason that is about something names it. Only a missing version has nothing to point at.
    const reason = [...advice.untested, ...advice.found].find((one) => one.code === code);
    if (code !== 'version-unknown' && code !== 'only-by-hand') expect(reason?.evidence.every((one) => one.id !== '')).toBe(true);
    if (code !== 'version-unknown' && code !== 'only-by-hand') expect(reason?.evidence.length).toBeGreaterThan(0);
  });
});

describe('what does not stand against it', () => {
  it('a closed issue, a repair called right, a rejected one, a page check and a case that passed', () => {
    const ws = work({ tests: [clicking()], issues: [issue('high', 'closed')], heals: [heal({ review: 'right' }), heal({ id: 'h2', decision: 'rejected' })], checks: [check('passed')] }, byHand('passed'));
    expect(advise(ws)).toMatchObject({ answer: 'go', found: [] });
  });
  it('a repair of a test that is gone', () => {
    expect(advise(work({ heals: [heal({ testId: 'gone', decision: 'waiting' })] })).answer).toBe('go');
  });
});

it('a no-go stays a no-go beside other reasons, and both lists are given', () => {
  const advice = advise(work({ tests: [saved('a', 'failed'), saved('b', null)], issues: [issue('high')] }));
  expect(advice.answer).toBe('no-go');
  expect(codes(advice, 'review')).toEqual(['never-run']);
  expect(codes(advice, 'no-go')).toEqual(['test-failed', 'issue-open']);
});

describe('situations the tests must reach', () => {
  const one = { id: 'g1', appId: APP, locale: 'en' as const, text: 'The cart page', at: 1, condition: { kind: 'text' as const, text: 'Cart' } };
  const ran = (looked?: { asked: string[]; met: Array<{ id: string; step: number }> }): SavedTest => {
    const base = saved('a');
    return { ...base, lastRun: { ...base.lastRun, ...(looked ? { looked } : {}) } } as SavedTest;
  };
  it('hold back a go until a run reached every one of them', () => {
    expect(advise(work({ situations: [one], tests: [ran({ asked: ['g1'], met: [{ id: 'g1', step: 1 }] })] })).answer).toBe('go');
    expect(advise(work({ situations: [one], tests: [ran({ asked: ['g1'], met: [] })] }))).toMatchObject({ answer: 'needs-review' });
    expect(codes(advise(work({ situations: [one], tests: [ran({ asked: ['g1'], met: [] })] })), 'review')).toEqual(['situation-never']);
    expect(codes(advise(work({ situations: [one], tests: [ran()] })), 'review')).toEqual(['situation-open']);
    expect(codes(advise(work({ situations: [{ ...one, condition: null, why: 'not-understood' }] })), 'review')).toEqual(['situation-open']);
    expect(advise(work({ situations: [{ ...one, appId: 'other' }] })).answer).toBe('go');
  });
});

it('a difference between the languages asks for a look, until the steps change; "the same" and "not compared" say nothing against a go', () => {
  const base = saved('a');
  const twins = (more: object): SavedTest => ({ ...base, twins: { at: 1, steps: stepsMark(base.test), engine: 'in-page', from: 'en', to: 'ar', first: { result: 'passed', reason: 'all-checks-held' }, twin: { result: 'passed', reason: 'all-checks-held' }, differences: [], unsure: 0, open: [], screens: 1, texts: 1, ...more } } as SavedTest);
  const differs = { differences: [{ kind: 'missing', in: 'ar', text: 'Pay', url: '/' }] };
  expect(advise(work({ tests: [twins({})] })).answer).toBe('go');
  expect(advise(work({ tests: [twins({ why: 'no-address', twin: undefined })] })).answer).toBe('go');
  expect(advise(work({ tests: [twins(differs)] })).answer).toBe('needs-review');
  expect(codes(advise(work({ tests: [twins(differs)] })), 'review')).toEqual(['twin-differs']);
  expect(advise(work({ tests: [twins({ ...differs, steps: 'other' })] })).answer).toBe('go');
});

describe('the links check of a page without links', () => {
  const none: CheckResult = { ...check('inconclusive'), id: 'c2', kind: 'links', why: { code: 'why-nothing', params: {} } };
  const codes = (checks: CheckResult[]): string[] => {
    const said = adviseRelease(work({ checks }), APP, NOW);
    return [...said.untested, ...said.found].map((one) => one.code);
  };
  it('speaks neither for a release nor against it', () => {
    expect(codes([check('passed'), none])).toEqual(codes([check('passed')]));
    // It is no page check either: with nothing else, none was made.
    expect(codes([none])).toEqual(codes([]));
    expect(codes([check('passed'), { ...none, limits: [{ code: 'limit-links-skipped', params: { n: '2' } }] }])).toContain('page-check-open');
  });
});
