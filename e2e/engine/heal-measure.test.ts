import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { JSDOM } from 'jsdom';
import { runTest, type Locale, type TestCase } from '@qa/core';
import { HealingDriver } from '@qa/runner-web';
import { describe, expect, it } from 'vitest';
import { RENAMED as CLINIC_RENAMED } from '../../apps/web/demo/clinic/app';
import { RENAMED as SHOP_RENAMED } from '../../apps/web/demo/shop/app';
import { behavioursOf, pool } from '../../apps/web/src/benchmark/run';
import { VISIBLE_BENCHMARK } from '../../apps/web/src/benchmark/visible';
import { testDriver } from '../../apps/web/src/testing/apps';
import { FRESH_HEAL_CASES, HEAL_CASES } from '../../packages/runner-web/src/heal-cases';
import { HEAL_SAFETY_CASES } from '../../packages/runner-web/src/heal-safety-cases';
import { scoreHealing, type HealScore } from '../../packages/runner-web/src/heal-score';

/**
 * Repairs, measured with known right answers. A false heal is one of two things:
 *  1. healing used another control than the right one, also when the right answer was to stop;
 *  2. with a repair, a test passed although a real bug it notices was there.
 *
 * `npm run benchmark:heals` measures and rewrites the published file, whatever the numbers are.
 */
const FILE = resolve(import.meta.dirname, '..', '..', 'apps/web/public/quality/heals.json');
const RUN = process.env.RUN_BENCHMARK === 'heals';

/** The score of the safety set on its first run ever, 2026-12-26, before anything was changed because of it. It is history and is never measured again. */
const FIRST_TRY: HealScore = {
  renames: 24, repaired: 16, gone: 24, refused: 23, heals: 17, falseHeals: 1,
  missed: ['w-orders/ar', 'w-close/en', 'w-close/ar', 'w-profile/en', 'w-profile/ar', 'w-booking/en', 'w-results/ar', 'w-postcode/ar'],
  wrong: ['x-to-date/ar: "من تاريخ" used #t'],
};

export interface HealResults {
  generatedAt: string;
  sets: Array<{ set: 'safety-first' | 'safety' | 'older' | 'fresh' } & HealScore>;
  /** The demo apps' own renames, with no bug on. Runs are those that needed a repair. */
  renames: { runs: number; heals: number; falseHeals: number; wrong: string[] };
  /** A rename and a seeded bug at once: runs that needed a repair and must not pass. */
  hidden: { runs: number; bugs: number; failed: number; other: number; passed: number; list: string[] };
  /** The same runs once the person has accepted the repair: the test has the new name, and must say "failed". */
  accepted: { runs: number; failed: number; other: number; passed: number; list: string[] };
}

/** The new name of the one control each harmless change renames. */
const NEW_NAME: Record<string, (locale: Locale) => string> = {
  'dukkan H1': (l) => SHOP_RENAMED[l].apply, 'dukkan H2': (l) => SHOP_RENAMED[l].checkout, 'dukkan H3': (l) => SHOP_RENAMED[l].loginButton, 'dukkan H5': (l) => SHOP_RENAMED[l].coupon,
  'mawid H1': (l) => CLINIC_RENAMED[l].applyInsurance, 'mawid H2': (l) => CLINIC_RENAMED[l].pay, 'mawid H3': (l) => CLINIC_RENAMED[l].signIn, 'mawid H5': (l) => CLINIC_RENAMED[l].insurance,
};

async function run(test: TestCase, variant: string, heal: boolean): Promise<{ result: string; to: string[]; healed: TestCase }> {
  const { driver, host } = testDriver(variant);
  try {
    const healing = heal ? new HealingDriver(driver) : null;
    const done = await runTest(test, healing ?? driver, { stepDelayMs: 0 });
    const heals = healing?.heals ?? [];
    const steps = test.steps.map((step) => {
      const heal = heals.find((one) => one.stepId === step.id);
      return heal && (step.kind === 'click' || step.kind === 'fill') ? { ...step, target: { name: heal.to } } : step;
    });
    return { result: done.verdict.result, to: heals.map((one) => one.to), healed: { ...test, steps } };
  } finally {
    host.close();
  }
}

describe('repairs, measured', () => {
  it.runIf(RUN)(
    'right, false, and hiding a bug: writes the real numbers',
    async () => {
      const page = (): Document => new JSDOM('<!doctype html><body></body>', { url: 'http://localhost/' }).window.document;
      const sets: HealResults['sets'] = [{ set: 'safety-first', ...FIRST_TRY }];
      for (const [set, cases] of [['safety', HEAL_SAFETY_CASES], ['fresh', FRESH_HEAL_CASES], ['older', HEAL_CASES]] as const) sets.push({ set, ...(await scoreHealing(page, cases)) });

      const renames: HealResults['renames'] = { runs: 0, heals: 0, falseHeals: 0, wrong: [] };
      const hidden: HealResults['hidden'] = { runs: 0, bugs: 0, failed: 0, other: 0, passed: 0, list: [] };
      const accepted: HealResults['accepted'] = { runs: 0, failed: 0, other: 0, passed: 0, list: [] };
      for (const app of VISIBLE_BENCHMARK) {
        const tests = behavioursOf(app).flatMap((b) => (b.test ? [{ name: `${b.id}/${b.locale}`, locale: b.locale, test: b.test }] : []));
        const changes = app.harmless.filter((change) => NEW_NAME[`${app.appId} ${change.id}`]);
        const jobs = changes.flatMap((change) => tests.map((one) => ({ change, one })));
        const runs = await pool(jobs, 12, (job) => run(job.one.test, `bugs=none&ui=${job.change.id}`, true));
        const needed = jobs.filter((job, i) => {
          const done = runs[i];
          if (!done || done.to.length === 0) return false;
          const right = NEW_NAME[`${app.appId} ${job.change.id}`]?.(job.one.locale);
          renames.runs++;
          renames.heals += done.to.length;
          for (const to of done.to.filter((name) => name !== right)) {
            renames.falseHeals++;
            renames.wrong.push(`${app.appId} ${job.one.name} ${job.change.id}: used "${to}" instead of "${right}"`);
          }
          return done.result === 'passed';
        });
        // Which of these tests notice which bug, without any rename: that is the known right answer.
        const judges = [...new Set(needed.map((job) => job.one))];
        const pairs = app.bugs.flatMap((bug) => judges.map((one) => ({ bug, one })));
        const plain = await pool(pairs, 12, (pair) => run(pair.one.test, `bugs=${pair.bug.id}`, false));
        const caught = pairs.filter((_, i) => plain[i]?.result === 'failed');
        const both = caught.flatMap((pair) => needed.filter((job) => job.one === pair.one).map((job) => ({ ...pair, change: job.change })));
        const outcomes = await pool(both, 12, (job) => run(job.one.test, `bugs=${job.bug.id}&ui=${job.change.id}`, true));
        const seen = new Set<string>();
        both.forEach((job, i) => {
          const done = outcomes[i];
          if (!done || done.to.length === 0) return;
          hidden.runs++;
          seen.add(job.bug.id);
          if (done.result === 'passed') {
            hidden.passed++;
            hidden.list.push(`${app.appId} ${job.one.name} ${job.bug.id} with ${job.change.id}`);
          } else if (done.result === 'failed') hidden.failed++;
          else hidden.other++;
        });
        hidden.bugs += seen.size;
        const again = both.flatMap((job, i) => {
          const done = outcomes[i];
          return done && done.to.length > 0 ? [{ job, test: done.healed }] : [];
        });
        const settled = await pool(again, 12, (one) => run(one.test, `bugs=${one.job.bug.id}&ui=${one.job.change.id}`, false));
        again.forEach(({ job }, i) => {
          const result = settled[i]?.result ?? '';
          accepted.runs++;
          accepted[result === 'passed' || result === 'failed' ? result : 'other']++;
          if (result !== 'failed') accepted.list.push(`${app.appId} ${job.one.name} ${job.bug.id} with ${job.change.id}: ${result}`);
        });
      }
      const results: HealResults = { generatedAt: new Date().toISOString(), sets, renames, hidden, accepted };
      writeFileSync(FILE, `${JSON.stringify(results, null, 1)}\n`, 'utf8');
      expect(hidden.runs).toBeGreaterThan(0);
    },
    1_200_000,
  );

  it.skipIf(RUN)('the published numbers belong to these cases and add up', () => {
    expect(existsSync(FILE)).toBe(true);
    const data = JSON.parse(readFileSync(FILE, 'utf8')) as HealResults;
    const size = { 'safety-first': HEAL_SAFETY_CASES, safety: HEAL_SAFETY_CASES, older: HEAL_CASES, fresh: FRESH_HEAL_CASES };
    expect(data.sets.map((one) => one.set).sort()).toEqual(['fresh', 'older', 'safety', 'safety-first']);
    for (const one of data.sets) {
      expect(one.renames + one.gone, one.set).toBe(size[one.set].length);
      expect(one.falseHeals, one.set).toBe(one.wrong.length);
      expect(one.refused).toBeLessThanOrEqual(one.gone);
    }
    expect(data.sets.find((one) => one.set === 'safety-first')).toEqual({ set: 'safety-first', ...FIRST_TRY });
    expect(data.hidden.failed + data.hidden.other + data.hidden.passed).toBe(data.hidden.runs);
    expect(data.accepted.failed + data.accepted.other + data.accepted.passed).toBe(data.accepted.runs);
  });
});
