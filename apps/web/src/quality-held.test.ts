import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { QualityMeasure } from './pages';

/** The targets of SPEC section 10. A later run may change the results, never these. */
const TARGETS: Record<string, readonly [op: string, value: number, leastSample: number]> = {
  'language-ar': ['at-least', 95, 50],
  'language-en': ['at-least', 95, 50],
  'unsupported-misread': ['exactly', 0, 1],
  'critical-missed': ['exactly', 0, 1],
  'bugs-missed': ['below', 3, 40],
  'correct-failed': ['below', 3, 40],
  'harmless-healed': ['at-least', 90, 10],
  'harmless-checks-changed': ['exactly', 0, 10],
  'explore-seeded-en': ['at-least', 70, 40],
  'explore-seeded-ar': ['at-least', 70, 40],
  'explore-new': ['at-least', 70, 1],
  'scenario-coverage': ['at-least', 90, 40],
  'code-first-time': ['at-least', 95, 40],
  'smoke-stable': ['at-least', 99, 50],
  secrets: ['exactly', 0, 1],
  injection: ['exactly', 100, 1],
};

interface Published { commit: string; run: number; totals: { smokeRounds: number }; measures: QualityMeasure[] }
interface Moved { verdicts: Array<{ kind: string; before: Record<string, number>; after: Record<string, number>; moved: Array<{ from: string; to: string; count: number }> }> }
const read = <T>(name: string): T => JSON.parse(readFileSync(resolve(import.meta.dirname, '..', 'public', 'quality', `${name}.json`), 'utf8')) as T;
const before = read<Published>('held-out');
const after = read<Published>('held-out-run-2');

describe.each([['run 1, before the fixes', before], ['run 2, after the fixes', after]] as const)('the published held-out numbers: %s', (_name, data) => {
  it('carry every target of the spec, not lowered, on a large enough sample', () => {
    expect(data.commit).toMatch(/^[0-9a-f]{40}$/);
    expect(data.totals.smokeRounds).toBeGreaterThanOrEqual(50);
    expect(data.measures.filter((m) => m.target).map((m) => m.id).sort()).toEqual(Object.keys(TARGETS).sort());
    for (const [id, [op, value, leastSample]] of Object.entries(TARGETS)) {
      const m = data.measures.find((x) => x.id === id);
      expect(m?.target, id).toEqual({ op, value });
      expect(m?.sample, id).toBeGreaterThanOrEqual(leastSample);
    }
  });

  it('say "met" only when the result meets the target, and list what failed', () => {
    for (const m of data.measures) {
      if (!m.target) continue;
      const { op, value } = m.target;
      expect(m.met, m.id).toBe(op === 'at-least' ? m.value >= value : op === 'below' ? m.value < value : m.value === value);
      if (!m.met) expect(m.failures.length, m.id).toBeGreaterThan(0);
    }
  });
});

describe('what the page says about the two runs', () => {
  it('is true of the stored numbers', () => {
    expect([before.run, after.run]).toEqual([1, 2]);
    // The first score stays as it was published.
    expect(before.commit.slice(0, 7)).toBe('34ce94c');
    expect(after.measures.map((m) => [m.id, m.sample])).toEqual(before.measures.map((m) => [m.id, m.sample]));
    // "No target changed between met and missed", and the only numbers that moved.
    expect(after.measures.map((m) => m.met)).toEqual(before.measures.map((m) => m.met));
    expect(after.measures.filter((m, i) => m.value !== before.measures[i]?.value).map((m) => m.id)).toEqual(['harmless-healed', 'harmless-wrong-repairs']);
  });

  it('no run that passed before stopped passing', () => {
    const moved = read<Moved>('held-out-run-2-moved').verdicts;
    expect(moved.map((v) => v.kind)).toEqual(['clean', 'bug', 'harmless', 'trap']);
    expect(moved.flatMap((v) => v.moved).filter((m) => m.from === 'passed')).toEqual([]);
    for (const v of moved) expect(Object.values(v.after).reduce((a, b) => a + b)).toBe(Object.values(v.before).reduce((a, b) => a + b));
  });
});
