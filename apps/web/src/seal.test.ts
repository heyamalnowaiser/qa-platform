import { describe, expect, it } from 'vitest';
import type { TestCase } from '@qa/core';
import { DUMMY_SECRET, sealSecrets, veilText } from './seal';

const test: TestCase = {
  id: 't1',
  title: 'Type "Hunter-22" in "Password", click "Login"',
  locale: 'en',
  appId: 'site',
  startPath: 'login',
  source: 'Type "tom" in "Username", type "Hunter-22" in "Password", click "Login"',
  steps: [
    { id: 's1', kind: 'fill', source: 'type "tom" in "Username"', target: { name: 'Username' }, value: 'tom' },
    { id: 's2', kind: 'fill', source: 'type "Hunter-22" in "Password"', target: { name: 'Password' }, value: 'Hunter-22' },
    { id: 's3', kind: 'click', source: 'click "Login"', target: { name: 'Login' } },
  ],
};
const secretField = (name: string): boolean => name === 'Password';

describe('sealing a secret value before a test is kept', () => {
  it('takes a value typed for a secret field out of the test, however the test was made', () => {
    const sealed = sealSecrets(test, secretField);
    expect(sealed.values).toEqual(new Map([['s2', 'Hunter-22']]));
    expect(sealed.test.steps[1]).toMatchObject({ kind: 'fill', value: '', secret: 'ask' });
    // The sentence and the title were written with the value in them: it is dotted out there too.
    expect(JSON.stringify(sealed.test)).not.toContain('Hunter-22');
    expect(sealed.test.source).toContain('type "......" in "Password"');
    // Nothing else moves.
    expect(sealed.test.steps[0]).toEqual(test.steps[0]);
    expect(sealed.test.source).toContain('"tom"');
  });

  it('keeps the made-up value, and says it is made up', () => {
    const made = { ...test, steps: test.steps.map((step) => (step.id === 's2' && step.kind === 'fill' ? { ...step, value: DUMMY_SECRET } : step)) };
    const sealed = sealSecrets(made, secretField);
    expect(sealed.values.size).toBe(0);
    expect(sealed.test.steps[1]).toMatchObject({ value: DUMMY_SECRET, secret: 'dummy' });
  });

  it('leaves a test alone when nothing in it is secret, or it is sealed already', () => {
    expect(sealSecrets(test, () => false).test).toBe(test);
    const once = sealSecrets(test, secretField).test;
    const twice = sealSecrets(once, secretField);
    expect(twice.test).toBe(once);
    expect(twice.values.size).toBe(0);
  });

  it('an empty value is not a secret: leaving a password empty is a test of its own', () => {
    const empty = { ...test, steps: test.steps.map((step) => (step.id === 's2' && step.kind === 'fill' ? { ...step, value: '' } : step)) };
    expect(sealSecrets(empty, secretField).test).toBe(empty);
  });
});

describe('never printing a value that is being kept out of sight', () => {
  it('dots it out wherever it stands in a text', () => {
    expect(veilText('You typed "Hunter-22" and then Hunter-22 again', ['Hunter-22'])).toBe('You typed "......" and then ...... again');
  });

  it('a very short value is only dotted out between quotes, so ordinary words stay readable', () => {
    expect(veilText('type "ab" in "Password" on a tab', ['ab'])).toBe('type "......" in "Password" on a tab');
  });

  it('leaves a text alone when there is nothing to hide', () => {
    expect(veilText('nothing here', [])).toBe('nothing here');
    expect(veilText('nothing here', [''])).toBe('nothing here');
  });
});

