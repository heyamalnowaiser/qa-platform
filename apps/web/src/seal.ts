import type { ParsedCode } from '@qa/codegen';
import { hideSecrets, type AppProfile, type Step, type TestCase } from '@qa/core';
import { sayStep } from './sync';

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

/* ---------- What leaves the Lab: exported code and issue reports ---------- */

/** The values the profile itself writes down: the demo account is public, in the profile and on the demo's own page. */
export function published(profile: AppProfile): Set<string> {
  const quoted = profile.macros.flatMap((macro) => [...(macro.steps?.en ?? []), ...(macro.steps?.ar ?? [])]).flatMap((line) => [...line.matchAll(/"([^"]*)"/g)].map((match) => match[1] ?? ''));
  return new Set([...quoted, ...(profile.inputs ?? []).flatMap((input) => input.values)]);
}

/** The values a test types for secret fields, without the ones the demo's own profile publishes. */
export function privateValues(test: TestCase, profile: AppProfile, isSecretField: (name: string) => boolean): string[] {
  const open = published(profile);
  const typed = test.steps.flatMap((step) => (step.kind === 'fill' && step.value.trim() !== '' && step.value !== DUMMY_SECRET && (step.secret !== undefined || isSecretField(step.target.name)) ? [step.value] : []));
  return [...new Set(typed)].filter((value) => !open.has(value));
}

/** In the platform's own sentences a very short value is only hidden where it stands alone: "1" is in too many of them. */
const withoutValues = (text: string, values: readonly string[]): string => {
  const long = values.filter((value) => value.trim().length >= SHORT);
  const short = values.filter((value) => value.trim().length < SHORT);
  return short.some((value) => value.trim() === text.trim()) ? DOTS : veilText(hideSecrets(text, long), short);
};

/** The test as exported code may speak of it: a private value is read from the environment and never written down. */
export function exportable(test: TestCase, values: readonly string[]): TestCase {
  if (values.length === 0) return test;
  const clean = (text: string): string => withoutValues(text, values);
  const steps = test.steps.map((step): Step => {
    const source = clean(step.source);
    // Whichever field it goes into: the same value in an ordinary field gives it away just as well.
    if (step.kind === 'fill') return values.includes(step.value) ? { ...step, source, value: '', secret: 'ask' } : { ...step, source, value: clean(step.value) };
    if (step.kind === 'expectVisible' || step.kind === 'expectHidden') return { ...step, source, text: clean(step.text) };
    return { ...step, source };
  });
  return { ...test, title: clean(test.title), source: clean(test.source), steps };
}

/** After an edit of exported code: a line that was not touched is the test's own step again, with its value. */
export function restoreSteps(parsed: ParsedCode, test: TestCase): ParsedCode {
  const own = new Map(test.steps.map((step) => [step.id, step]));
  return { ...parsed, steps: parsed.steps.map((item) => (item.kind === 'keep' ? { ...item, from: own.get(item.from.id) ?? item.from } : item)) };
}

/** The steps of a test as an issue report keeps them. */
export function reportLines(test: TestCase, profile: AppProfile, values: readonly string[]): string[] {
  return test.steps.map((step) => withoutValues(sayStep(profile, test.locale, step, step.kind === 'fill' && values.includes(step.value)), values));
}

/** Were these report lines written without a value? Then they cannot be run again as they stand. */
export const linesHideValue = (lines: readonly string[]): boolean => lines.some((line) => /\[hidden\]|\u2022{6}|\.{6}/.test(line));
