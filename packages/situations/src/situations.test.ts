import type { AppProfile, Driver, Evidence, RunResult } from '@qa/core';
import type { Lexicon } from '@qa/language';
import { describe, expect, it } from 'vitest';
import { isOnPage, lookedIn, lookFor, parseLooked, parseSituations, readSituation, stateOfSituation, type Condition, type Situation, type LookedEvidence } from './index';

const profile: AppProfile = {
  id: 'shop', basePath: 'demo/shop/', macros: [], names: { en: 'Shop', ar: 'المتجر' },
  pages: [{ id: 'home', route: '#/', names: { en: ['home'], ar: ['الرئيسية'] } }, { id: 'cart', route: '#/cart', names: { en: ['cart', 'basket'], ar: ['السلة'] } }],
} as unknown as AppProfile;
const lexicon: Record<'en' | 'ar', Lexicon> = {
  en: { buttons: ['Checkout'], fields: [], texts: ['Your cart is empty', 'Total'], valueLabels: ['Total'] },
  ar: { buttons: ['إتمام الطلب'], fields: [], texts: ['سلتك فارغة', 'الإجمالي'], valueLabels: ['الإجمالي'] },
};
const read = (text: string, locale: 'en' | 'ar' = 'en', hidden: string[] = []): unknown => {
  const got = readSituation(text, { profile, locale, lexicon: lexicon[locale] }, hidden);
  return 'why' in got ? got.why : got.condition;
};
const cart = (name: string): Condition => ({ kind: 'page', name, path: 'demo/shop/', hash: '/cart' });

describe('reading what the user wrote', () => {
  it.each<[string, 'en' | 'ar', unknown]>([
    ['"This coupon has expired" is visible', 'en', { kind: 'text', text: 'This coupon has expired' }],
    ['Your cart is empty', 'en', { kind: 'text', text: 'Your cart is empty' }],
    ['the total is 150', 'en', { kind: 'value', label: 'Total', expected: { number: 150 } }],
    ['"Total" is 150', 'en', { kind: 'value', label: 'Total', expected: { number: 150 } }],
    ['"Checkout" is not hidden', 'en', { kind: 'text', text: 'Checkout' }],
    ['the cart page', 'en', cart('the cart page')],
    ['we reach the basket page', 'en', cart('we reach the basket page')],
    ['تظهر رسالة "الكوبون منتهي"', 'ar', { kind: 'text', text: 'الكوبون منتهي' }],
    ['الإجمالي 150', 'ar', { kind: 'value', label: 'الإجمالي', expected: { number: 150 } }],
    ['نوصل صفحة السلة', 'ar', cart('نوصل صفحة السلة')],
  ])('understands: %s', (text, locale, condition) => expect(read(text, locale)).toEqual(condition));

  it.each<[string, 'en' | 'ar', string]>([
    ['purple elephants', 'en', 'not-understood'],
    ['the expired coupon message is shown', 'en', 'not-understood'],
    ['the settings page', 'en', 'not-understood'],
    ['', 'en', 'not-understood'],
    ['press Checkout', 'en', 'action'],
    ['"Error" is not visible', 'en', 'absence'],
    ['"A" is visible and "B" is visible', 'en', 'several'],
    ['فيلة بنفسجية', 'ar', 'not-understood'],
    // Dropping the "not" would keep the opposite of what was written.
    ['the cart is not empty', 'en', 'not-understood'],
    ['السلة مو فارغة', 'ar', 'not-understood'],
    ['"Checkout" is disabled', 'en', 'not-understood'],
    ['"Checkout" appears twice', 'en', 'not-understood'],
    ['"A" or "B" is visible', 'en', 'not-understood'],
    ['"خطأ" غير ظاهر', 'ar', 'absence'],
  ])('says why it cannot look for: %s', (text, locale, why) => expect(read(text, locale)).toBe(why));

  it('never drops a number in silence', () => {
    const got = readSituation('"Total" is 150', { profile, locale: 'en', lexicon: lexicon.en });
    expect('condition' in got ? got.condition : null).not.toEqual({ kind: 'text', text: 'Total' });
  });
  it('does not look for a password', () => expect(read('"hunter22" is visible', 'en', ['hunter22'])).toBe('secret'));
});

describe('which page is open', () => {
  const page = cart('x') as Extract<Condition, { kind: 'page' }>;
  it.each<[string, boolean]>([
    ['/demo/shop/#/cart', true],
    ['/qa-platform/demo/shop/?bugs=none#/cart', true],
    ['/demo/shop/index.html#/cart?x=1', true],
    ['/demo/shop/#/', false],
    ['/demo/shop/#/cart/2', false],
    ['/other/#/cart', false],
  ])('%s: %s', (url, is) => expect(isOnPage(url, page)).toBe(is));
  it('knows pages without "#"', () => {
    const plain = { kind: 'page', name: 'x', path: 'cart' } as const;
    expect([isOnPage('/cart?a=1', plain), isOnPage('/cart/', plain), isOnPage('/cart#top', plain), isOnPage('/cart2', plain), isOnPage('/my/cart', plain)]).toEqual([true, true, true, false, false]);
  });
});

const one = (id: string, condition: Condition | null): Situation => ({ id, appId: 'shop', locale: 'en', text: id, at: 1, condition, ...(condition ? {} : { why: 'not-understood' as const }) });
const evidence = (url = '/demo/shop/#/'): Evidence => ({ takenAt: 1, url, title: '', visibleText: 'Hidden words that are in the page but not on the screen' });
const list = [one('a', { kind: 'text', text: 'Hello' }), one('b', cart('b')), one('c', null), one('d', { kind: 'value', label: 'Total', expected: { number: 1 } })];

describe('looking during a run', () => {
  it('asks the driver what is on the screen, not the text of the page, and writes it into the evidence', async () => {
    const driver = lookFor({ capture: () => Promise.resolve(evidence('/demo/shop/#/cart')), seesNow: () => Promise.resolve(false) } as unknown as Driver, list);
    // This driver cannot read values, so "d" is not in the answer at all.
    expect(((await driver.capture()) as LookedEvidence).situations).toEqual({ a: false, b: true });
  });
  it('leaves the evidence alone when there is nothing to look for', async () => {
    const driver = lookFor({ capture: () => Promise.resolve(evidence()) } as unknown as Driver, [one('c', null)]);
    expect(await driver.capture()).toEqual(evidence());
  });
  it('a page that cannot be asked is not a "no", and the run goes on', async () => {
    const driver = lookFor({ capture: () => Promise.resolve(evidence()), seesNow: () => Promise.reject(new Error('gone')) } as unknown as Driver, list);
    expect(((await driver.capture()) as LookedEvidence).situations).toEqual({ b: false });
  });
  it('keeps the first step that reached it, over all attempts', () => {
    const run = { attempts: [{ steps: [{ stepId: 's1', evidence: { situations: { a: false, b: false } } }, { stepId: 's3', evidence: { situations: { a: true, b: false } } }] }, { steps: [{ stepId: 's2', evidence: { situations: { a: true } } }, { stepId: 's3', evidence: {} }] }] } as unknown as RunResult;
    expect(lookedIn(run, ['s1', 's2', 's3'])).toEqual({ asked: ['a', 'b'], met: [{ id: 'a', step: 2 }] });
    expect(lookedIn({ attempts: [{ steps: [{ stepId: 's1', evidence: {} }] }] } as unknown as RunResult, ['s1'])).toBeUndefined();
  });
});

describe('the answer', () => {
  const [a, , c] = list as [Situation, Situation, Situation];
  const run = (looked?: { asked: string[]; met: Array<{ id: string; step: number }> }): { testId: string; title: string; at: number; looked?: { asked: string[]; met: Array<{ id: string; step: number }> } } => ({ testId: 't', title: 'T', at: 5, ...(looked ? { looked } : {}) });
  it('is "never" only when a run looked for it', () => {
    expect(stateOfSituation(a, [])).toEqual({ state: 'no-run' });
    expect(stateOfSituation(a, [run()])).toEqual({ state: 'no-run' });
    expect(stateOfSituation(a, [run({ asked: ['z'], met: [] })])).toEqual({ state: 'no-run' });
    expect(stateOfSituation(a, [run({ asked: ['a'], met: [] }), run()])).toEqual({ state: 'never', runs: 1 });
    expect(stateOfSituation(a, [run({ asked: ['a'], met: [{ id: 'a', step: 3 }] })])).toEqual({ state: 'reached', by: [{ testId: 't', title: 'T', at: 5, step: 3 }] });
  });
  it('is its own answer when the words were not understood', () => expect(stateOfSituation(c, [run({ asked: ['c'], met: [{ id: 'c', step: 1 }] })])).toEqual({ state: 'unread', why: 'not-understood' }));
});

describe('reading it back', () => {
  it('keeps what is right and drops what is not', () => {
    expect(parseSituations(JSON.parse(JSON.stringify(list)))).toEqual(list);
    expect(parseSituations(undefined)).toEqual([]);
    expect(parseSituations([{ ...list[0], text: 5 }, 'x', { ...list[0], condition: { kind: 'evil' } }])).toEqual([{ id: 'a', appId: 'shop', locale: 'en', text: 'a', at: 1, condition: null, why: 'not-understood' }]);
    expect(parseLooked({ asked: ['a', 4], met: [{ id: 'a', step: 2 }, { id: 'b', step: 1 }, { id: 'a', step: -1 }] })).toEqual({ asked: ['a'], met: [{ id: 'a', step: 2 }] });
    expect(parseLooked({ asked: [], met: [] })).toBeUndefined();
  });
});
