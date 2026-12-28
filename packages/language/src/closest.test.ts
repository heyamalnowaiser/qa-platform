import { describe, expect, it } from 'vitest';
import type { AppProfile } from '@qa/core';
import { closestChoices } from './closest';
import { saysNot } from './understand';
import type { Lexicon } from './lexicon';
import { testFromSteps } from './direct';

const profile: AppProfile = {
  id: 'site',
  names: { en: 'Site', ar: 'Site' },
  basePath: '',
  startPageId: 'home',
  pages: [
    { id: 'home', route: '', names: { en: ['Home'], ar: ['الرئيسية'] } },
    { id: 'contact', route: 'contact', names: { en: ['Contact us', 'Contact'], ar: ['اتصل بنا'] } },
  ],
  macros: [],
};
const lexicon: Lexicon = {
  buttons: ['Search', 'Subscribe to newsletter', 'Travel books', 'اشترك الآن'],
  fields: [
    { name: 'Email address', secret: false },
    { name: 'Password', secret: true },
  ],
  texts: ['All products', 'Free delivery over 200 SAR'],
  valueLabels: [],
};

describe('closestChoices', () => {
  it('finds the real thing behind a typo', () => {
    expect(closestChoices('serch', { profile, lexicon, locale: 'en' })[0]).toMatchObject({ kind: 'button', name: 'Search' });
  });
  it('finds a name by one of its words', () => {
    const got = closestChoices('the newsletter thing', { profile, lexicon, locale: 'en' });
    expect(got[0]).toMatchObject({ kind: 'button', name: 'Subscribe to newsletter' });
  });
  it('offers pages by any of their names', () => {
    const got = closestChoices('contact', { profile, lexicon, locale: 'en' });
    expect(got[0]).toMatchObject({ kind: 'page', pageId: 'contact', name: 'Contact us' });
  });
  it('works in Arabic, whatever the spelling of alef and ta marbuta', () => {
    expect(closestChoices('اشترك الان', { profile, lexicon, locale: 'ar' })[0]).toMatchObject({ name: 'اشترك الآن', score: 1 });
    expect(closestChoices('الرئيسيه', { profile, lexicon, locale: 'ar' })[0]).toMatchObject({ kind: 'page', pageId: 'home' });
  });
  it('never offers a secret field', () => {
    expect(closestChoices('password', { profile, lexicon, locale: 'en' }).some((choice) => choice.name === 'Password')).toBe(false);
  });
  it('is never a dead end: words that match nothing still give real choices, marked as not close', () => {
    const got = closestChoices('xyzzy qwfp', { profile, lexicon, locale: 'en' });
    expect(got.length).toBeGreaterThanOrEqual(3);
    expect(got.every((choice) => choice.score === 0)).toBe(true);
  });
  it('can be asked for one kind only, and keeps to its limit', () => {
    const got = closestChoices('books', { profile, lexicon, locale: 'en', kinds: ['button'] }, 2);
    expect(got.length).toBeLessThanOrEqual(2);
    expect(got.every((choice) => choice.kind === 'button')).toBe(true);
    expect(got[0]?.name).toBe('Travel books');
  });
});

describe('saysNot', () => {
  it.each([
    ['check the cart is not empty', true],
    ['تأكد إن السلة مو فاضية', true],
    ['check that the banner is gone', true],
    ['check that the banner is not hidden', false],
    ['check the cart is empty', false],
    ['تأكد إن السلة فاضية', false],
    ['check that "not empty" is visible', false],
  ] as const)('%s', (text, not) => expect(saysNot(text)).toBe(not));
});

describe('testFromSteps', () => {
  it('builds a test from exact steps, with stable ids', () => {
    const steps = [
      { kind: 'open' as const, source: 'open the Contact us page', pageId: 'contact', path: 'contact' },
      { kind: 'expectVisible' as const, source: 'check that "Contact us" is visible', text: 'Contact us' },
    ];
    const test = testFromSteps(profile, 'en', steps, 'open the Contact us page, check that "Contact us" is visible');
    expect(test?.steps.map((step) => step.id)).toEqual(['s1', 's2']);
    expect(test?.startPath).toBe('');
    expect(test?.appId).toBe('site');
    expect(testFromSteps(profile, 'en', steps, 'said another way')?.id).toBe(test?.id);
    expect(testFromSteps(profile, 'en', [], 'nothing')).toBeNull();
  });
});
