import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { chromium, type Browser } from '@playwright/test';
import { runTest, type TestCase } from '@qa/core';
import { PlaywrightDriver } from '@qa/runner-playwright';
import { HealingDriver } from '@qa/runner-web';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { behavioursOf, pool, type Built } from '../../apps/web/src/benchmark/run';
import { VISIBLE_BENCHMARK } from '../../apps/web/src/benchmark/visible';
import { FAST, testDriver } from '../../apps/web/src/testing/apps';
import { serveFolder } from './static';

/**
 * The seeded-bug benchmark on the local engine. Every benchmark test is run twice on every
 * variant of the two demo apps (no bug, each seeded bug alone, each harmless change with healing):
 * once by the Lab's in-page driver, once by the local engine in a real Chromium against the
 * built demo app. The two must give the same verdict, for the same reason, at the same step.
 *
 * `npm run benchmark:local` measures and rewrites the published file. A normal test run only
 * checks that the published file belongs to this benchmark.
 */
const ROOT = resolve(import.meta.dirname, '..', '..');
const FILE = resolve(ROOT, 'apps/web/public/quality/local-engine.json');
const AGENT = resolve(ROOT, 'apps/local/dist/page-agent.js');
const SITE = resolve(ROOT, 'apps/web/dist');
const RUN = process.env.RUN_BENCHMARK === 'local';
/** The same short waits the Lab side of the benchmark uses: the demo apps answer in 5 ms here. */
const TIMING = { pollMs: 10, timeoutMs: FAST.timeoutMs, settleMs: FAST.settleMs, confirmMs: FAST.confirmMs, quietMs: FAST.clickQuietMs };

export interface LocalEngineResults {
  generatedAt: string;
  browser: string;
  totals: { bugs: number; behaviours: number; harmless: number };
  /** Runs compared, by kind of variant, and how many gave the same verdict, reason and failing step. */
  compared: Array<{ kind: 'clean' | 'bug' | 'harmless'; runs: number; same: number }>;
  /** Seeded bugs no trusted test failed on, counted the benchmark's way, per engine. */
  bugsMissed: { lab: string[]; local: string[] };
  differences: string[];
}

interface Outcome {
  key: string;
  result: string;
  healed: number;
}

const withQuery = (path: string, extra: string): string => (path.includes('?') ? path.replace(/\?([^#]*)/, (_all, query: string) => `?${query}&${extra}`) : path.replace(/(#.*)?$/, (hash) => `?${extra}${hash}`));

/** The same test, pointed at one variant of the demo app. */
function variantOf(test: TestCase, extra: string): TestCase {
  return { ...test, startPath: withQuery(test.startPath, extra), steps: test.steps.map((step) => (step.kind === 'open' ? { ...step, path: withQuery(step.path, extra) } : step)) };
}

const summary = (run: Awaited<ReturnType<typeof runTest>>, healed: number): Outcome => ({ key: `${run.verdict.result}|${run.verdict.reason}|${run.verdict.failedStepId ?? '-'}`, result: run.verdict.result, healed });

async function onLab(test: TestCase, variant: string, heal: boolean): Promise<Outcome> {
  const { driver, host } = testDriver(variant);
  try {
    const healing = heal ? new HealingDriver(driver) : null;
    const run = await runTest(test, healing ?? driver, { stepDelayMs: 0 });
    return summary(run, healing?.heals.length ?? 0);
  } finally {
    host.close();
  }
}

describe('the seeded-bug benchmark on the local engine', () => {
  let browser: Browser | null = null;
  let site: { origin: string; close: () => Promise<void> } | null = null;
  let agentSource = '';
  let copy = '';

  beforeAll(async () => {
    if (!RUN) return;
    if (!existsSync(AGENT) || !existsSync(SITE)) throw new Error('Build first: npm run build && npm run build:local');
    // A copy is served, so a rebuild during the long run cannot change the app under test half way.
    copy = mkdtempSync(join(tmpdir(), 'qa-bench-'));
    cpSync(SITE, copy, { recursive: true });
    agentSource = readFileSync(AGENT, 'utf8');
    site = await serveFolder(copy, '/qa-platform/');
    browser = await chromium.launch({ headless: true });
  }, 120_000);
  afterAll(async () => {
    await browser?.close();
    await site?.close();
    if (copy) rmSync(copy, { recursive: true, force: true });
  });

  async function onLocal(test: TestCase, variant: string, heal: boolean): Promise<Outcome> {
    if (!browser || !site) throw new Error('not started');
    const chrome = browser;
    const inner = new PlaywrightDriver({ baseUrl: `${site.origin}/qa-platform/`, agentSource, newContext: () => chrome.newContext(), writes: 'allow', screenshots: false, ...TIMING });
    try {
      const healing = heal ? new HealingDriver(inner) : null;
      const run = await runTest(variantOf(test, `latency=${FAST.latencyMs}&${variant}`), healing ?? inner, { stepDelayMs: 0 });
      return summary(run, healing?.heals.length ?? 0);
    } finally {
      await inner.close();
    }
  }

  it.runIf(RUN)(
    'gives the same verdict as the Lab on every variant, and writes the real numbers',
    async () => {
      const differences: string[] = [];
      const compared: LocalEngineResults['compared'] = [
        { kind: 'clean', runs: 0, same: 0 },
        { kind: 'bug', runs: 0, same: 0 },
        { kind: 'harmless', runs: 0, same: 0 },
      ];
      const missed = { lab: [] as string[], local: [] as string[] };
      const tally = (kind: 'clean' | 'bug' | 'harmless', label: string, lab: Outcome, local: Outcome): void => {
        const row = compared.find((entry) => entry.kind === kind);
        if (!row) return;
        row.runs++;
        if (lab.key === local.key && lab.healed === local.healed) row.same++;
        else differences.push(`${label}: Lab ${lab.key} (repairs ${lab.healed}), local ${local.key} (repairs ${local.healed})`);
      };
      for (const app of VISIBLE_BENCHMARK) {
        const built = behavioursOf(app).filter((b): b is Built & { test: TestCase } => b.test !== null);
        const name = (b: Built): string => `${app.appId} ${b.id}/${b.locale}`;
        // The Lab side decides which tests may judge a bug, exactly as the published benchmark does.
        const cleanLab = await pool(built, 4, (b) => onLab(b.test, 'bugs=none', false));
        const cleanLocal = await pool(built, 4, (b) => onLocal(b.test, 'bugs=none', false));
        built.forEach((b, i) => tally('clean', `${name(b)} [no bug]`, cleanLab[i] as Outcome, cleanLocal[i] as Outcome));
        const usable = built.filter((_b, i) => cleanLab[i]?.result === 'passed');
        for (const bug of app.bugs) {
          const lab = await pool(usable, 4, (b) => onLab(b.test, `bugs=${bug.id}`, false));
          const local = await pool(usable, 4, (b) => onLocal(b.test, `bugs=${bug.id}`, false));
          usable.forEach((b, i) => tally('bug', `${name(b)} [${bug.id}]`, lab[i] as Outcome, local[i] as Outcome));
          for (const locale of ['en', 'ar'] as const) {
            const caught = (runs: Outcome[]): boolean => usable.some((b, i) => b.locale === locale && runs[i]?.result === 'failed');
            if (!caught(lab)) missed.lab.push(`${app.appId} ${bug.id} (${locale})`);
            if (!caught(local)) missed.local.push(`${app.appId} ${bug.id} (${locale})`);
          }
        }
        for (const change of app.harmless) {
          const lab = await pool(usable, 4, (b) => onLab(b.test, `bugs=none&ui=${change.id}`, true));
          const local = await pool(usable, 4, (b) => onLocal(b.test, `bugs=none&ui=${change.id}`, true));
          usable.forEach((b, i) => tally('harmless', `${name(b)} [${change.id}]`, lab[i] as Outcome, local[i] as Outcome));
        }
      }
      const results: LocalEngineResults = {
        generatedAt: new Date().toISOString(),
        browser: `Chromium ${browser?.version() ?? ''}`.trim(),
        totals: { bugs: VISIBLE_BENCHMARK.reduce((n, app) => n + app.bugs.length, 0), behaviours: VISIBLE_BENCHMARK.reduce((n, app) => n + app.behaviours.length, 0), harmless: VISIBLE_BENCHMARK.reduce((n, app) => n + app.harmless.length, 0) },
        compared,
        bugsMissed: missed,
        differences,
      };
      // The numbers are written whatever they are: a difference is published, not hidden.
      writeFileSync(FILE, `${JSON.stringify(results, null, 1)}\n`, 'utf8');
      expect(differences).toEqual([]);
    },
    6_000_000,
  );

  it.skipIf(RUN)('the published numbers belong to this benchmark', () => {
    expect(existsSync(FILE)).toBe(true);
    const data = JSON.parse(readFileSync(FILE, 'utf8')) as LocalEngineResults;
    expect(data.totals.bugs).toBe(VISIBLE_BENCHMARK.reduce((n, app) => n + app.bugs.length, 0));
    expect(data.totals.harmless).toBe(VISIBLE_BENCHMARK.reduce((n, app) => n + app.harmless.length, 0));
    expect(data.compared.map((entry) => entry.kind)).toEqual(['clean', 'bug', 'harmless']);
    for (const entry of data.compared) expect(entry.same).toBeLessThanOrEqual(entry.runs);
  });
});
