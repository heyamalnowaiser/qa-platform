import { describe, expect, it } from 'vitest';
import { generatePlaywright, parsePlaywright } from '@qa/codegen';
import { buildTestCase, lexiconFromMap, understand } from '@qa/language';
import { shippedMap } from './profiles';
import { shopProfile } from './profiles/shop';
import { diffLines, planLines, stepsFromCode, stepsFromPlan, withSteps } from '@qa/authoring';

const lexicon = (locale: 'en' | 'ar'): ReturnType<typeof lexiconFromMap> => {
  const map = shippedMap('dukkan', locale);
  if (!map) throw new Error('no map');
  return lexiconFromMap(map);
};
const build = (text: string, locale: 'en' | 'ar'): NonNullable<ReturnType<typeof buildTestCase>> => {
  const test = buildTestCase(understand(text, { profile: shopProfile, lexicon: lexicon(locale), locale }), shopProfile);
  if (!test) throw new Error(`not understood: ${text}`);
  return test;
};

describe('two-way sync between plain language and code', () => {
  for (const [locale, text] of [
    ['en', 'Log in, add two items, open the cart, type SAVE10 in the coupon code, click Apply, check the total is 94.5 SAR and check that "Error" is not visible'],
    ['ar', 'سجل دخول وضيف منتجين وافتح السلة واكتب SAVE10 في كود الخصم واضغط تطبيق وتأكد إن الإجمالي 94.5 ريال'],
  ] as const) {
    it(`every step's sentence reads back to the same step (${locale})`, () => {
      const test = build(text, locale);
      const result = stepsFromPlan(planLines(test, shopProfile).join('\n'), test, shopProfile, lexicon(locale));
      expect(result.problems).toEqual([]);
      expect(result.steps).toEqual(test.steps);
      // Even when no line is "kept", the engine reads its own sentences back to the same steps.
      const fresh = stepsFromPlan(planLines(test, shopProfile).join('\n'), { ...test, steps: [] }, shopProfile, lexicon(locale));
      expect(fresh.problems).toEqual([]);
      expect(fresh.steps.map((s) => ({ ...s, source: '', viaMacro: undefined }))).toEqual(test.steps.map((s) => ({ ...s, source: '', viaMacro: undefined })));
    });
  }

  it('turns a plain-language edit into a code diff', () => {
    const test = build('Open the cart and check that "Your cart is empty" is visible', 'en');
    const result = stepsFromPlan('Open the cart page\nClick "Checkout"\nCheck that "Your cart is empty" is visible', test, shopProfile, lexicon('en'));
    expect(result.problems).toEqual([]);
    const next = withSteps(test, result.steps, shopProfile);
    const diff = diffLines(generatePlaywright(test).code.split('\n'), generatePlaywright(next).code.split('\n')).filter((l) => l.op !== 'same' && !l.text.trim().startsWith('//'));
    expect(diff.filter((l) => l.op === 'add').map((l) => l.text.trim())).toContain('await settle(page);');
    expect(diff.some((l) => l.op === 'add' && l.text.includes("name: 'Checkout'"))).toBe(true);
    expect(diff.filter((l) => l.op === 'remove' && l.text.includes('await'))).toEqual([]);
  });

  it('does not apply a plain-language line it cannot read', () => {
    const test = build('Open the cart and check that "Your cart is empty" is visible', 'en');
    const result = stepsFromPlan('Open the cart page\nDo the needful with the flux capacitor', test, shopProfile, lexicon('en'));
    expect(result.problems).toEqual([{ line: 2, text: 'Do the needful with the flux capacitor' }]);
  });

  it('turns a code edit into a plain-language diff', () => {
    const test = build('Open the cart and check that "Your cart is empty" is visible', 'en');
    const code = generatePlaywright(test).code;
    const edited = code.replace("expectSeen(page, 'Your cart is empty')", "expectSeen(page, 'Your cart')");
    const result = stepsFromCode(parsePlaywright(edited, test, code), test, shopProfile);
    expect(result.problems).toEqual([]);
    const next = withSteps(test, result.steps, shopProfile);
    expect(diffLines(planLines(test, shopProfile), planLines(next, shopProfile))).toEqual([
      { op: 'same', text: 'Open the cart page' },
      { op: 'remove', text: 'Check that "Your cart is empty" is visible' },
      { op: 'add', text: 'Check that "Your cart" is visible' },
    ]);
  });

  it('reports a page address the app profile does not know', () => {
    const test = build('Open the cart and check that "Your cart is empty" is visible', 'en');
    const code = generatePlaywright(test).code;
    const edited = code.replace("page.goto('demo/shop/?lang=en#/cart')", "page.goto('https://example.com/')");
    const result = stepsFromCode(parsePlaywright(edited, test, code), test, shopProfile);
    expect(result.problems).toHaveLength(1);
  });
});
