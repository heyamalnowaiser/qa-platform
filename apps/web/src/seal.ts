import type { TestCase } from '@qa/core';

/**
 * A value typed for a secret field of a real website is never kept with the test, however the test
 * was made: picked in the builder, written as a sentence, or edited as code. It is moved out of the
 * test before the test is run, shown or saved; the test then asks for it at every run.
 */

/** The made-up value offered for a secret field. It is not a secret and it is no one's password. */
export const DUMMY_SECRET = 'not-a-real-password';
const DOTS = '......';

const QUOTES: Array<[string, string]> = [['"', '"'], ["'", "'"], ['“', '”'], ['«', '»']];
/** Shorter than this, a value is only hidden between quotes: dotting out every "ab" would wreck ordinary words. */
const SHORT = 4;

const dotted = (text: string, value: string): string => {
  if (value === '') return text;
  if (value.length >= SHORT) return text.split(value).join(DOTS);
  return QUOTES.reduce((out, [open, close]) => out.split(`${open}${value}${close}`).join(`${open}${DOTS}${close}`), text);
};

/** A text with every value that must stay out of sight dotted out. */
export function veilText(text: string, values: Iterable<string>): string {
  return [...values].reduce(dotted, text);
}

export function sealSecrets(test: TestCase, isSecretField: (name: string) => boolean): { test: TestCase; values: Map<string, string> } {
  const values = new Map<string, string>();
  let changed = false;
  const steps = test.steps.map((step) => {
    if (step.kind !== 'fill' || step.secret !== undefined || step.value === '' || !isSecretField(step.target.name)) return step;
    changed = true;
    if (step.value === DUMMY_SECRET) return { ...step, secret: 'dummy' as const };
    values.set(step.id, step.value);
    return { ...step, value: '', secret: 'ask' as const };
  });
  if (!changed) return { test, values };
  // The sentence the test came from, its title and each step's own words may all spell the value out.
  const clean = (text: string): string => [...values.values()].reduce(dotted, text);
  return { test: { ...test, title: clean(test.title), source: clean(test.source), steps: steps.map((step) => ({ ...step, source: clean(step.source) })) }, values };
}
