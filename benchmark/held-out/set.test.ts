import { describe, expect, it } from 'vitest';
import type { Names } from './harness/mutate';
import { plainRun } from './harness/plain';
import { LOCALES, SEEDED, SEEDED_RENAMES, changes, faults, injections, pool, references, sentences, tests, type Change } from './harness/set';

/**
 * Checks the held-out set itself against the demo apps, without the engine. Run before the scored run:
 *   npx vitest run -c benchmark/held-out/vitest.config.ts set.test
 */
const RUN = process.env.HELD_STEP === 'set';
const T = 600_000;
const START = { dukkan: 'products', mawid: 'doctors' };
const renamesOf = (change: Change): Array<{ from: Names; to: Names }> => [
  ...(change.ui ?? '').split(',').flatMap((id) => SEEDED_RENAMES[change.app][id] ?? []),
  ...change.mutations.flatMap((m) => (m.do === 'retext' ? [{ from: m.from, to: m.to }] : [])),
];

describe.runIf(RUN)('the held-out set is right about the demo apps', () => {
  it('has unique ids', () => {
    for (const list of [tests(), faults(), changes(), references(), injections(), sentences()]) expect(new Set(list.map((x) => x.id)).size).toBe(list.length);
  });
  it('every test holds on the correct app', async () => {
    const jobs = tests().flatMap((t) => LOCALES.map((l) => ({ t, l })));
    const got = await pool(jobs, 8, async ({ t, l }) => [`${t.id}/${l}`, await plainRun(t.steps[l], l, undefined, [], [], [], START[t.app])] as const);
    expect(got.filter(([, problem]) => problem)).toEqual([]);
  }, T);
  it('every test fails on each fault it is said to catch, and says so for each it does catch', async () => {
    const wrong: string[] = [];
    const extra: string[] = [];
    const uncaught: string[] = [];
    for (const app of (['dukkan', 'mawid'] as const).filter((name) => !process.env.HELD_APP || name === process.env.HELD_APP)) {
      const mine = tests().filter((t) => t.app === app);
      const bugs = [...Array.from({ length: SEEDED[app].total }, (_v, i) => ({ id: `B${i + 1}`, query: `bugs=B${i + 1}`, mutations: [] })), ...faults().filter((f) => f.app === app).map((f) => ({ id: f.id, query: 'bugs=none', mutations: f.mutations }))];
      for (const bug of bugs) {
        if (!mine.some((t) => t.catches.includes(bug.id))) uncaught.push(`${app} ${bug.id}`);
        const jobs = mine.flatMap((t) => LOCALES.map((l) => ({ t, l })));
        const got = await pool(jobs, 12, ({ t, l }) => plainRun(t.steps[l], l, bug.query, bug.mutations, [], [], START[app]));
        jobs.forEach(({ t, l }, i) => {
          if (t.catches.includes(bug.id) && got[i] === null) wrong.push(`${app} ${bug.id} not seen by ${t.id}/${l}`);
          if (!t.catches.includes(bug.id) && got[i] !== null) extra.push(`${app} ${bug.id} also seen by ${t.id}/${l}`);
        });
      }
    }
    if (extra.length > 0) console.warn(`Not listed in "catches":\n${extra.join('\n')}`);
    expect({ wrong, uncaught }).toEqual({ wrong: [], uncaught: [] });
  }, T);
  it('harmless changes keep every test true once the new names are used; traps do not', async () => {
    const problems: string[] = [];
    for (const change of changes()) {
      const mine = tests().filter((t) => t.app === change.app && (change.type === 'harmless' || change.tests?.includes(t.id)));
      if (change.type === 'trap' && mine.length === 0) problems.push(`${change.id}: no tests`);
      const jobs = mine.flatMap((t) => LOCALES.map((l) => ({ t, l })));
      const got = await pool(jobs, 12, ({ t, l }) => plainRun(t.steps[l], l, `bugs=none${change.ui ? `&ui=${change.ui}` : ''}`, change.mutations, change.type === 'harmless' ? renamesOf(change) : [], [], START[change.app]));
      jobs.forEach(({ t, l }, i) => {
        if ((change.type === 'harmless') !== (got[i] === null)) problems.push(`${change.id} ${t.id}/${l}: ${got[i] ?? 'still holds'}`);
      });
    }
    expect(problems).toEqual([]);
  }, T);
  it('what the supported sentences mean is true of the correct app', async () => {
    const pages = { dukkan: ['products', 'cart', 'login'], mawid: ['doctors', 'mine', 'signin'] };
    const right: Record<string, string> = { Email: 'demo@shop.test', Password: 'demo1234', 'البريد الإلكتروني': 'demo@shop.test', 'كلمة المرور': 'demo1234', 'Mobile number': '0500000000', PIN: '4321', 'رقم الجوال': '0500000000', 'الرمز السري': '4321' };
    const plain = (step: string): string => {
      const m = /^fill:(.+?)=<(\w+)>$/s.exec(step);
      if (!m) return step;
      const value = right[m[1] ?? ''] ?? '';
      const as: Record<string, string> = { wrong: 'nope', empty: '', upper: value.toUpperCase(), lower: value.toLowerCase(), spaced: ` ${value} ` };
      return `fill:${m[1]}=${as[m[2] ?? '']}`;
    };
    const list = sentences().filter((s) => s.want.kind === 'run');
    const got = await pool(list, 8, async (s) => [s.id, s.want.kind === 'run' ? await plainRun(s.want.steps.map(plain), s.locale, 'bugs=none', [], [], pages[s.app]) : null] as const);
    expect(got.filter(([, problem]) => problem)).toEqual([]);
  }, T);
});
it.skipIf(RUN)('is skipped unless the held-out set is being checked', () => {});
