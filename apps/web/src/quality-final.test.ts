import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { QualityMeasure } from './pages';
import { FINAL_ROWS, finalRows, LATEST_EXAM } from './quality-final';

const read = (name: string): { rounds?: number; measures: QualityMeasure[] } => JSON.parse(readFileSync(resolve(import.meta.dirname, '..', 'public', 'quality', `${name}.json`), 'utf8')) as { rounds?: number; measures: QualityMeasure[] };
const exam = read(LATEST_EXAM).measures;
const own = [...read('results').measures, ...read('smoke').measures];

describe('the table of every target', () => {
  it('shows every measure of the exam that has a target, each once', () => {
    const shown = FINAL_ROWS.flatMap((row) => row.exam);
    expect([...shown].sort()).toEqual(exam.filter((one) => one.target).map((one) => one.id).sort());
    expect(new Set(shown).size).toBe(shown.length);
    // The same for our own cases: a missed target of ours stands there too.
    expect([...new Set(FINAL_ROWS.flatMap((row) => row.own ?? []))].sort()).toEqual(own.filter((one) => one.target).map((one) => one.id).sort());
  });

  it('names the target the measurement really used', () => {
    for (const row of finalRows(exam, own)) {
      for (const one of [...row.results, ...row.ownResults]) {
        const target = one.target;
        if (!target) throw new Error(`${row.id}: no target`);
        for (const words of row.target) {
          if (row.id === 'injection') expect(target).toEqual({ op: 'exactly', value: 100 });
          else expect(words, row.id).toMatch(new RegExp(`(^|\\D)${target.value}(%|\\D|$)`));
        }
      }
    }
  });

  it('never leaves a target out quietly', () => {
    expect(finalRows(exam, own)).toHaveLength(FINAL_ROWS.length);
    expect(() => finalRows(exam.filter((one) => one.id !== 'secrets'), own)).toThrow('No result for secrets');
    expect(() => finalRows(exam, own.filter((one) => one.id !== 'smoke'))).toThrow('No result for smoke');
  });

  it('the fifty replays are fifty, in a row, and counted from what ran', () => {
    const file = read('smoke');
    const smoke = file.measures[0];
    expect(file.rounds).toBeGreaterThanOrEqual(50);
    expect(smoke?.sample).toBeGreaterThanOrEqual(50 * 8);
    expect(smoke?.met).toBe((smoke?.value ?? 0) >= 99);
  });
});
