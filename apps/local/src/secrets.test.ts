import { describe, expect, it } from 'vitest';
import type { TestCase } from '@qa/core';
import { hideEverywhere, runSecrets, scrubStored, secretsFor, withSecrets } from './secrets';

const test: TestCase = {
  id: 't1',
  title: 'login',
  locale: 'en',
  appId: 'site',
  startPath: 'login',
  source: '...',
  steps: [
    { id: 's1', kind: 'fill', source: '', target: { name: 'Username' }, value: 'made-up-user' },
    { id: 's2', kind: 'fill', source: '', target: { name: 'Password' }, value: '', secret: 'ask' },
    { id: 's3', kind: 'fill', source: '', target: { name: 'PIN' }, value: 'not-a-real-password', secret: 'dummy' },
    { id: 's4', kind: 'click', source: '', target: { name: 'Login' } },
  ],
};

describe('values that are never kept', () => {
  it('takes them by step id for one run, and only for steps that ask for one', () => {
    const got = runSecrets({ s2: 'Wrong-pass-1', s1: 'ignored', s9: 'ignored', s4: 5 }, test.steps);
    expect(got).toEqual({ ok: true, values: new Map([['s2', 'Wrong-pass-1']]) });
  });

  it('refuses a run when a value that is asked for is missing or not a text', () => {
    expect(runSecrets({}, test.steps)).toEqual({ ok: false });
    expect(runSecrets(undefined, test.steps)).toEqual({ ok: false });
    expect(runSecrets({ s2: 42 }, test.steps)).toEqual({ ok: false });
    expect(runSecrets({ s2: 'x'.repeat(2001) }, test.steps)).toEqual({ ok: false });
  });

  it('puts them into a copy for the browser and leaves the test itself without them', () => {
    const live = withSecrets(test, new Map([['s2', 'Wrong-pass-1']]));
    expect(live.steps[1]).toMatchObject({ value: 'Wrong-pass-1' });
    expect(test.steps[1]).toMatchObject({ value: '' });
    expect(JSON.stringify(test)).not.toContain('Wrong-pass-1');
  });

  it('empties such a value wherever it sits in anything about to be written to disk', () => {
    const saved = { tests: [{ test: { ...test, steps: test.steps.map((step) => (step.id === 's2' ? { ...step, value: 'Wrong-pass-1' } : step)) } }], runs: { last: { steps: [{ kind: 'fill', secret: 'ask', value: 'Wrong-pass-1' }] } } };
    const clean = scrubStored(saved);
    expect(JSON.stringify(clean)).not.toContain('Wrong-pass-1');
    // A made-up value is not a secret, and an ordinary value is not touched.
    expect(JSON.stringify(clean)).toContain('not-a-real-password');
    expect(JSON.stringify(clean)).toContain('made-up-user');
  });
});

describe('a last sweep over what a run reports', () => {
  it('hides a run-only value in any text of the result, however deep, and leaves pictures alone', () => {
    const picture = 'data:image/jpeg;base64,AAAAWrong-pass-1AAAA';
    const run = { verdict: { reason: 'x' }, attempts: [{ steps: [{ note: { code: 'error', params: { message: 'fill("Wrong-pass-1") timed out' } }, evidence: { visibleText: 'You typed Wrong-pass-1', screenshot: picture } }] }] };
    const clean = hideEverywhere(run, ['Wrong-pass-1']);
    expect(JSON.stringify({ ...clean, attempts: [] })).not.toContain('Wrong-pass-1');
    expect(clean.attempts[0]?.steps[0]?.note.params.message).toBe('fill("[hidden]") timed out');
    expect(clean.attempts[0]?.steps[0]?.evidence.visibleText).toBe('You typed [hidden]');
    // A picture is bytes, not text: rewriting it would break it. Secret boxes are covered when the picture is taken.
    expect(clean.attempts[0]?.steps[0]?.evidence.screenshot).toBe(picture);
  });

  it('returns the very same object when there is nothing to hide', () => {
    const run = { a: ['text'] };
    expect(hideEverywhere(run, [])).toBe(run);
    expect(hideEverywhere(run, [''])).toBe(run);
  });

  it('hides the forms a page gives the value, and never a word the verdict is made of', () => {
    const value = 'passed';
    const run = {
      verdict: { result: 'passed', cause: null, reason: 'all-passed' },
      attempts: [{ outcome: 'passed', steps: [{ stepId: 'passed', status: 'ok', locator: { strategy: 'text', text: 'You typed PASSED' }, note: { code: 'passed', params: { text: 'you wrote p&#97;ssed' } }, evidence: { driver: 'passed', url: '/#q=%70assed', visibleText: 'passed' } }] }],
    };
    const clean = hideEverywhere(run, [value]);
    expect(clean.verdict).toEqual(run.verdict);
    const step = clean.attempts[0]?.steps[0];
    expect(step).toMatchObject({ stepId: 'passed', status: 'ok', note: { code: 'passed', params: { text: 'you wrote [hidden]' } }, evidence: { url: '/#q=[hidden]', visibleText: '[hidden]' } });
    expect(step?.locator).toMatchObject({ strategy: 'text', text: 'You typed [hidden]' });
  });
});

describe('values from the environment, for tests that run together', () => {
  const right: TestCase = { ...test, id: 't-right' };
  const wrong: TestCase = { ...test, id: 't-wrong' };
  // The way `secretsFromEnv` hands them over: small letters, without the start they all have.
  it('one value named after the step only is for a test that runs alone', () => {
    expect(secretsFor(right, [], { s2: 'pw' })).toEqual({ values: { s2: 'pw' }, unsure: [] });
    expect(secretsFor(right, [right], { s2: 'pw' })).toEqual({ values: { s2: 'pw' }, unsure: [] });
    const other: TestCase = { ...test, id: 't-other', steps: test.steps.slice(0, 1) };
    expect(secretsFor(right, [right, other], { s2: 'pw' }).values).toEqual({ s2: 'pw' });
  });

  it('is not handed to two tests: each one is named, or it is asked for', () => {
    expect(secretsFor(wrong, [right, wrong], { s2: 'pw' })).toEqual({ values: {}, unsure: ['QA_SECRET_T_WRONG_S2'] });
    const named = { s2: 'pw', t_wrong_s2: 'nope' };
    expect(secretsFor(wrong, [right, wrong], named)).toEqual({ values: { s2: 'nope' }, unsure: [] });
    // Only one test is left without a name of its own, so the general one can only be meant for that.
    expect(secretsFor(right, [right, wrong], named)).toEqual({ values: { s2: 'pw' }, unsure: [] });
    expect(secretsFor(right, [right, wrong], {})).toEqual({ values: {}, unsure: [] });
  });
});
