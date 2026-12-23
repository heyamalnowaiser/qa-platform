import { describe, expect, it } from 'vitest';
import { DEV_SENTENCES } from './dev-sentences';
import { scoreSentences, summarise } from './score';

describe('development sentences (the engine is tuned on these; held-out sentences come in Stage 3)', () => {
  const outcomes = scoreSentences(DEV_SENTENCES, 'dukkan');

  it('has at least 150 sentences, with a fair share in each language', () => {
    expect(DEV_SENTENCES.length).toBeGreaterThanOrEqual(150);
    expect(summarise(outcomes, 'ar').total).toBeGreaterThanOrEqual(70);
    expect(summarise(outcomes, 'en').total).toBeGreaterThanOrEqual(70);
    expect(new Set(DEV_SENTENCES.map((s) => `${s.locale}|${s.text}`)).size).toBe(DEV_SENTENCES.length);
  });

  for (const locale of ['ar', 'en'] as const) {
    it(`${locale}: at least 95% understood as intended, and nothing misread`, () => {
      const score = summarise(outcomes, locale);
      const failures = outcomes.filter((o) => o.locale === locale && !o.pass).map((o) => `[${o.failure}] ${o.text}\n      expected: ${o.expected}\n      got:      ${o.got}`);
      expect(failures.join('\n')).toBe('');
      expect(score.rate).toBeGreaterThanOrEqual(95);
      expect(score.misread).toBe(0);
    });
  }
});
