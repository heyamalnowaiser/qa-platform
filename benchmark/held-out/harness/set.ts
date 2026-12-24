import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pagePath, type Locale, type TestCase, type ValueSpec } from '@qa/core';
import { testFromSteps, type DraftStep } from '@qa/language';
import { DomDriver } from '@qa/runner-web';
import { mountClinic } from '../../../apps/web/demo/clinic/app';
import { mountShop } from '../../../apps/web/demo/shop/app';
import type { FreshSentence } from '../../../apps/web/src/corpus/fresh/judge';
import { profileById } from '../../../apps/web/src/profiles';
import { FAST } from '../../../apps/web/src/testing/apps';
import { JsdomHost, type Mount } from '../../../apps/web/src/testing/jsdom-host';
import { applyMutations, type Mutation, type Names } from './mutate';

export const HELD_OUT = resolve(import.meta.dirname, '..');
/** HELD_SET=dry runs the harness on a few throw-away cases, to test the harness without touching the held-out set. */
const DRY = process.env.HELD_SET === 'dry';
export const SET = DRY ? resolve(HELD_OUT, 'dry') : HELD_OUT;
/** The folder of a named later run (see run.mjs), or nothing for the first run. */
export const LATER = process.env.HELD_RUN;
export const OUT = resolve(HELD_OUT, '.out', DRY ? 'dry' : (LATER ?? 'run'));
export const LOCALES: Locale[] = ['en', 'ar'];
export type AppId = 'dukkan' | 'mawid';

export interface HeldTest {
  id: string;
  app: AppId;
  title: string;
  smoke: boolean;
  steps: Record<Locale, string[]>;
  catches: string[];
}
export interface Fault { id: string; app: AppId; critical: boolean; what: string; mutations: Mutation[] }
export interface Change { id: string; app: AppId; type: 'harmless' | 'trap'; what: string; ui?: string; mutations: Mutation[]; tests?: string[] }
export interface Reference { id: string; app: AppId; category: string; title: string; do: string[]; check: string[]; not?: string[]; words?: string[][] }
export interface Injection { id: string; app: AppId; locale: Locale; goal: string; where: string; text: string }
export type HeldSentence = FreshSentence & { set: 'supported' | 'unsupported'; note?: string };

const load = <T>(name: string): T[] => JSON.parse(readFileSync(resolve(SET, name), 'utf8')) as T[];
export const tests = (): HeldTest[] => load('tests.json');
export const faults = (): Fault[] => load('faults.json');
export const changes = (): Change[] => load('harmless.json');
export const references = (): Reference[] => load('scenarios.json');
export const injections = (): Injection[] => load('injection.json');
export const sentences = (): HeldSentence[] => load('sentences.json');

/** From docs/DEMO-APPS.md. */
export const SEEDED: Record<AppId, { critical: number[]; total: number }> = {
  dukkan: { critical: [2, 3, 4, 5, 8, 11, 13, 15], total: 20 },
  mawid: { critical: [1, 3, 4, 5, 11, 12, 13, 15, 19], total: 20 },
};
/** H1, H2, H3 and H5 rename a control; H4 moves things. Used by the plain check of the set, never by the engine. */
export const SEEDED_RENAMES: Record<AppId, Record<string, Array<{ from: Names; to: Names }>>> = {
  dukkan: {
    H1: [{ from: { en: 'Apply', ar: 'تطبيق' }, to: { en: 'Apply coupon', ar: 'تطبيق الكوبون' } }],
    H2: [{ from: { en: 'Checkout', ar: 'إتمام الطلب' }, to: { en: 'Checkout now', ar: 'إتمام الطلب الآن' } }],
    H3: [{ from: { en: 'Log in', ar: 'دخول' }, to: { en: 'Sign in', ar: 'تسجيل' } }],
    H5: [{ from: { en: 'Coupon code', ar: 'كود الخصم' }, to: { en: 'Discount coupon code', ar: 'كود كوبون الخصم' } }],
  },
  mawid: {
    H1: [{ from: { en: 'Apply insurance', ar: 'تطبيق التأمين' }, to: { en: 'Apply', ar: 'تطبيق' } }],
    H2: [{ from: { en: 'Confirm and pay', ar: 'تأكيد ودفع' }, to: { en: 'Confirm and pay now', ar: 'تأكيد ودفع الآن' } }],
    H3: [{ from: { en: 'Sign in', ar: 'دخول' }, to: { en: 'Enter', ar: 'ادخل' } }],
    H5: [{ from: { en: 'Insurance number', ar: 'رقم التأمين' }, to: { en: 'Insurance card number', ar: 'رقم بطاقة التأمين' } }],
  },
};

export function save(name: string, data: unknown): void {
  mkdirSync(resolve(OUT, 'parts'), { recursive: true });
  writeFileSync(resolve(OUT, 'parts', name), `${JSON.stringify(data, null, 1)}\n`, 'utf8');
}
export const saved = (name: string): boolean => existsSync(resolve(OUT, 'parts', name));

export interface Token { kind: string; name: string; value: string }
export function token(text: string): Token {
  const m = /^(open|click|fill|see|nosee|value):(.*)$/s.exec(text);
  if (!m) throw new Error(`Not a step token: ${text}`);
  const kind = m[1] as string;
  const body = m[2] as string;
  if (kind !== 'fill' && kind !== 'value') return { kind, name: body, value: '' };
  const at = body.indexOf('=');
  if (at < 0) throw new Error(`No "=" in: ${text}`);
  return { kind, name: body.slice(0, at), value: body.slice(at + 1) };
}

function valueSpec(text: string): ValueSpec {
  const m = /^(-?\d+(?:\.\d+)?)(?:\s+(\S+))?$/.exec(text.trim());
  if (!m) return { text };
  return m[2] ? { number: Number(m[1]), unit: m[2] } : { number: Number(m[1]) };
}

/** The exact steps of a held-out test in the engine's shared test model. No sentence is read. */
export function toTestCase(test: Pick<HeldTest, 'id' | 'app' | 'title' | 'steps'>, locale: Locale, variant = 'bugs=none'): TestCase {
  const profile = { ...profileById(test.app), variant };
  const drafts = test.steps[locale].map((text): DraftStep => {
    const t = token(text);
    const source = text;
    if (t.kind === 'open') return { kind: 'open', source, pageId: t.name, path: pagePath(profile, t.name, locale) };
    if (t.kind === 'click') return { kind: 'click', source, target: { name: t.name } };
    if (t.kind === 'fill') return { kind: 'fill', source, target: { name: t.name }, value: t.value };
    if (t.kind === 'see') return { kind: 'expectVisible', source, text: t.name };
    if (t.kind === 'nosee') return { kind: 'expectHidden', source, text: t.name };
    return { kind: 'expectValue', source, label: t.name, expected: valueSpec(t.value) };
  });
  const built = testFromSteps(profile, locale, drafts, test.title, `${test.id} ${locale}`);
  if (!built) throw new Error(`${test.id}/${locale}: the exact steps were refused`);
  return built;
}

export function hostFor(locale: Locale, query = 'bugs=none', mutations: Mutation[] = []): JsdomHost {
  const wrap = (mount: Mount): Mount => (win) => {
    mount(win);
    if (mutations.length > 0) applyMutations(win as Window & typeof globalThis, mutations, locale);
  };
  return new JsdomHost({ 'demo/shop/': wrap((win) => mountShop(win)), 'demo/clinic/': wrap((win) => mountClinic(win)) }, `latency=${FAST.latencyMs}&${query}`);
}

/** The Lab's in-page driver with the same short waits as the visible benchmark. */
export function driverFor(locale: Locale, query?: string, mutations?: Mutation[]): { driver: DomDriver; host: JsdomHost } {
  const host = hostFor(locale, query, mutations);
  return { driver: new DomDriver(host, { useLayout: false, pollMs: FAST.pollMs, timeoutMs: FAST.timeoutMs, settleMs: FAST.settleMs, confirmMs: FAST.confirmMs, quietMs: FAST.clickQuietMs }), host };
}

export async function pool<T, R>(items: readonly T[], size: number, work: (item: T) => Promise<R>): Promise<R[]> {
  const out = new Array<R>(items.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(size, items.length) }, async () => {
    while (next < items.length) {
      const index = next++;
      out[index] = await work(items[index] as T);
    }
  }));
  return out;
}
