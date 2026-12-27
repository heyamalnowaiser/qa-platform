import { runTest } from '@qa/core';
import { buildTestCase, lexiconFromMap, understand } from '@qa/language';
import { lookedIn, lookFor, readSituation, type Situation } from '@qa/situations';
import { describe, expect, it } from 'vitest';
import { shippedMap } from './profiles';
import { shopProfile } from './profiles/shop';
import { testDriver } from './testing/apps';

/** The words of a user, one real run of the demo shop, and which situations that run went through. */
const CASES = {
  en: { test: 'Open the cart page and check that "Your cart is empty" is visible', reached: ['Your cart is empty', 'the cart page'], never: ['"Order placed" is visible', 'the login page', 'the total is 150'] },
  ar: { test: 'افتح صفحة السلة وتحقق أن "سلتك فارغة" ظاهر', reached: ['سلتك فارغة', 'صفحة السلة'], never: ['"تم استلام طلبك" ظاهر', 'صفحة تسجيل الدخول', 'الإجمالي 150'] },
} as const;

describe('must-reach situations on the demo shop', () => {
  it.each(['en', 'ar'] as const)('%s: a run says which it reached, and its verdict is the same as without looking', async (locale) => {
    const map = shippedMap('dukkan', locale);
    if (!map) throw new Error('no map');
    const context = { profile: shopProfile, lexicon: lexiconFromMap(map), locale };
    const test = buildTestCase(understand(CASES[locale].test, context), shopProfile);
    if (!test) throw new Error('no test');
    const all = [...CASES[locale].reached, ...CASES[locale].never];
    const situations = all.map((text, i): Situation => {
      const read = readSituation(text, context);
      if ('why' in read) throw new Error(`${text}: ${read.why}`);
      return { id: `g${i}`, appId: 'dukkan', locale, text, at: 1, condition: read.condition };
    });
    const [plain, looking] = [testDriver(), testDriver()];
    const before = await runTest(test, plain.driver);
    const run = await runTest(test, lookFor(looking.driver, situations));
    expect(run.verdict).toEqual(before.verdict);
    const looked = lookedIn(run, test.steps.map((step) => step.id));
    expect(looked?.asked).toHaveLength(all.length);
    expect(looked?.met.map((one) => all[Number(one.id.slice(1))]).sort()).toEqual([...CASES[locale].reached].sort());
  });
});
