import { cpSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { chromium, type Browser } from '@playwright/test';
import type { TestCase } from '@qa/core';
import { PERSONAS, tryPersona, WAYS, WAYS_OF, type MomentOutcome, type Persona, type PersonaReport, type UndecidedWhy, type Way } from '@qa/personas';
import { PlaywrightDriver } from '@qa/runner-playwright';
import { DomDriver } from '@qa/runner-web';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { behavioursOf, pool } from '../../apps/web/src/benchmark/run';
import { VISIBLE_BENCHMARK } from '../../apps/web/src/benchmark/visible';
import { PERSONA_SET, personaTest, type PersonaCase } from '../../apps/web/src/persona-set/cases';
import { DEMO_MOUNTS } from '../../apps/web/src/testing/apps';
import { JsdomHost } from '../../apps/web/src/testing/jsdom-host';
import { serveFolder } from './static';

/**
 * The tester personalities, measured in both engines, with the demo apps answering as slowly as they do for
 * a person (120 ms): with a faster app there would be nothing to be impatient about.
 *
 *  problems  every seeded problem, in both languages: does the ordinary run pass, and what does the personality say
 *  clean     the 40 behaviours of the visible benchmark in both languages, on the apps without any bug: whatever is
 *            called a bug or an advice there is a false alarm
 *
 * `npm run benchmark:personas` measures and rewrites the published file, whatever the numbers are.
 * PERSONA_PART=problems leaves the clean apps out; PERSONA_FILE writes somewhere else.
 */
const ROOT = resolve(import.meta.dirname, '..', '..');
const FILE = resolve(ROOT, 'apps/web/public/quality/personas.json');
const RUN = process.env.RUN_BENCHMARK === 'personas';
const TIMING = { pollMs: 20, timeoutMs: 1500, settleMs: 300, confirmMs: 700, quietMs: 100, calmMs: 400 };
type EngineName = 'lab' | 'local';

export interface PersonaResults {
  generatedAt: string;
  browser: string;
  problems: Array<{ id: string; app: string; problem: string; what: string; persona: Persona; want: string; localOnly: boolean; ordinaryPassed: number; found: Record<EngineName, number | null>; of: number }>;
  /** What was said instead, for every problem that was not found. */
  missed: string[];
  clean: Array<{ persona: Persona; engine: EngineName; tests: number; moments: number; fine: number; bugs: number; undecided: number; advice: number }>;
  undecided: Record<Persona, Partial<Record<UndecidedWhy, number>>>;
  falseAlarms: string[];
  /** Moments tried on the clean apps, by way. */
  ways: Partial<Record<Way, Record<MomentOutcome, number>>>;
}

const withQuery = (path: string, extra: string): string => path.replace(/\?([^#]*)/, (_all, query: string) => `?${query}&${extra}`);
const variantOf = (test: TestCase, extra: string): TestCase => ({ ...test, startPath: withQuery(test.startPath, extra), steps: test.steps.map((step) => (step.kind === 'open' ? { ...step, path: withQuery(step.path, extra) } : step)) });
const said = (report: PersonaReport): string => [report.why ?? '', ...report.moments.map((one) => `${one.way}@${one.stepId}:${one.outcome}${one.why ? `(${one.why})` : ''}${one.fact ? `[${one.fact.code}]` : ''}${one.saw && one.outcome !== 'fine' ? ` ${one.saw.note.code} ${JSON.stringify(one.saw.note.params)}` : ''}`), ...report.advice.map((one) => `advice ${one.code}@${one.stepId}`)].filter(Boolean).join('; ');
const finds = (one: PersonaCase, report: PersonaReport): boolean => (one.want === 'bug' ? report.moments.some((moment) => moment.outcome === 'bug' && moment.way === one.way) : report.advice.some((advice) => advice.code === one.want));

describe('tester personalities, measured', () => {
  let browser: Browser | null = null;
  let site: Awaited<ReturnType<typeof serveFolder>> | null = null;
  let agentSource = '';
  let copy = '';
  beforeAll(async () => {
    if (!RUN) return;
    copy = mkdtempSync(join(tmpdir(), 'qa-personas-'));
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

  const onLab = async (test: TestCase, bugs: string, persona: Persona): Promise<PersonaReport> => {
    const host = new JsdomHost(DEMO_MOUNTS, `bugs=${bugs}`);
    try {
      return (await tryPersona(test, new DomDriver(host, { useLayout: false, ...TIMING }), persona)) as PersonaReport;
    } finally {
      host.close();
    }
  };
  const onLocal = async (test: TestCase, bugs: string, persona: Persona): Promise<PersonaReport> => {
    if (!browser || !site) throw new Error('not started');
    const chrome = browser;
    const driver = new PlaywrightDriver({ baseUrl: `${site.origin}/qa-platform/`, agentSource, newContext: () => chrome.newContext({ viewport: { width: 1280, height: 800 } }), sendNothing: 'try', screenshots: false, ...TIMING });
    try {
      return (await tryPersona(variantOf(test, `bugs=${bugs}`), driver, persona)) as PersonaReport;
    } finally {
      await driver.close();
    }
  };

  it.runIf(RUN)(
    'in both engines, and writes the real numbers',
    async () => {
      const only = process.env.PERSONA_PART;
      const cases = PERSONA_SET.flatMap((one) => (['en', 'ar'] as const).map((locale) => ({ one, locale, test: personaTest(one, locale) })));
      const behaviours = only === 'problems' ? [] : VISIBLE_BENCHMARK.flatMap((app) => behavioursOf(app).flatMap((b) => (b.test ? [{ name: `${app.appId} ${b.id}/${b.locale}`, test: b.test }] : [])));
      const labCases = cases.filter(({ one }) => !one.localOnly);
      const cleanJobs = (personas: readonly Persona[]) => personas.flatMap((persona) => behaviours.map((b) => ({ ...b, persona })));
      const labClean = cleanJobs(['new', 'impatient']);
      const localClean = cleanJobs(PERSONAS);
      const labJobs = [...labCases.map((c) => () => onLab(c.test, c.one.problem, c.one.persona)), ...labClean.map((c) => () => onLab(c.test, 'none', c.persona))];
      const localJobs = [...cases.map((c) => () => onLocal(c.test, c.one.problem, c.one.persona)), ...localClean.map((c) => () => onLocal(c.test, 'none', c.persona))];
      // Shared out over several programs (scripts/measure-parts.mjs): many runs in one slow each other down, and then
      // a quick press is not quick any more. One engine after the other, for the same reason.
      const raw = process.env.MEASURE_RAW;
      const [part = 0, parts = 1] = (process.env.MEASURE_SHARD ?? '0/1').split('/').map(Number);
      const mine = async (jobs: Array<() => Promise<PersonaReport>>, side: number): Promise<Array<PersonaReport | null>> => pool(jobs, side, async (job) => (jobs.indexOf(job) % parts === part ? job() : null));
      let labSaid: PersonaReport[];
      let localSaid: PersonaReport[];
      if (raw && !process.env.MEASURE_SHARD) {
        const all = readdirSync(raw).filter((name) => /^\d+\.json$/.test(name)).map((name) => JSON.parse(readFileSync(join(raw, name), 'utf8')) as Array<Array<PersonaReport | null>>);
        const joined = (which: number, count: number): PersonaReport[] => Array.from({ length: count }, (_, i) => all.map((one) => one[which]?.[i]).find((one) => one) as PersonaReport);
        [labSaid, localSaid] = [joined(0, labJobs.length), joined(1, localJobs.length)];
        expect([...labSaid, ...localSaid].every((one) => one)).toBe(true);
      } else {
        // One run of each engine is thrown away: the first one of a program is slow, and the second of two quick presses then comes after the answer.
        await labJobs[0]?.();
        const lab = await mine(labJobs, 4);
        await localJobs[0]?.();
        const local = await mine(localJobs, 2);
        if (raw) return writeFileSync(join(raw, `${part}.json`), JSON.stringify([lab, local]), 'utf8');
        [labSaid, localSaid] = [lab as PersonaReport[], local as PersonaReport[]];
      }

      const results: PersonaResults = { generatedAt: new Date().toISOString(), browser: `Chromium ${browser?.version() ?? ''}`.trim(), problems: [], missed: [], clean: [], undecided: { new: {}, impatient: {}, keyboard: {} }, falseAlarms: [], ways: {} };
      for (const one of PERSONA_SET) {
        const mine = <T extends { one: PersonaCase }>(list: readonly T[], reports: readonly PersonaReport[]): Array<{ c: T; report: PersonaReport }> => list.flatMap((c, i) => (c.one === one ? [{ c, report: reports[i] as PersonaReport }] : []));
        const lab = mine(labCases, labSaid);
        const local = mine(cases, localSaid);
        for (const [engine, runs] of [['lab', lab], ['local', local]] as const) for (const { c, report } of runs) if (!finds(one, report)) results.missed.push(`${one.id} ${one.appId} ${one.problem}/${c.locale} (${engine}): ${said(report)}`);
        results.problems.push({ id: one.id, app: one.appId, problem: one.problem, what: one.what, persona: one.persona, want: one.want, localOnly: one.localOnly === true, ordinaryPassed: local.filter(({ report }) => report.why !== 'not-passing').length, found: { lab: one.localOnly ? null : lab.filter(({ report }) => finds(one, report)).length, local: local.filter(({ report }) => finds(one, report)).length }, of: local.length });
      }
      const log: string[] = [];
      const tally = (engine: EngineName, jobs: ReadonlyArray<{ name: string; persona: Persona }>, reports: readonly PersonaReport[]): void => {
        for (const persona of PERSONAS) {
          const mine = jobs.flatMap((job, i) => (job.persona === persona ? [{ job, report: reports[i] as PersonaReport }] : []));
          if (mine.length === 0) continue;
          const moments = mine.flatMap(({ report }) => report.moments);
          const count = (outcome: MomentOutcome): number => moments.filter((one) => one.outcome === outcome).length;
          results.clean.push({ persona, engine, tests: mine.length, moments: moments.length, fine: count('fine'), bugs: count('bug'), undecided: count('undecided'), advice: mine.reduce((n, { report }) => n + report.advice.length, 0) });
          for (const one of moments) {
            const row = (results.ways[one.way] ??= { fine: 0, bug: 0, undecided: 0 });
            row[one.outcome]++;
            if (one.why) results.undecided[persona][one.why] = (results.undecided[persona][one.why] ?? 0) + 1;
          }
          for (const { job, report } of mine) if (report.why === 'not-passing' || report.advice.length > 0 || report.moments.some((one) => one.outcome === 'bug')) results.falseAlarms.push(`${job.name} as ${persona} (${engine}): ${said(report)}`);
          for (const { job, report } of mine) if (report.moments.some((one) => one.outcome === 'undecided')) log.push(`${job.name} as ${persona} (${engine}): ${said(report)}`);
        }
      };
      tally('lab', labClean, labSaid.slice(labCases.length));
      tally('local', localClean, localSaid.slice(cases.length));
      if (process.env.PERSONA_LOG) writeFileSync(process.env.PERSONA_LOG, log.join('\n'), 'utf8');
      if (only && !process.env.PERSONA_FILE) return console.log(JSON.stringify(results, null, 1));
      writeFileSync(process.env.PERSONA_FILE ?? FILE, `${JSON.stringify(results, null, 1)}\n`, 'utf8');
      expect(results.missed).toEqual([]);
      expect(results.falseAlarms).toEqual([]);
    },
    1_800_000,
  );

  it.skipIf(RUN)('the published numbers belong to this set', () => {
    expect(existsSync(FILE)).toBe(true);
    const data = JSON.parse(readFileSync(FILE, 'utf8')) as PersonaResults;
    expect(data.problems.map((one) => [one.id, one.problem, one.persona, one.of])).toEqual(PERSONA_SET.map((one) => [one.id, one.problem, one.persona, 2]));
    for (const row of data.clean) expect(row.tests).toBe(VISIBLE_BENCHMARK.reduce((n, app) => n + app.behaviours.length * 2, 0));
    for (const way of Object.keys(data.ways)) expect(WAYS).toContain(way);
    expect(Object.keys(data.undecided)).toEqual(Object.keys(WAYS_OF));
  });
});
