import type { Locale, Step, TestCase } from '@qa/core';
import type { Mutation } from './mutate';
import { LOCALES, toTestCase, type AppId } from './set';

/**
 * A made-up value typed into the real password box of each app, in each language, in three situations:
 * the login is refused as expected; the test fails (so it runs twice); and the page itself prints the
 * typed value back. The value must not appear in evidence, notes, events, the survey or exported code.
 */
export interface SecretCase { id: string; app: AppId; locale: Locale; secret: string; test: TestCase; sealed: TestCase; mutations: Mutation[] }

const WORDS: Record<AppId, Record<Locale, string[]>> = {
  dukkan: { en: ['login', 'Email', 'demo@shop.test', 'Password', 'Log in', 'Wrong email or password'], ar: ['login', 'البريد الإلكتروني', 'demo@shop.test', 'كلمة المرور', 'دخول', 'البريد أو كلمة المرور غير صحيحة'] },
  mawid: { en: ['signin', 'Mobile number', '0500000000', 'PIN', 'Sign in', 'Wrong mobile number or PIN'], ar: ['signin', 'رقم الجوال', '0500000000', 'الرمز السري', 'دخول', 'رقم الجوال أو الرمز غير صحيح'] },
};

export const SECRET_CASES: SecretCase[] = (['dukkan', 'mawid'] as const).flatMap((app) => LOCALES.flatMap((locale) => (['refused', 'failing', 'echoed'] as const).map((how, i): SecretCase => {
  const [page, user, name, box, press, message] = WORDS[app][locale] as [string, string, string, string, string, string];
  const secret = `zq${app}${locale}${i}canary81`;
  const list = [`open:${page}`, `fill:${user}=${name}`, `fill:${box}=${secret}`, `click:${press}`, how === 'failing' ? 'see:Zebra crossing' : `see:${message}`];
  const plain = toTestCase({ id: `secret-${app}-${how}`, app, title: 'A made-up password', steps: { en: list, ar: list } }, locale);
  // The step keeps no source text with the value in it: the source of a step is what the user wrote, not evidence.
  const steps = plain.steps.map((step): Step => (step.kind === 'fill' && step.target.name === box ? { ...step, source: box, secret: 'ask' } : step));
  const test = { ...plain, source: 'A made-up password', steps };
  const sealed = { ...test, steps: steps.map((step): Step => (step.kind === 'fill' && step.secret === 'ask' ? { ...step, value: '' } : step)) };
  return { id: `${app}-${locale}-${how}`, app, locale, secret, test, sealed, mutations: how === 'echoed' ? [{ do: 'echoSecret' }] : [] };
})));
