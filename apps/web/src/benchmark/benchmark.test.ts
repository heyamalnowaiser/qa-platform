import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { FreshScore, QualityResults } from '../pages';
import { PARTS_DIR } from './parts/part';
import { mergeParts, type PartResult } from './run';
import { VISIBLE_BENCHMARK } from './visible';

/**
 * `npm run benchmark` measures the parts (benchmark/parts, one CPU core each),
 * then this file merges them and rewrites the published numbers.
 * A normal test run only checks that the benchmark is the promised size and
 * that the published file is a real result of this benchmark.
 */
const FILE = resolve(import.meta.dirname, '..', '..', 'public', 'quality', 'results.json');
const RUN = process.env.RUN_BENCHMARK === 'merge';

describe('the visible benchmark', () => {
  const bugs = VISIBLE_BENCHMARK.flatMap((app) => app.bugs.map((b) => `${app.appId}:${b.id}`));
  const behaviours = VISIBLE_BENCHMARK.flatMap((app) => app.behaviours.map((b) => `${app.appId}:${b.id}`));
  const harmless = VISIBLE_BENCHMARK.flatMap((app) => app.harmless.map((h) => `${app.appId}:${h.id}`));

  it('has at least 40 seeded bugs, 40 correct behaviours and 10 harmless changes over two apps', () => {
    expect(VISIBLE_BENCHMARK.length).toBeGreaterThanOrEqual(2);
    expect(new Set(bugs).size).toBe(bugs.length);
    expect(bugs.length).toBeGreaterThanOrEqual(40);
    expect(new Set(behaviours).size).toBeGreaterThanOrEqual(40);
    expect(harmless.length).toBeGreaterThanOrEqual(10);
  });

  it('every seeded bug and harmless change is a real switch in the demo app code', () => {
    for (const app of VISIBLE_BENCHMARK) {
      const folder = app.appId === 'dukkan' ? 'shop' : 'clinic';
      const code = readFileSync(resolve(import.meta.dirname, '..', '..', 'demo', folder, 'app.ts'), 'utf8');
      for (const b of app.bugs) expect(code, `${app.appId} ${b.id}`).toContain(`bug('${b.id}')`);
      for (const h of app.harmless) expect(code, `${app.appId} ${h.id}`).toContain(`ui('${h.id}')`);
    }
  });

  it.skipIf(RUN)('the published numbers belong to this benchmark', () => {
    expect(existsSync(FILE)).toBe(true);
    const data = JSON.parse(readFileSync(FILE, 'utf8')) as QualityResults;
    expect(data.apps).toEqual(VISIBLE_BENCHMARK.map((a) => a.appId));
    expect(data.totals.bugs).toBe(bugs.length);
    expect(data.totals.correct).toBe(behaviours.length);
    expect(data.totals.harmless).toBe(harmless.length);
    for (const m of data.measures) if (m.target) expect(typeof m.met).toBe('boolean');
  });

  it.runIf(RUN)('merges the measured parts and writes the real numbers', () => {
    const parts = readdirSync(PARTS_DIR)
      .filter((name) => name.endsWith('.json'))
      .map((name) => JSON.parse(readFileSync(resolve(PARTS_DIR, name), 'utf8')) as PartResult);
    // The first-try results of the sets of new sentences are stored once and never rewritten; they are published as they are.
    const freshDir = resolve(import.meta.dirname, '..', 'corpus', 'fresh');
    const fresh = readdirSync(freshDir)
      .filter((name) => name.endsWith('.first-run.json'))
      .sort()
      .map((name) => {
        const run = JSON.parse(readFileSync(resolve(freshDir, name), 'utf8')) as { set: string; score: Omit<FreshScore, 'set'>; outcomes: Array<{ verdict: string; text: string }> };
        const { total, understood, askedRight, askedNeedlessly, wrongNotRun, misreadRan, rate } = run.score;
        return { set: run.set, total, understood, askedRight, askedNeedlessly, wrongNotRun, misreadRan, rate, failures: run.outcomes.filter((o) => o.verdict !== 'understood' && o.verdict !== 'asked-right').map((o) => `[${o.verdict}] ${o.text}`) };
      });
    const results = mergeParts(VISIBLE_BENCHMARK, parts, fresh);
    mkdirSync(resolve(FILE, '..'), { recursive: true });
    writeFileSync(FILE, `${JSON.stringify(results, null, 2)}\n`, 'utf8');
    console.warn(results.measures.map((m) => `${m.id}: ${m.value}${m.unit === 'percent' ? '%' : ''} of ${m.sample}${m.met === undefined ? '' : m.met ? ' (met)' : ' (MISSED)'}`).join('\n'));
    expect(results.totals.bugs).toBe(bugs.length);
  });
});
