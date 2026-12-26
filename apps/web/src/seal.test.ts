import { describe, expect, it } from 'vitest';
import type { TestCase } from '@qa/core';
import { generatePlaywright, parsePlaywright } from '@qa/codegen';
import { shopProfile } from './profiles/shop';
import { DUMMY_SECRET, exportable, privateValues, reportLines, restoreSteps, sealSecrets, veilText } from '@qa/authoring';
import { stepsFromCode } from '@qa/authoring';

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

describe('what leaves the Lab: exported code and issue reports', () => {
  const demo: TestCase = { ...test, appId: 'dukkan', startPath: 'demo/shop/', steps: [...test.steps, { id: 's4', kind: 'expectVisible', source: 'check that "Hello Hunter-22" is visible', text: 'Hello Hunter-22' }] };
  const values = privateValues(demo, shopProfile, secretField);

  it('counts every value typed for a secret field as private, except the account the demo publishes itself', () => {
    expect(values).toEqual(['Hunter-22']);
    const published: TestCase = { ...test, steps: [{ id: 's1', kind: 'fill', source: '', target: { name: 'Password' }, value: 'demo1234' }] };
    expect(privateValues(published, shopProfile, secretField)).toEqual([]);
    expect(exportable(published, [])).toBe(published);
    // Only the whole published value counts: a part of it is someone's own value.
    expect(privateValues({ ...published, steps: [{ id: 's1', kind: 'fill', source: '', target: { name: 'Password' }, value: '1234' }] }, shopProfile, secretField)).toEqual(['1234']);
  });

  it('writes the code without the value: the script reads it from the environment', () => {
    const { code } = generatePlaywright(exportable(demo, values));
    expect(code).not.toContain('Hunter-22');
    expect(code).toContain('process.env.QA_SECRET_S2');
    // The test itself is not changed: it still runs with the value.
    expect(demo.steps[1]).toMatchObject({ value: 'Hunter-22' });
  });

  it('an edit of that code keeps the value of the untouched step', () => {
    const shown = exportable(demo, values);
    const { code } = generatePlaywright(shown);
    const parsed = parsePlaywright(code.replace("fill('tom')", "fill('sam')"), shown, code);
    const { steps, problems } = stepsFromCode(restoreSteps(parsed, demo), demo, shopProfile);
    expect(problems).toEqual([]);
    expect(steps[0]).toMatchObject({ kind: 'fill', value: 'sam' });
    expect(steps[1]).toMatchObject({ kind: 'fill', value: 'Hunter-22' });
    expect(steps[1]).not.toHaveProperty('secret');
    expect(steps[3]).toMatchObject({ text: 'Hello Hunter-22' });
  });

  it('an issue report tells the steps without the value, in both languages', () => {
    for (const locale of ['en', 'ar'] as const) {
      const lines = reportLines({ ...demo, locale }, shopProfile, values);
      expect(lines).toHaveLength(4);
      expect(lines.join('\n')).not.toContain('Hunter-22');
      expect(lines[1]).toContain('Password');
    }
  });
});
