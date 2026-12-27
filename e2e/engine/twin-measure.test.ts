import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { chromium, type Browser } from '@playwright/test';
import type { TestCase } from '@qa/core';
import { PlaywrightDriver } from '@qa/runner-playwright';
import { DIFFERENCES, tryTwins, type DifferenceKind, type TwinReport } from '@qa/twins';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { behavioursOf, pool } from '../../apps/web/src/benchmark/run';
import { VISIBLE_BENCHMARK } from '../../apps/web/src/benchmark/visible';
import { findsTwin, TWIN_SET, twinTest } from '../../apps/web/src/twin-set/cases';
import { serveFolder } from './static';

/**
 * Twin runs, measured in a real browser, because half of what they look for is layout.
 *
 *  differences  every seeded difference, started in each language in which the ordinary run cannot see it
 *  clean        the 40 behaviours of the visible benchmark in both languages, on the apps without any bug: whatever
 *               is reported there is a false alarm
 *
 * `npm run benchmark:twins` measures and rewrites the published file, whatever the numbers are. TWIN_FILE writes elsewhere.
 */
const ROOT = resolve(import.meta.dirname, '..', '..');
const FILE = resolve(ROOT, 'apps/web/public/quality/twins.json');
const RUN = process.env.RUN_BENCHMARK === 'twins';

export interface TwinResults {
  generatedAt: string;
  browser: string;
  cases: Array<{ id: string; app: string; problem: string; what: string; want: DifferenceKind; in: 'en' | 'ar'; ordinaryPassed: number; found: number; of: number }>;
  missed: string[];
  /** Differences reported beside the seeded one, on the same page. */
  extra: string[];
  clean: { tests: number; compared: number; screens: number; texts: number; alarms: number; unsure: number; open: number; steps: number };
  falseAlarms: string[];
}

const withQuery = (path: string, extra: string): string => path.replace(/\?([^#]*)/, (_all, query: string) => `?${query}&${extra}`);
const variantOf = (test: TestCase, extra: string): TestCase => ({ ...test, startPath: withQuery(test.startPath, extra), steps: test.steps.map((step) => (step.kind === 'open' ? { ...step, path: withQuery(step.path, extra) } : step)) });
const said = (report: TwinReport): string => [report.why ? `${report.why} ${JSON.stringify(report.first)}` : `twin ${report.twin?.result}/${report.twin?.reason}`, ...report.differences.map((one) => `${one.kind} in ${one.in} at ${one.stepId ?? 'start'}: "${one.text}" / "${one.other ?? ''}"`), ...report.open.map((one) => `${one.stepId} ${one.why}`)].join('; ');

describe('twin runs, measured', () => {
  let browser: Browser | null = null;
  let site: Awaited<ReturnType<typeof serveFolder>> | null = null;
  let agentSource = '';
  beforeAll(async () => {
    if (!RUN) return;
    agentSource = readFileSync(resolve(ROOT, 'apps/local/dist/page-agent.js'), 'utf8');
    site = await serveFolder(resolve(ROOT, 'apps/web/dist'), '/qa-platform/');
    browser = await chromium.launch({ headless: true });
  }, 60_000);
  afterAll(async () => {
    await browser?.close();
    await site?.close();
  }, 60_000);

  const on = async (test: TestCase, bugs: string): Promise<TwinReport> => {
    if (!browser || !site) throw new Error('not started');
    const chrome = browser;
    const driver = new PlaywrightDriver({ baseUrl: `${site.origin}/qa-platform/`, agentSource, newContext: () => chrome.newContext({ viewport: { width: 1280, height: 800 } }), sendNothing: 'try', screenshots: false });
    try {
      return (await tryTwins(variantOf(test, `bugs=${bugs}`), driver)) as TwinReport;
    } finally {
      await driver.close();
    }
  };

  it.runIf(RUN)(
    'and writes the real numbers',
    async () => {
      const cases = TWIN_SET.flatMap((one) => one.from.map((locale) => ({ one, locale, test: twinTest(one, locale) })));
      const clean = VISIBLE_BENCHMARK.flatMap((app) => behavioursOf(app).flatMap((b) => (b.test ? [{ name: `${app.appId} ${b.id}/${b.locale}`, test: b.test }] : [])));
      const reports = await pool([...cases.map((c) => () => on(c.test, c.one.problem)), ...clean.map((c) => () => on(c.test, 'none'))], 4, (job) => job());
      const of = clean.map((c, i) => ({ c, report: reports[cases.length + i] as TwinReport }));
      const sum = (pick: (report: TwinReport) => number): number => of.reduce((n, { report }) => n + pick(report), 0);
      const results: TwinResults = {
        generatedAt: new Date().toISOString(), browser: `Chromium ${browser?.version() ?? ''}`.trim(), cases: [], missed: [], extra: [],
        clean: { tests: of.length, compared: of.filter(({ report }) => !report.why).length, screens: sum((r) => r.screens), texts: sum((r) => r.texts), alarms: of.filter(({ report }) => report.differences.length > 0).length, unsure: sum((r) => r.unsure), open: sum((r) => r.open.length), steps: of.reduce((n, { c }) => n + c.test.steps.length, 0) },
        falseAlarms: of.filter(({ report }) => report.why || report.differences.length > 0).map(({ c, report }) => `${c.name}: ${said(report)}`),
      };
      for (const one of TWIN_SET) {
        const mine = cases.flatMap((c, i) => (c.one === one ? [{ c, report: reports[i] as TwinReport }] : []));
        results.cases.push({ id: one.id, app: one.appId, problem: one.problem, what: one.what, want: one.want, in: one.in, ordinaryPassed: mine.filter(({ report }) => report.first?.result === 'passed').length, found: mine.filter(({ report }) => findsTwin(one, report)).length, of: mine.length });
        for (const { c, report } of mine) {
          if (!findsTwin(one, report)) results.missed.push(`${one.id}/${c.locale}: ${said(report)}`);
          for (const each of report.differences) if (!findsTwin(one, { ...report, differences: [each] })) results.extra.push(`${one.id}/${c.locale}: ${each.kind} in ${each.in}: "${each.text}" / "${each.other ?? ''}"`);
        }
      }
      writeFileSync(process.env.TWIN_FILE ? resolve(ROOT, process.env.TWIN_FILE) : FILE, `${JSON.stringify(results, null, 1)}\n`, 'utf8');
    },
    1_200_000,
  );

  it.skipIf(RUN)('the published numbers belong to this set', () => {
    expect(existsSync(FILE)).toBe(true);
    const data = JSON.parse(readFileSync(FILE, 'utf8')) as TwinResults;
    expect(data.cases.map((one) => [one.id, one.problem, one.want, one.in, one.of])).toEqual(TWIN_SET.map((one) => [one.id, one.problem, one.want, one.in, one.from.length]));
    expect(data.clean.tests).toBe(VISIBLE_BENCHMARK.reduce((n, app) => n + app.behaviours.length * 2, 0));
    for (const one of data.cases) expect(DIFFERENCES).toContain(one.want);
  });
});
