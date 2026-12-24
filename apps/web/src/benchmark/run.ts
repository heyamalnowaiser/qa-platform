import { isCheck, runTest, type Locale, type TestCase } from '@qa/core';
import { buildTestCase, lexiconFromMap, stepSignature, understand } from '@qa/language';
import { HealingDriver } from '@qa/runner-web';
import { suggestScenarios } from '@qa/scenarios';
import { DEV_SENTENCES } from '../corpus/dev-sentences';
import { scoreSentences, summarise } from '../corpus/score';
import type { FreshScore, QualityMeasure, QualityResults } from '../pages';
import { profileById, shippedMap } from '../profiles';
import { exploreInJsdom, testDriver } from '../testing/apps';
import type { BenchmarkApp } from './visible';

const LOCALES: Locale[] = ['en', 'ar'];

/** Runs jobs a few at a time; jsdom runs spend most of their time waiting on timers. */
export async function pool<T, R>(items: readonly T[], size: number, work: (item: T) => Promise<R>): Promise<R[]> {
  const out = new Array<R>(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(size, items.length) }, async () => {
      while (next < items.length) {
        const index = next++;
        out[index] = await work(items[index] as T);
      }
    }),
  );
  return out;
}

export interface Built {
  id: string;
  locale: Locale;
  sentence: string;
  test: TestCase | null;
}

function build(appId: string, locale: Locale, id: string, sentence: string): Built {
  const profile = profileById(appId);
  const map = shippedMap(appId, locale);
  const u = understand(sentence, map ? { profile, lexicon: lexiconFromMap(map), locale } : { profile, locale });
  // An assumption is never accepted silently: a benchmark sentence must state its own checks.
  return { id, locale, sentence, test: u.ready && !u.needsConfirm && !u.assumption ? buildTestCase(u, profile) : null };
}

interface Outcome {
  result: string;
  healed: number;
  checksChanged: number;
}

async function execute(test: TestCase, variant: string, heal = false): Promise<Outcome> {
  const { driver, host } = testDriver(variant);
  try {
    const healing = heal ? new HealingDriver(driver) : null;
    const run = await runTest(test, healing ?? driver, { stepDelayMs: 0 });
    const heals = healing?.heals ?? [];
    const checkIds = new Set(test.steps.filter(isCheck).map((s) => s.id));
    return { result: run.verdict.result, healed: heals.length, checksChanged: heals.filter((h) => checkIds.has(h.stepId)).length };
  } finally {
    host.close();
  }
}

const percent = (part: number, whole: number): number => (whole === 0 ? 0 : Math.round((part / whole) * 1000) / 10);

function measure(id: string, unit: QualityMeasure['unit'], value: number, sample: number, failures: string[], target?: QualityMeasure['target']): QualityMeasure {
  const out: QualityMeasure = { id, unit, value, sample, failures };
  if (target) {
    out.target = target;
    out.met = target.op === 'at-least' ? value >= target.value : target.op === 'at-most' ? value <= target.value : target.op === 'below' ? value < target.value : value === target.value;
  }
  return out;
}

/** The benchmark is cut into parts so they can run on separate CPU cores; each part writes plain counts. */
export interface PartResult {
  appId: string;
  part: string;
  /**
   * explored: found by exploring's own checks (general rules, or what the app profile says about a flow).
   * compared: found only as a difference from the map of the same app with no bug switched on.
   */
  bugs: Array<{ id: string; critical: boolean; what: string; missedIn: Locale[]; explored: boolean; compared: boolean; suggested: boolean }>;
  /** What exploring reported on the app with no bug switched on: every one of these is a false alarm. */
  healthyFindings?: string[];
  correct?: { total: number; failures: string[] };
  harmless?: { total: number; ok: number; repairs: number; checksChanged: number; failures: string[] };
  coverage?: { total: number; covered: number; misses: string[] };
  suggestions?: { suggested: number; trusted: number };
}

const SIZE = 4;

export function behavioursOf(app: BenchmarkApp): Built[] {
  return LOCALES.flatMap((locale) => app.behaviours.map((b) => build(app.appId, locale, b.id, b[locale])));
}

function suggestedOf(app: BenchmarkApp): Built[] {
  const map = shippedMap(app.appId, 'en');
  return (map ? suggestScenarios(profileById(app.appId), map, 'en') : []).filter((s) => s.runnable).map((s) => build(app.appId, 'en', s.id, s.sentence));
}

/** Only tests that pass on the app with no bug are allowed to judge a bug. */
async function trusted(list: Built[]): Promise<{ results: string[]; usable: Built[] }> {
  const results = await pool(list, SIZE, async (b) => (b.test ? (await execute(b.test, 'bugs=none')).result : 'not-understood'));
  return { results, usable: list.filter((_, i) => results[i] === 'passed') };
}

/** Correct behaviours on the clean app, harmless UI changes, and scenario coverage for one app. */
export async function runGeneralPart(app: BenchmarkApp): Promise<PartResult> {
  const built = behavioursOf(app);
  const clean = await trusted(built);
  const correctFailures = built.flatMap((b, i) => (clean.results[i] === 'passed' ? [] : [`${app.appId} ${b.id} (${b.locale}): ${clean.results[i]} - ${b.sentence}`]));

  // Harmless UI changes: everything that passed must pass again; repairs are allowed, changed checks are not.
  const uiJobs = app.harmless.flatMap((change) => clean.usable.map((u) => ({ change, u })));
  const uiRuns = await pool(uiJobs, SIZE, (job) => execute(job.u.test as TestCase, `bugs=none&ui=${job.change.id}`, true));
  const harmless = { total: app.harmless.length, ok: 0, repairs: 0, checksChanged: 0, failures: [] as string[] };
  for (const change of app.harmless) {
    const mine = uiJobs.map((job, i) => ({ job, run: uiRuns[i] as Outcome })).filter((x) => x.job.change === change);
    const broken = mine.filter((x) => x.run.result !== 'passed');
    harmless.repairs += mine.reduce((sum, x) => sum + x.run.healed, 0);
    harmless.checksChanged += mine.reduce((sum, x) => sum + x.run.checksChanged, 0);
    if (broken.length === 0) harmless.ok++;
    else harmless.failures.push(`${app.appId} ${change.id} (${change.what}): ${broken.map((x) => `${x.job.u.id}/${x.job.u.locale}=${x.run.result}`).join(', ')}`);
  }

  // Suggested scenarios (English) against the reference list: same actions and at least one shared check.
  const suggested = suggestedOf(app);
  const actions = (test: TestCase): string => test.steps.filter((s) => !isCheck(s) && s.kind !== 'observe').map(stepSignature).join(' > ');
  const checks = (test: TestCase): string[] => test.steps.filter(isCheck).map(stepSignature);
  const coverage = { total: 0, covered: 0, misses: [] as string[] };
  for (const reference of built.filter((b) => b.locale === 'en')) {
    coverage.total++;
    const hit = reference.test && suggested.some((s) => s.test && actions(s.test) === actions(reference.test as TestCase) && checks(s.test).some((c) => checks(reference.test as TestCase).includes(c)));
    if (hit) coverage.covered++;
    else coverage.misses.push(`${app.appId} ${reference.id}: ${reference.sentence}`);
  }
  const suggestedClean = await trusted(suggested);
  return { appId: app.appId, part: 'general', bugs: [], correct: { total: built.length, failures: correctFailures }, harmless, coverage, suggestions: { suggested: suggested.length, trusted: suggestedClean.usable.length } };
}

/** A few seeded bugs, each switched on alone: written tests, suggested scenarios alone, and exploring alone. */
export async function runBugPart(app: BenchmarkApp, bugIds: readonly string[], part: string): Promise<PartResult> {
  const profile = profileById(app.appId);
  const bugs = app.bugs.filter((b) => bugIds.includes(b.id));
  const usable = (await trusted(behavioursOf(app))).usable;
  const suggested = (await trusted(suggestedOf(app))).usable;
  const keyOf = (f: { code: string; detail: string }): string => `${f.code}|${f.detail}`;
  // The app with no bug switched on is a legitimate known-good version of the same app: its findings are false alarms, and its map is the one to compare with.
  const healthy = await exploreInJsdom(profile, 'en', {}, 'bugs=none');
  const base = new Set(healthy.findings.map(keyOf));
  const out: PartResult = { appId: app.appId, part, bugs: [], healthyFindings: healthy.findings.map((f) => `${app.appId} [${f.basis}] ${f.code}: ${f.detail}`) };
  await pool(bugs, 3, async (b) => {
    const runs = await pool(usable, SIZE, async (u) => (await execute(u.test as TestCase, `bugs=${b.id}`)).result);
    const missedIn = LOCALES.filter((locale) => !usable.some((u, i) => u.locale === locale && runs[i] === 'failed'));
    const sRuns = await pool(suggested, SIZE, async (s) => (await execute(s.test as TestCase, `bugs=${b.id}`)).result);
    const findings = (await exploreInJsdom(profile, 'en', { knownGood: healthy.map }, `bugs=${b.id}`)).findings.filter((f) => !base.has(keyOf(f)));
    const own = findings.filter((f) => f.basis !== 'known-good');
    out.bugs.push({ id: b.id, critical: b.critical, what: b.what, missedIn, explored: own.length > 0, compared: own.length === 0 && findings.length > 0, suggested: sRuns.includes('failed') });
  });
  return out;
}

/** Puts the parts together with the language scores. Fails if a bug was not measured. */
export function mergeParts(apps: readonly BenchmarkApp[], parts: readonly PartResult[], fresh: ReadonlyArray<FreshScore & { failures: string[] }> = []): QualityResults {
  const newest = fresh[fresh.length - 1];
  const general = parts.filter((p) => p.part === 'general');
  const bugs = parts.flatMap((p) => p.bugs.map((b) => ({ ...b, appId: p.appId })));
  for (const app of apps) {
    if (!general.some((p) => p.appId === app.appId)) throw new Error(`No general part for ${app.appId}`);
    for (const b of app.bugs) if (bugs.filter((x) => x.appId === app.appId && x.id === b.id).length !== 1) throw new Error(`Bug ${app.appId} ${b.id} was not measured exactly once`);
  }
  const sum = (pick: (p: PartResult) => number): number => general.reduce((total, p) => total + pick(p), 0);
  const line = (b: (typeof bugs)[number]): string => `${b.appId} ${b.id}: ${b.what}`;
  const missed = bugs.filter((b) => b.missedIn.length > 0);
  const outcomes = scoreSentences(DEV_SENTENCES, 'dukkan');
  const ar = summarise(outcomes, 'ar');
  const en = summarise(outcomes, 'en');
  const sentenceFailures = (locale: Locale): string[] => outcomes.filter((o) => o.locale === locale && !o.pass).map((o) => `[${o.failure}] ${o.text}`);
  const correctTotal = sum((p) => p.correct?.total ?? 0);
  const correctFailures = general.flatMap((p) => p.correct?.failures ?? []);
  const harmlessTotal = sum((p) => p.harmless?.total ?? 0);
  const coverageTotal = sum((p) => p.coverage?.total ?? 0);
  const falseAlarms = [...new Set(parts.flatMap((p) => p.healthyFindings ?? []))].sort();
  return {
    generatedAt: new Date().toISOString(),
    apps: apps.map((a) => a.appId),
    totals: { bugs: bugs.length, correct: coverageTotal, harmless: harmlessTotal, sentences: { ar: ar.total, en: en.total } },
    measures: [
      measure('language-ar', 'percent', ar.rate, ar.total, sentenceFailures('ar'), { op: 'at-least', value: 95 }),
      measure('language-en', 'percent', en.rate, en.total, sentenceFailures('en'), { op: 'at-least', value: 95 }),
      ...(newest
        ? [
            measure('fresh-handled', 'percent', newest.rate, newest.total, newest.failures, { op: 'at-least', value: 95 }),
            measure('fresh-misread-ran', 'count', newest.misreadRan, newest.total, [], { op: 'exactly', value: 0 }),
          ]
        : []),
      measure('language-misread', 'count', ar.misread + en.misread, ar.total + en.total, outcomes.filter((o) => o.failure === 'misread').map((o) => o.text), { op: 'exactly', value: 0 }),
      measure('critical-missed', 'count', missed.filter((b) => b.critical).length, bugs.filter((b) => b.critical).length, missed.filter((b) => b.critical).map((b) => `${line(b)} (${b.missedIn.join(', ')})`), { op: 'exactly', value: 0 }),
      measure('bugs-missed', 'percent', percent(missed.length, bugs.length), bugs.length, missed.map((b) => `${line(b)} (${b.missedIn.join(', ')})`), { op: 'below', value: 3 }),
      measure('correct-failed', 'percent', percent(correctFailures.length, correctTotal), correctTotal, correctFailures, { op: 'below', value: 3 }),
      measure('harmless-healed', 'percent', percent(sum((p) => p.harmless?.ok ?? 0), harmlessTotal), harmlessTotal, general.flatMap((p) => p.harmless?.failures ?? []), { op: 'at-least', value: 90 }),
      measure('harmless-repairs', 'count', sum((p) => p.harmless?.repairs ?? 0), harmlessTotal, []),
      measure('harmless-checks-changed', 'count', sum((p) => p.harmless?.checksChanged ?? 0), harmlessTotal, [], { op: 'exactly', value: 0 }),
      measure('explore-found', 'percent', percent(bugs.filter((b) => b.explored).length, bugs.length), bugs.length, bugs.filter((b) => !b.explored).map((b) => `${line(b)}${b.compared ? ' (seen only by comparing with the healthy app)' : ''}`), { op: 'at-least', value: 70 }),
      measure('explore-found-compared', 'percent', percent(bugs.filter((b) => b.explored || b.compared).length, bugs.length), bugs.length, bugs.filter((b) => !b.explored && !b.compared).map(line)),
      measure('explore-false-alarms', 'count', falseAlarms.length, apps.length, falseAlarms),
      measure('scenario-coverage', 'percent', percent(sum((p) => p.coverage?.covered ?? 0), coverageTotal), coverageTotal, general.flatMap((p) => p.coverage?.misses ?? []), { op: 'at-least', value: 90 }),
      measure('suggestions-found', 'percent', percent(bugs.filter((b) => b.suggested).length, bugs.length), bugs.length, bugs.filter((b) => !b.suggested).map(line)),
    ],
    fresh: fresh.map((f) => ({ set: f.set, total: f.total, understood: f.understood, askedRight: f.askedRight, askedNeedlessly: f.askedNeedlessly, wrongNotRun: f.wrongNotRun, misreadRan: f.misreadRan, rate: f.rate })),
  };
}
