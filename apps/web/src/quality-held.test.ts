import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { QualityMeasure } from './pages';
import { HELD_MOVED, HELD_RUNS } from './quality-held';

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
const runs = HELD_RUNS.map((name) => read<Published>(name));

describe.each(runs.map((data) => [data.run, data] as const))('the published held-out numbers: run %i', (_run, data) => {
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

describe('the runs side by side', () => {
  it('are the same exam, and the earlier scores stay as they were published', () => {
    expect(runs.map((data) => data.run)).toEqual([1, 2, 3]);
    expect(runs.slice(0, 2).map((data) => data.commit.slice(0, 7))).toEqual(['34ce94c', '0019ff7']);
    expect(runs.slice(0, 2).map((data) => data.measures.filter((m) => m.met).length)).toEqual([9, 9]);
    const shape = (data: Published): unknown => data.measures.map((m) => [m.id, m.sample, m.target]);
    for (const data of runs) expect(shape(data)).toEqual(shape(runs[0] as Published));
  });

  it('count the same single runs, whatever their verdicts', () => {
    const moved = read<Moved>(HELD_MOVED).verdicts;
    expect(moved.map((v) => v.kind)).toEqual(['clean', 'bug', 'harmless', 'trap']);
    for (const v of moved) expect(Object.values(v.after).reduce((a, b) => a + b)).toBe(Object.values(v.before).reduce((a, b) => a + b));
  });
});
