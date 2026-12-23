import { describe, expect, it } from 'vitest';
import { buildTestCase, detectLocale, parse } from '@qa/language';
import { shopProfile } from './profiles/shop';
import { SAMPLES } from './samples';

describe('language parser on the demo shop profile', () => {
  for (const sample of SAMPLES) {
    it(`${sample.id}: ${sample.expected === null ? 'is reported as not understood' : 'is fully understood'}`, () => {
      expect(detectLocale(sample.text)).toBe(sample.locale);
      const result = parse(sample.text, shopProfile);
      if (sample.expected === null) {
        expect(result.ok).toBe(false);
        expect(buildTestCase(sample.text, result, shopProfile)).toBeNull();
        const bad = result.clauses.filter((c) => !c.ok);
        expect(bad).toHaveLength(1);
        expect(bad[0]).toMatchObject({ reason: 'needs-quotes' });
        expect(bad[0] && !bad[0].ok && bad[0].suggestions.length).toBeGreaterThan(0);
      } else {
        expect(result.clauses.filter((c) => !c.ok)).toEqual([]);
        const test = buildTestCase(sample.text, result, shopProfile);
        expect(test).not.toBeNull();
        expect(test?.steps.at(-1)?.kind).toBe('expectVisible');
      }
    });
  }

  it('expands the login sentence into the same steps in both languages', () => {
    const en = parse('Log in', shopProfile);
    const ar = parse('سجل الدخول', shopProfile);
    expect(en.clauses[0]).toMatchObject({ ok: true, macroId: 'login' });
    expect(ar.clauses[0]).toMatchObject({ ok: true, macroId: 'login' });
    const kinds = (r: typeof en): string[] => r.clauses.flatMap((c) => (c.ok ? c.steps.map((s) => s.kind) : []));
    expect(kinds(en)).toEqual(['open', 'fill', 'fill', 'click']);
    expect(kinds(ar)).toEqual(kinds(en));
  });

  it('builds paths with the app language', () => {
    const test = buildTestCase('افتح السلة وتحقق أن "سلتك فارغة" ظاهر', parse('افتح السلة وتحقق أن "سلتك فارغة" ظاهر', shopProfile), shopProfile);
    expect(test?.startPath).toBe('demo/shop/?lang=ar#/');
    expect(test?.steps[0]).toMatchObject({ kind: 'open', path: 'demo/shop/?lang=ar#/cart' });
    expect(test?.steps.map((s) => s.id)).toEqual(['s1', 's2']);
  });

  it('rejects a count the app profile cannot satisfy', () => {
    const result = parse('Add 9 items', shopProfile);
    expect(result.clauses[0]).toMatchObject({ ok: false, reason: 'count-out-of-range', detail: '4' });
  });
});
