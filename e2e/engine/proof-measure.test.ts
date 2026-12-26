import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { chromium, type Browser } from '@playwright/test';
import type { TestCase } from '@qa/core';
import { proveTest, type Proof, type ProofOutcome } from '@qa/proof';
import { PlaywrightDriver } from '@qa/runner-playwright';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { behavioursOf, pool } from '../../apps/web/src/benchmark/run';
import { VISIBLE_BENCHMARK } from '../../apps/web/src/benchmark/visible';
import { PROOF_SET, proofTests } from '../../apps/web/src/proof-set/cases';
import { FAST, testDriver } from '../../apps/web/src/testing/apps';
import { serveFolder } from './static';

/**
 * "Prove it can fail", measured. On the proof set, whose right answers are known, in both engines;
 * and on the benchmark's 40 behaviours in both languages, only to see what it says about them: nobody
 * marked those beforehand as strong or weak, so there is no right or wrong to count there.
 *
 * `npm run benchmark:proof` measures and rewrites the published file, whatever the numbers are.
 */
const ROOT = resolve(import.meta.dirname, '..', '..');
const FILE = resolve(ROOT, 'apps/web/public/quality/proof.json');
const RUN = process.env.RUN_BENCHMARK === 'proof';
const TIMING = { pollMs: 10, timeoutMs: FAST.timeoutMs, settleMs: FAST.settleMs, confirmMs: FAST.confirmMs, quietMs: FAST.clickQuietMs };
const ANSWERS: readonly ProofOutcome[] = ['proven', 'weak', 'not-proven'];

interface Row {
  /** The known answer. */
  known: ProofOutcome;
  cases: number;
  /** What the feature said, by engine. */
  lab: Record<ProofOutcome, number>;
  local: Record<ProofOutcome, number>;
}
export interface ProofResults {
  generatedAt: string;
  browser: string;
  set: Row[];
  /** Cases whose answer was not the known one. */
  wrong: string[];
  /** Every single fault, in the proof set and the behaviours, by engine: how it ended. */
  faults: Record<'lab' | 'local', Record<'caught' | 'missed' | 'unclear', number>>;
  behaviours: { tests: number; lab: Record<ProofOutcome, number>; local: Record<ProofOutcome, number>; weak: string[]; notProven: string[] };
  /** Tests the two engines answered differently. */
  differ: string[];
}

const none = (): Record<ProofOutcome, number> => ({ proven: 0, weak: 0, 'not-proven': 0 });
const withQuery = (path: string, extra: string): string => path.replace(/\?([^#]*)/, (_all, query: string) => `?${query}&${extra}`);
const variantOf = (test: TestCase, extra: string): TestCase => ({ ...test, startPath: withQuery(test.startPath, extra), steps: test.steps.map((step) => (step.kind === 'open' ? { ...step, path: withQuery(step.path, extra) } : step)) });

describe('prove it can fail, measured', () => {
  let browser: Browser | null = null;
  let site: Awaited<ReturnType<typeof serveFolder>> | null = null;
  let agentSource = '';
  let copy = '';
  beforeAll(async () => {
    if (!RUN) return;
    copy = mkdtempSync(join(tmpdir(), 'qa-proof-'));
    cpSync(resolve(ROOT, 'apps/web/dist'), copy, { recursive: true });
    agentSource = readFileSync(resolve(ROOT, 'apps/local/dist/page-agent.js'), 'utf8');
    site = await serveFolder(copy, '/qa-platform/');
    browser = await chromium.launch({ headless: true });
  }, 60_000);
  afterAll(async () => {
    await browser?.close();
    await site?.close();
    if (copy) rmSync(copy, { recursive: true, force: true });
  });

  const onLab = async (test: TestCase): Promise<Proof> => {
    const { driver, host } = testDriver('bugs=none');
    try {
      return (await proveTest(test, driver)) as Proof;
    } finally {
      host.close();
    }
  };
  const onLocal = async (test: TestCase): Promise<Proof> => {
    if (!browser || !site) throw new Error('not started');
    const chrome = browser;
    const driver = new PlaywrightDriver({ baseUrl: `${site.origin}/qa-platform/`, agentSource, newContext: () => chrome.newContext(), writes: 'allow', screenshots: false, faults: true, ...TIMING });
    try {
      return (await proveTest(variantOf(test, `latency=${FAST.latencyMs}&bugs=none`), driver)) as Proof;
    } finally {
      await driver.close();
    }
  };

  it.runIf(RUN)(
    'in both engines, and writes the real numbers',
    async () => {
      const known = proofTests().map(({ one, locale, test }) => ({ name: `${one.id}/${locale}`, known: one.expect, test }));
      const seen = VISIBLE_BENCHMARK.flatMap((app) => behavioursOf(app).flatMap((b) => (b.test ? [{ name: `${app.appId} ${b.id}/${b.locale}`, known: null, test: b.test }] : [])));
      const all = [...known, ...seen];
      const lab = await pool(all, 6, (one) => onLab(one.test));
      const local = await pool(all, 6, (one) => onLocal(one.test));

      const results: ProofResults = {
        generatedAt: new Date().toISOString(),
        browser: `Chromium ${browser?.version() ?? ''}`.trim(),
        set: ANSWERS.map((answer) => ({ known: answer, cases: known.filter((one) => one.known === answer).length, lab: none(), local: none() })),
        wrong: [],
        faults: { lab: { caught: 0, missed: 0, unclear: 0 }, local: { caught: 0, missed: 0, unclear: 0 } },
        behaviours: { tests: seen.length, lab: none(), local: none(), weak: [], notProven: [] },
        differ: [],
      };
      all.forEach((one, i) => {
        const said = { lab: lab[i] as Proof, local: local[i] as Proof };
        if (said.lab.outcome !== said.local.outcome) results.differ.push(`${one.name}: Lab ${said.lab.outcome}, local ${said.local.outcome}`);
        for (const engine of ['lab', 'local'] as const) {
          for (const fault of said[engine].faults) results.faults[engine][fault.outcome]++;
          const { outcome } = said[engine];
          if (one.known === null) results.behaviours[engine][outcome]++;
          else {
            const row = results.set.find((entry) => entry.known === one.known);
            if (row) row[engine][outcome]++;
            if (outcome !== one.known) results.wrong.push(`${one.name} (${engine}): ${outcome} instead of ${one.known}`);
          }
        }
        const why = said.lab.faults.map((f) => `${f.kind} at ${f.stepId}: ${f.outcome}${f.why ? ` (${f.why})` : ''}`).join('; ');
        if (one.known === null && said.lab.outcome === 'weak') results.behaviours.weak.push(`${one.name}: ${why}`);
        if (one.known === null && said.lab.outcome === 'not-proven') results.behaviours.notProven.push(`${one.name}: ${said.lab.why ?? ''} ${why}`);
      });
      writeFileSync(FILE, `${JSON.stringify(results, null, 1)}\n`, 'utf8');
      expect(results.wrong).toEqual([]);
    },
    1_200_000,
  );

  it.skipIf(RUN)('the published numbers belong to this proof set', () => {
    expect(existsSync(FILE)).toBe(true);
    const data = JSON.parse(readFileSync(FILE, 'utf8')) as ProofResults;
    for (const answer of ANSWERS) {
      const row = data.set.find((entry) => entry.known === answer);
      expect(row?.cases).toBe(PROOF_SET.filter((one) => one.expect === answer).length * 2);
      for (const engine of ['lab', 'local'] as const) expect(ANSWERS.reduce((n, said) => n + (row?.[engine][said] ?? 0), 0)).toBe(row?.cases);
    }
    expect(data.behaviours.tests).toBe(VISIBLE_BENCHMARK.reduce((n, app) => n + app.behaviours.length * 2, 0));
  });
});
