import { cpSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { chromium, type Browser } from '@playwright/test';
import type { TestCase } from '@qa/core';
import { FAILURES, tryFailures, WHYS, type FailureKind, type FailureOutcome, type FailureReport, type FailureWhy } from '@qa/failures';
import { PlaywrightDriver } from '@qa/runner-playwright';
import { DomDriver } from '@qa/runner-web';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { behavioursOf, pool } from '../../apps/web/src/benchmark/run';
import { VISIBLE_BENCHMARK } from '../../apps/web/src/benchmark/visible';
import { FAILURE_SET, failureTest, finds, type FailureCase } from '../../apps/web/src/failure-set/cases';
import { DEMO_MOUNTS } from '../../apps/web/src/testing/apps';
import { JsdomHost } from '../../apps/web/src/testing/jsdom-host';
import { serveFolder } from './static';

/**
 * The failure simulation, measured in both engines with the waiting times the product uses.
 *
 *  problems  every seeded problem in both languages: does the ordinary run pass, and what is said about the failure
 *  clean     the 40 behaviours of the visible benchmark in both languages, on the apps without any bug: whatever is
 *            called "handled badly" there is a false alarm
 *
 * `npm run benchmark:failures` measures and rewrites the published file, whatever the numbers are.
 * FAILURE_FILE writes somewhere else, FAILURE_PART=problems leaves the clean apps out.
 */
const ROOT = resolve(import.meta.dirname, '..', '..');
const FILE = resolve(ROOT, 'apps/web/public/quality/failures.json');
const RUN = process.env.RUN_BENCHMARK === 'failures';
const TIMING = { pollMs: 20, timeoutMs: 1500, settleMs: 300, confirmMs: 700, quietMs: 100, calmMs: 400 };
const ENGINES = ['lab', 'local'] as const;
type EngineName = (typeof ENGINES)[number];

export interface FailureResults {
  generatedAt: string;
  browser: string;
  problems: Array<{ id: string; app: string; problem: string; what: string; kind: FailureKind; want: FailureWhy; ordinaryPassed: number; found: Record<EngineName, number>; of: number }>;
  /** What was said instead, for every problem that was not found. */
  missed: string[];
  clean: Array<{ kind: FailureKind; engine: EngineName; tests: number; places: number } & Record<FailureOutcome, number>>;
  whys: Partial<Record<FailureWhy, number>>;
  falseAlarms: string[];
}

const withQuery = (path: string, extra: string): string => path.replace(/\?([^#]*)/, (_all, query: string) => `?${query}&${extra}`);
const variantOf = (test: TestCase, extra: string): TestCase => ({ ...test, startPath: withQuery(test.startPath, extra), steps: test.steps.map((step) => (step.kind === 'open' ? { ...step, path: withQuery(step.path, extra) } : step)) });
const said = (report: FailureReport): string => [report.why ? `${report.why} ${JSON.stringify(report.first)}` : '', ...report.results.map((one) => `${one.kind}@${one.stepId ?? '-'}:${one.outcome}(${one.why})${one.outcome === 'bad' || one.outcome === 'undecided' ? ` said ${JSON.stringify(one.said)}` : ''}`)].filter(Boolean).join('; ');

describe('failure simulation, measured', () => {
  let browser: Browser | null = null;
  let site: Awaited<ReturnType<typeof serveFolder>> | null = null;
  let agentSource = '';
  let copy = '';
  beforeAll(async () => {
    if (!RUN) return;
    copy = mkdtempSync(join(tmpdir(), 'qa-failures-'));
    cpSync(resolve(ROOT, 'apps/web/dist'), copy, { recursive: true });
    agentSource = readFileSync(resolve(ROOT, 'apps/local/dist/page-agent.js'), 'utf8');
    site = await serveFolder(copy, '/qa-platform/');
    browser = await chromium.launch({ headless: true });
  }, 60_000);
  afterAll(async () => {
    await browser?.close();
    await site?.close();
    if (copy) rmSync(copy, { recursive: true, force: true });
  }, 60_000);

  const on: Record<EngineName, (test: TestCase, bugs: string) => Promise<FailureReport>> = {
    async lab(test, bugs) {
      const host = new JsdomHost(DEMO_MOUNTS, `bugs=${bugs}`, undefined, true);
      try {
        return (await tryFailures(test, new DomDriver(host, { useLayout: false, ...TIMING }))) as FailureReport;
      } finally {
        host.close();
      }
    },
    async local(test, bugs) {
      if (!browser || !site) throw new Error('not started');
      const chrome = browser;
      const driver = new PlaywrightDriver({ baseUrl: `${site.origin}/qa-platform/`, agentSource, newContext: () => chrome.newContext({ viewport: { width: 1280, height: 800 } }), sendNothing: 'try', screenshots: false, ...TIMING });
      try {
        return (await tryFailures(variantOf(test, `bugs=${bugs}`), driver)) as FailureReport;
      } finally {
        await driver.close();
      }
    },
  };

  it.runIf(RUN)(
    'in both engines, and writes the real numbers',
    async () => {
      const cases = FAILURE_SET.flatMap((one) => (['en', 'ar'] as const).map((locale) => ({ one, locale, test: failureTest(one, locale) })));
      const clean = process.env.FAILURE_PART === 'problems' ? [] : VISIBLE_BENCHMARK.flatMap((app) => behavioursOf(app).flatMap((b) => (b.test ? [{ name: `${app.appId} ${b.id}/${b.locale}`, test: b.test }] : [])));
      const jobs = (engine: EngineName) => [...cases.map((c) => () => on[engine](c.test, c.one.problem)), ...clean.map((c) => () => on[engine](c.test, 'none'))];
      const raw = process.env.MEASURE_RAW;
      const [part = 0, parts = 1] = (process.env.MEASURE_SHARD ?? '0/1').split('/').map(Number);
      const mine = (all: Array<() => Promise<FailureReport>>, side: number): Promise<Array<FailureReport | null>> => pool(all.map((job, i) => ({ job, i })), side, async ({ job, i }) => (i % parts === part ? job() : null));
      let reports: Record<EngineName, FailureReport[]>;
      if (raw && !process.env.MEASURE_SHARD) {
        const all = readdirSync(raw).filter((name) => /^\d+\.json$/.test(name)).map((name) => JSON.parse(readFileSync(join(raw, name), 'utf8')) as Record<EngineName, Array<FailureReport | null>>);
        const joined = (engine: EngineName): FailureReport[] => Array.from({ length: cases.length + clean.length }, (_, i) => all.map((one) => one[engine][i]).find((one) => one) as FailureReport);
        reports = { lab: joined('lab'), local: joined('local') };
        expect([...reports.lab, ...reports.local].every((one) => one)).toBe(true);
      } else {
        // The first run of a program is slow, so one of each engine is thrown away. One engine after the other.
        await jobs('lab')[0]?.();
        const lab = await mine(jobs('lab'), 6);
        await jobs('local')[0]?.();
        const local = await mine(jobs('local'), 3);
        if (raw) return writeFileSync(join(raw, `${part}.json`), JSON.stringify({ lab, local }), 'utf8');
        reports = { lab: lab as FailureReport[], local: local as FailureReport[] };
      }

      const results: FailureResults = { generatedAt: new Date().toISOString(), browser: `Chromium ${browser?.version() ?? ''}`.trim(), problems: [], missed: [], clean: [], whys: {}, falseAlarms: [] };
      for (const one of FAILURE_SET) {
        const of = (engine: EngineName) => cases.flatMap((c, i) => (c.one === one ? [{ c, report: reports[engine][i] as FailureReport }] : []));
        const found = (list: ReadonlyArray<{ c: { one: FailureCase }; report: FailureReport }>): number => list.filter(({ report }) => finds(one, report)).length;
        for (const engine of ENGINES) for (const { c, report } of of(engine)) if (!finds(one, report)) results.missed.push(`${one.id} ${one.appId} ${one.problem}/${c.locale} (${engine}): ${said(report)}`);
        results.problems.push({ id: one.id, app: one.appId, problem: one.problem, what: one.what, kind: one.kind, want: one.want, ordinaryPassed: of('local').filter(({ report }) => !report.why).length, found: { lab: found(of('lab')), local: found(of('local')) }, of: of('local').length });
      }
      const log: string[] = [];
      for (const engine of ENGINES) {
        const all = clean.map((c, i) => ({ c, report: reports[engine][cases.length + i] as FailureReport }));
        for (const kind of FAILURES) {
          const mineOf = all.flatMap(({ report }) => report.results.filter((one) => one.kind === kind));
          const count = (outcome: FailureOutcome): number => mineOf.filter((one) => one.outcome === outcome).length;
          results.clean.push({ kind, engine, tests: all.length, places: mineOf.filter((one) => one.outcome !== 'not-tried').length, well: count('well'), bad: count('bad'), undecided: count('undecided'), 'not-tried': count('not-tried') });
          for (const one of mineOf) results.whys[one.why] = (results.whys[one.why] ?? 0) + 1;
        }
        for (const { c, report } of all) {
          if (report.why || report.results.some((one) => one.outcome === 'bad')) results.falseAlarms.push(`${c.name} (${engine}): ${said(report)}`);
          if (report.results.some((one) => one.outcome === 'undecided' || one.why === 'not-met' || one.why === 'not-done')) log.push(`${c.name} (${engine}): ${said(report)}`);
        }
      }
      if (process.env.FAILURE_LOG) writeFileSync(process.env.FAILURE_LOG, log.join('\n'), 'utf8');
      writeFileSync(process.env.FAILURE_FILE ?? FILE, `${JSON.stringify(results, null, 1)}\n`, 'utf8');
      expect(results.missed).toEqual([]);
      expect(results.falseAlarms).toEqual([]);
    },
    1_800_000,
  );

  it.skipIf(RUN)('the published numbers belong to this set', () => {
    expect(existsSync(FILE)).toBe(true);
    const data = JSON.parse(readFileSync(FILE, 'utf8')) as FailureResults;
    expect(data.problems.map((one) => [one.id, one.problem, one.kind, one.want, one.of])).toEqual(FAILURE_SET.map((one) => [one.id, one.problem, one.kind, one.want, 2]));
    expect(data.clean).toHaveLength(FAILURES.length * ENGINES.length);
    for (const row of data.clean) expect(row.tests).toBe(VISIBLE_BENCHMARK.reduce((n, app) => n + app.behaviours.length * 2, 0));
    for (const why of Object.keys(data.whys)) expect(Object.values(WHYS).flat()).toContain(why);
  });
});
