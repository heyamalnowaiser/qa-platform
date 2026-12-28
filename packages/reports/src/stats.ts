import type { Result } from '@qa/core';
import { runCounts, lastSessions, sessionResult, speaksFor, standingOf, type Feature, type ManualCase, type Requirement, type SavedRun, type SavedTest, type Workspace } from '@qa/workspace';

/**
 * Coverage, trends and flakiness, counted from runs that are really stored. Where there is too little
 * to say something, the answer is "not enough", with the number that was there.
 */

/** Below this many runs a trend or a "steady" would be a guess. */
export const ENOUGH_RUNS = 5;

export type Tally = Record<Result | 'none', number>;
const noTally = (): Tally => ({ passed: 0, failed: 0, inconclusive: 0, blocked: 0, none: 0 });

/**
 * passed: everything that covers it passed. failed: something failed. unclear: something is blocked or undecided.
 * partly: some passed, the rest never ran. not-run: covered, but nothing has run. nothing: nothing covers it.
 */
export type CoverState = 'passed' | 'failed' | 'unclear' | 'partly' | 'not-run' | 'nothing';

export interface CoverRow {
  /** From recorded evidence. */
  machine: Tally;
  /** A person's word. Never added to the machine's. */
  person: Tally;
  tests: SavedTest[];
  cases: ManualCase[];
  state: CoverState;
}
export interface FeatureCover extends CoverRow {
  feature: Feature;
  requirements: Array<CoverRow & { requirement: Requirement }>;
}
export interface Coverage {
  features: FeatureCover[];
  requirements: { total: number; covered: number; passed: number };
  /** Tests and cases that no feature was named for. */
  unlinked: { tests: number; cases: number };
}

function stateOf(machine: Tally, person: Tally): CoverState {
  const sum = (key: keyof Tally): number => machine[key] + person[key];
  const passed = sum('passed');
  const none = sum('none');
  if (sum('failed') > 0) return 'failed';
  if (sum('blocked') + sum('inconclusive') > 0) return 'unclear';
  if (passed > 0) return none > 0 ? 'partly' : 'passed';
  return none > 0 ? 'not-run' : 'nothing';
}

export function coverageOf(ws: Workspace, appId: string): Coverage {
  const tests = ws.tests.filter((test) => test.appId === appId && test.type === 'automation');
  const cases = ws.cases.filter((one) => one.appId === appId);
  const last = lastSessions(ws.sessions);
  const row = (mine: SavedTest[], byHand: ManualCase[]): CoverRow => {
    const machine = noTally();
    const person = noTally();
    for (const test of mine) {
      const is = standingOf(test);
      machine[is === null || is === 'changed' ? 'none' : is]++;
    }
    for (const one of byHand) {
      const session = last.get(one.id);
      person[session ? sessionResult(session) : 'none']++;
    }
    return { machine, person, tests: mine, cases: byHand, state: stateOf(machine, person) };
  };
  const features = ws.features
    .filter((feature) => feature.appId === appId)
    .map((feature): FeatureCover => {
      const mine = tests.filter((test) => test.featureId === feature.id);
      const byHand = cases.filter((one) => one.featureId === feature.id);
      return { feature, ...row(mine, byHand), requirements: feature.requirements.map((requirement) => ({ requirement, ...row(mine.filter((test) => test.requirementIds?.includes(requirement.id)), byHand.filter((one) => one.requirementIds.includes(requirement.id))) })) };
    });
  const all = features.flatMap((feature) => feature.requirements);
  const known = new Set(features.map((one) => one.feature.id));
  return {
    features,
    requirements: { total: all.length, covered: all.filter((one) => one.state !== 'nothing').length, passed: all.filter((one) => one.state === 'passed').length },
    unlinked: { tests: tests.filter((test) => !test.featureId || !known.has(test.featureId)).length, cases: cases.filter((one) => !one.featureId || !known.has(one.featureId)).length },
  };
}

export interface TrendDay extends Record<Result, number> {
  /** The day where the person is, as 2026-12-26. */
  day: string;
  runs: number;
}
export interface Trend {
  runs: number;
  days: TrendDay[];
  /** False when there are fewer than ENOUGH_RUNS runs or they are all from one day: numbers are shown, no direction is claimed. */
  enough: boolean;
}

const two = (n: number): string => String(n).padStart(2, '0');
export const dayOf = (at: number): string => {
  const date = new Date(at);
  return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;
};

/** Runs that carry what is needed; old or imported work may hold something else. */
const sound = (runs: readonly SavedRun[]): SavedRun[] => runs.filter((run) => Number.isFinite(run?.at) && run.at > 0 && ['passed', 'failed', 'inconclusive', 'blocked'].includes(run.result));

export function trendOf(ws: Workspace, appId: string, most = 14): Trend {
  const days = new Map<string, TrendDay>();
  let runs = 0;
  for (const test of ws.tests) {
    if (test.appId !== appId) continue;
    for (const run of sound(test.history)) {
      const day = dayOf(run.at);
      const row = days.get(day) ?? { day, runs: 0, passed: 0, failed: 0, inconclusive: 0, blocked: 0 };
      row[runCounts(test, run)]++;
      row.runs++;
      runs++;
      days.set(day, row);
    }
  }
  const list = [...days.values()].sort((a, b) => (a.day < b.day ? -1 : 1));
  return { runs, days: list.slice(-most), enough: runs >= ENOUGH_RUNS && list.length >= 2 };
}

export interface Steadiness {
  test: SavedTest;
  runs: number;
  /** How often one run answered differently from the one before it. */
  changes: number;
  /** Runs whose own two attempts disagreed. */
  disagreed: number;
  state: 'not-enough' | 'steady' | 'changes';
}

/** Per saved test, from the runs of the test as it is now. A changed answer is a fact; whether the test or the app is to blame is not known from here. */
export function steadinessOf(ws: Workspace, appId: string): Steadiness[] {
  return ws.tests
    .filter((test) => test.appId === appId && test.type === 'automation')
    .map((test) => {
      const runs = sound(test.history).filter((run) => speaksFor(test, run) !== 'no');
      const changes = runs.filter((run, index) => index > 0 && run.result !== runs[index - 1]?.result).length;
      const disagreed = runs.filter((run) => run.reason === 'attempts-disagree').length;
      return { test, runs: runs.length, changes, disagreed, state: runs.length < ENOUGH_RUNS ? ('not-enough' as const) : changes + disagreed > 0 ? ('changes' as const) : ('steady' as const) };
    })
    .sort((a, b) => b.changes + b.disagreed - (a.changes + a.disagreed) || b.runs - a.runs);
}
