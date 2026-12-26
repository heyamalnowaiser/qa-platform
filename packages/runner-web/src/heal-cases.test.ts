// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { FRESH_HEAL_CASES, HEAL_CASES } from './heal-cases';
import { HEAL_SAFETY_CASES } from './heal-safety-cases';
import { scoreHealing } from './heal-score';
import { sameField } from './meaning';

function freshPage(): Document {
  document.querySelector('iframe')?.remove();
  const frame = document.createElement('iframe');
  document.body.append(frame);
  return frame.contentDocument as Document;
}

describe('healing on our own cases', () => {
  // The fresh set is held to "no wrong repair" too; how many renames it repairs is only reported.
  for (const [set, cases, least] of [['first set', HEAL_CASES, 1], ['fresh set', FRESH_HEAL_CASES, 0.7]] as const) {
    it(`${set}: never uses a wrong control, and says how many real renames it repairs`, async () => {
      const score = await scoreHealing(freshPage, cases);
      const summary = `Healing, ${set}: ${score.repaired} of ${score.renames} renames repaired, ${score.falseHeals} wrong repairs in ${cases.length} cases (${score.gone} with the control gone). Missed: ${score.missed.join(', ') || 'none'}.`;
      console.warn(summary);
      expect(score.wrong, summary).toEqual([]);
      expect(score.repaired / score.renames, summary).toBeGreaterThanOrEqual(least);
    }, 20_000);
  }

  it('safety set: no wrong control any more; the renames it cannot repair are published, not required', async () => {
    const score = await scoreHealing(freshPage, HEAL_SAFETY_CASES);
    expect(score.wrong).toEqual([]);
    expect(score.refused).toBe(score.gone);
    expect(score.repaired).toBeGreaterThanOrEqual(16);
  }, 20_000);

  it('the two ends of a range are never taken for each other, in both languages', () => {
    for (const [from, to] of [['من تاريخ', 'إلى تاريخ'], ['From date', 'To date'], ['من', 'إلى'], ['إلى الساعة', 'من الساعة']] as const) expect(sameField(from, to), `${from} / ${to}`).toBe(false);
    expect(sameField('من تاريخ', 'من التاريخ')).toBe(true);
  });
});
