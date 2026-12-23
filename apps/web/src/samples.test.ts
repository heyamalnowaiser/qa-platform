import { describe, expect, it } from 'vitest';
import { runTest } from '@qa/core';
import { buildTestCase, detectLocale, lexiconFromMap, signature, understand } from '@qa/language';
import { shippedMap } from './profiles';
import { shopProfile } from './profiles/shop';
import { CLINIC_SAMPLES, SAMPLES } from './samples';
import { profileById } from './profiles';
import { testDriver } from './testing/apps';

const read = (text: string, locale: 'en' | 'ar', appId = 'dukkan'): ReturnType<typeof understand> => {
  const map = shippedMap(appId, locale);
  if (!map) throw new Error('no map');
  return understand(text, { profile: profileById(appId), lexicon: lexiconFromMap(map), locale });
};

describe('the Lab examples on the demo apps as shipped', () => {
  for (const sample of [...SAMPLES, ...CLINIC_SAMPLES]) {
    const appId = CLINIC_SAMPLES.includes(sample) ? 'mawid' : 'dukkan';
    const profile = profileById(appId);
    it(`${sample.id}: ${sample.expect.kind === 'verdict' ? `runs and is ${sample.expect.result}` : sample.expect.kind}`, async () => {
      expect(detectLocale(sample.text)).toBe(sample.locale);
      const u = read(sample.text, sample.locale, appId);
      if (sample.expect.kind === 'goal') {
        expect(u.kind).toBe('goal');
        expect(u.goal?.pageId).toBe(appId === 'mawid' ? 'mine' : 'cart');
        return;
      }
      expect(u.kind).toBe('test');
      expect(u.ready).toBe(true);
      expect(u.needsConfirm).toBe(false);
      if (sample.expect.kind === 'assumption') {
        expect(u.assumption?.kind).toBe('refused');
        expect(buildTestCase(u, profile)?.steps.some((s) => s.kind === 'observe')).toBe(true);
        const confirmed = buildTestCase(u, profile, { withAssumption: true });
        expect(confirmed?.steps.map((s) => s.kind).slice(-2)).toEqual(['expectVisible', 'expectHidden']);
        return;
      }
      const test = buildTestCase(u, profile);
      if (!test) throw new Error('no test');
      const { driver, host } = testDriver();
      try {
        const run = await runTest(test, driver, { stepDelayMs: 0 });
        if (sample.expect.kind === 'judgement') {
          // A vague check never gets a verdict of its own: the app's words are shown and the user decides.
          expect(u.assumption).toBeUndefined();
          expect(run.verdict).toMatchObject({ result: 'inconclusive', reason: 'needs-judgement', cause: null });
          const seen = run.attempts[0]?.steps.flatMap((r) => r.observed ?? []);
          expect(seen).toEqual([sample.locale === 'ar' ? 'خطأ 17' : 'Error 17']);
        } else {
          expect(run.verdict.result).toBe(sample.expect.result);
          if (sample.expect.result === 'failed') expect(run.verdict.cause).toBe('product-bug');
        }
      } finally {
        host.close();
      }
    });
  }

  it('checks the total itself, not just that the number appears somewhere', async () => {
    // "45" is on the screen as a price, but the total is 105: a check on the Total must fail.
    const u = read('Add two items and check the total is 45 SAR', 'en');
    expect(signature(u)).toBe('macro:add-itemsx2 > open:cart + value:Total=45 SAR');
    const test = buildTestCase(u, shopProfile);
    if (!test) throw new Error('no test');
    const { driver, host } = testDriver();
    try {
      const run = await runTest(test, driver, { stepDelayMs: 0 });
      expect(run.verdict.result).toBe('failed');
      const record = run.attempts.at(-1)?.steps.at(-1);
      expect(record?.note).toMatchObject({ code: 'value-mismatch', params: { actual: '105 SAR' } });
    } finally {
      host.close();
    }
  });

  it('keeps the understood parts and asks about the one unclear part only', () => {
    const u = read('Log in, press the sparkly thing and check that "Welcome, Demo" is visible', 'en');
    expect(u.ready).toBe(false);
    expect(u.parts.map((p) => p.status)).toEqual(['ok', 'question', 'ok']);
    expect(buildTestCase(u, shopProfile)).toBeNull();
  });

  it('builds paths with the app language', () => {
    const test = buildTestCase(read('افتح السلة وتحقق أن "سلتك فارغة" ظاهر', 'ar'), shopProfile);
    expect(test?.startPath).toBe('demo/shop/?lang=ar#/');
    expect(test?.steps[0]).toMatchObject({ kind: 'open', path: 'demo/shop/?lang=ar#/cart' });
    expect(test?.steps.map((s) => s.id)).toEqual(['s1', 's2']);
  });
});
