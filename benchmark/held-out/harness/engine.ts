import { isCheck, runTest, type Driver, type Locale, type RunResult, type TestCase } from '@qa/core';
import { explore, type Finding } from '@qa/explorer';
import { HealingDriver, type Heal } from '@qa/runner-web';
import { profileById } from '../../../apps/web/src/profiles';
import { FAST } from '../../../apps/web/src/testing/apps';
import type { Mutation } from './mutate';
import { LOCALES, SEEDED, SEEDED_RENAMES, changes, driverFor, faults, tests, toTestCase, type AppId, type HeldTest } from './set';

export interface Job {
  kind: 'clean' | 'bug' | 'harmless' | 'trap';
  app: AppId;
  /** The bug, fault or change that is on. */
  id: string;
  test: string;
  locale: Locale;
  query: string;
  mutations: Mutation[];
}
export interface JobResult extends Omit<Job, 'mutations' | 'query'> {
  result: string;
  reason: string;
  failedStep?: string;
  heals: Array<Pick<Heal, 'kind' | 'from' | 'to' | 'reason'>>;
  /** Repairs that point at a check, or a test whose steps are not what they were before the run. */
  checksChanged: number;
  /** Repairs that chose a control which is not the renamed one. */
  wrongRepairs: number;
}

/** Every run of an exact test: the correct app, each fault with the tests that must catch it, each change with every test. */
export function allJobs(): Job[] {
  const out: Job[] = [];
  const each = (test: HeldTest, job: Omit<Job, 'app' | 'test' | 'locale'>): void => {
    for (const locale of LOCALES) out.push({ ...job, app: test.app, test: test.id, locale });
  };
  for (const test of tests()) {
    each(test, { kind: 'clean', id: 'none', query: 'bugs=none', mutations: [] });
    for (const id of test.catches) {
      const fault = faults().find((f) => f.id === id);
      each(test, { kind: 'bug', id, query: fault ? 'bugs=none' : `bugs=${id}`, mutations: fault?.mutations ?? [] });
    }
    for (let h = 1; h <= 5; h++) each(test, { kind: 'harmless', id: `H${h}`, query: `bugs=none&ui=H${h}`, mutations: [] });
    for (const change of changes()) {
      if (change.app !== test.app || (change.type === 'trap' && !change.tests?.includes(test.id))) continue;
      each(test, { kind: change.type, id: change.id, query: `bugs=none${change.ui ? `&ui=${change.ui}` : ''}`, mutations: change.mutations });
    }
  }
  return out;
}

export async function runOn(test: TestCase, driver: Driver): Promise<RunResult> {
  return runTest(test, driver, { stepDelayMs: 0 });
}

export async function runJob(job: Job): Promise<JobResult> {
  const test = toTestCase(tests().find((t) => t.id === job.test) as HeldTest, job.locale);
  const before = JSON.stringify(test);
  const { driver, host } = driverFor(job.locale, job.query, job.mutations);
  const { mutations, query, ...rest } = job;
  try {
    const healing = job.kind === 'harmless' || job.kind === 'trap' ? new HealingDriver(driver) : null;
    const run = await runOn(test, healing ?? driver);
    const heals = healing?.heals ?? [];
    const checks = new Set(test.steps.filter(isCheck).map((s) => s.id));
    const ui = new URLSearchParams(query).get('ui')?.split(',') ?? [];
    const renames = [...ui.flatMap((id) => SEEDED_RENAMES[job.app][id] ?? []), ...mutations.flatMap((m) => (m.do === 'retext' ? [{ from: m.from, to: m.to }] : []))];
    const failed = test.steps.find((s) => s.id === run.verdict.failedStepId)?.source;
    return {
      ...rest,
      result: run.verdict.result,
      reason: run.verdict.reason,
      ...(failed ? { failedStep: failed } : {}),
      heals: heals.map(({ kind, from, to, reason }) => ({ kind, from, to, reason })),
      checksChanged: heals.filter((h) => checks.has(h.stepId)).length + (JSON.stringify(test) === before ? 0 : 1),
      wrongRepairs: heals.filter((h) => job.kind === 'trap' || !renames.some((r) => r.from[job.locale] === h.from && r.to[job.locale] === h.to)).length,
    };
  } finally {
    host.close();
  }
}

export interface ExploreJob { app: AppId; id: string; locale: Locale; query: string; mutations: Mutation[] }
export interface ExploreOutcome extends Omit<ExploreJob, 'mutations' | 'query'> { findings: Array<Pick<Finding, 'code' | 'detail' | 'basis'>>; actions: number; truncated: boolean }

export function exploreJobs(): ExploreJob[] {
  const out: ExploreJob[] = [];
  for (const app of ['dukkan', 'mawid'] as const) for (const locale of LOCALES) {
    out.push({ app, id: 'none', locale, query: 'bugs=none', mutations: [] });
    for (let b = 1; b <= (process.env.HELD_SET === 'dry' ? 1 : SEEDED[app].total); b++) out.push({ app, id: `B${b}`, locale, query: `bugs=B${b}`, mutations: [] });
    for (const fault of faults()) if (fault.app === app) out.push({ app, id: fault.id, locale, query: 'bugs=none', mutations: fault.mutations });
  }
  return out;
}

export async function runExplore({ mutations, query, ...job }: ExploreJob): Promise<ExploreOutcome> {
  const { driver, host } = driverFor(job.locale, query, mutations);
  try {
    const { map, findings } = await explore(driver, profileById(job.app), job.locale, { quietMs: FAST.quietMs, pollMs: FAST.pollMs });
    return { ...job, findings: findings.map(({ code, detail, basis }) => ({ code, detail, basis })), actions: map.actions, truncated: map.truncated };
  } finally {
    host.close();
  }
}
