import { describe, expect, it } from 'vitest';
import { isCheck, runTest, type AppMap, type Locale, type TestCase } from '@qa/core';
import { explore } from '@qa/explorer';
import { buildTestCase, lexiconFromMap, stepSignature, understand } from '@qa/language';
import { DomDriver } from '@qa/runner-web';
import { suggestScenarios } from '@qa/scenarios';
import { pool } from '../benchmark/run';
import { FAST } from '../testing/apps';
import { JsdomHost } from '../testing/jsdom-host';
import { mountMasar } from './app';
import { FAULTS, masarProfile, REFERENCE } from './cases';

/** Prints how the engine does on the cases of ./cases.ts: SHOW_GAPS=1 npx vitest run apps/web/src/gap-set/show */
const LOCALES: Locale[] = ['en', 'ar'];

const open = (bugs: string): { driver: DomDriver; host: JsdomHost } => {
  const host = new JsdomHost({ 'demo/masar/': mountMasar }, `latency=${FAST.latencyMs}&bugs=${bugs}`);
  return { host, driver: new DomDriver(host, { useLayout: false, pollMs: FAST.pollMs, timeoutMs: 600, settleMs: FAST.settleMs, confirmMs: FAST.confirmMs, quietMs: FAST.clickQuietMs }) };
};
const look = async (bugs: string, locale: Locale) => {
  const { driver, host } = open(bugs);
  try {
    return await explore(driver, masarProfile, locale, { quietMs: FAST.quietMs, pollMs: FAST.pollMs });
  } finally {
    host.close();
  }
};
const testOf = (sentence: string, locale: Locale, map: AppMap): TestCase | null => {
  const u = understand(sentence, { profile: masarProfile, lexicon: lexiconFromMap(map), locale });
  return u.ready && !u.needsConfirm && !u.assumption ? buildTestCase(u, masarProfile) : null;
};
const verdict = async (test: TestCase | null, bugs: string): Promise<string> => {
  if (!test) return 'not-understood';
  const { driver, host } = open(bugs);
  try {
    const { result, reason } = (await runTest(test, driver)).verdict;
    return `${result} (${reason})`;
  } finally {
    host.close();
  }
};

describe.runIf(process.env.SHOW_GAPS)('the new cases', () => {
  it('exploring, critical faults and suggestions', { timeout: 600_000 }, async () => {
    const lines: string[] = [];
    const healthy = Object.fromEntries(await Promise.all(LOCALES.map(async (locale) => [locale, await look('none', locale)] as const))) as Record<Locale, Awaited<ReturnType<typeof look>>>;
    for (const locale of LOCALES) lines.push(`healthy ${locale}: ${healthy[locale].findings.length} false alarms ${JSON.stringify(healthy[locale].findings.map((f) => `${f.code}: ${f.detail}`))}`);
    const known = new Set(LOCALES.flatMap((locale) => healthy[locale].findings.map((f) => `${f.code}|${f.detail}`)));
    const jobs = FAULTS.flatMap((fault) => LOCALES.map((locale) => ({ fault, locale })));
    const found = await pool(jobs, 4, async ({ fault, locale }) => (await look(fault.id, locale)).findings.filter((f) => !known.has(`${f.code}|${f.detail}`)));
    jobs.forEach(({ fault, locale }, i) => lines.push(`explore ${fault.id}/${locale}: ${found[i]?.length ? `FOUND ${[...new Set(found[i]?.map((f) => f.code))].join(', ')}` : 'missed'} - ${fault.what}`));
    lines.push(`explore: ${found.filter((list) => list.length > 0).length} of ${jobs.length}`);
    for (const fault of FAULTS) {
      if (!fault.critical) continue;
      for (const locale of LOCALES) {
        const test = testOf(fault.critical[locale], locale, healthy[locale].map);
        lines.push(`critical ${fault.id}/${locale}: clean ${await verdict(test, 'none')}, with the fault ${await verdict(test, fault.id)}`);
      }
    }
    const suggested = suggestScenarios(masarProfile, healthy.en.map, 'en').filter((s) => s.runnable).map((s) => testOf(s.sentence, 'en', healthy.en.map)).filter((test): test is TestCase => !!test);
    const actions = (test: TestCase): string => test.steps.filter((s) => !isCheck(s) && s.kind !== 'observe').map(stepSignature).join(' > ');
    const checks = (test: TestCase): string[] => test.steps.filter(isCheck).map(stepSignature);
    let covered = 0;
    for (const reference of REFERENCE) {
      const test = testOf(reference.en, 'en', healthy.en.map);
      const clean = await verdict(test, 'none');
      const hit = test && suggested.some((s) => actions(s) === actions(test) && checks(s).some((c) => checks(test).includes(c)));
      if (hit) covered++;
      lines.push(`scenario ${reference.id} ${reference.kind}: ${hit ? 'covered' : 'MISSED'}, clean ${clean}`);
    }
    lines.push(`scenarios: ${covered} of ${REFERENCE.length}, ${suggested.length} suggested`);
    console.warn(lines.join('\n'));
    expect(lines.length).toBeGreaterThan(0);
  });
});
