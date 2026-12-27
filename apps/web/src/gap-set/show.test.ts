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

/**
 * Prints how the engine does on the cases of ./cases.ts. The parts can run side by side:
 * SHOW_GAPS=explore-en (or explore-ar, critical, scenarios) npx vitest run apps/web/src/gap-set/show
 */
const PART = process.env.SHOW_GAPS ?? '';
/** Only these faults, to share the work between processes: SHOW_FAULTS=G1,G2 */
const ONLY = process.env.SHOW_FAULTS?.split(',');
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

const say = (line: string): void => console.warn(`GAP ${line}`);

describe.runIf(PART)('the new cases', () => {
  for (const locale of LOCALES) {
    it.runIf(PART === `explore-${locale}`)(`exploring in ${locale}`, { timeout: 2_400_000 }, async () => {
      const healthy = await look('none', locale);
      say(`healthy ${locale}: ${healthy.findings.length} false alarms ${JSON.stringify(healthy.findings.map((f) => `${f.code}: ${f.detail}`))}`);
      const known = new Set(healthy.findings.map((f) => `${f.code}|${f.detail}`));
      const chosen = FAULTS.filter((fault) => !ONLY || ONLY.includes(fault.id));
      const found = await pool(chosen, 3, async (fault) => {
        const fresh = (await look(fault.id, locale)).findings.filter((f) => !known.has(`${f.code}|${f.detail}`));
        say(`explore ${fault.id}/${locale}: ${fresh.length > 0 ? `FOUND ${[...new Set(fresh.map((f) => f.code))].join(', ')}` : 'missed'} - ${fault.what}`);
        return fresh.length > 0;
      });
      say(`explore ${locale}: ${found.filter(Boolean).length} of ${chosen.length}`);
      expect(found).toHaveLength(chosen.length);
    });
  }

  it.runIf(PART === 'critical')('critical faults', { timeout: 2_400_000 }, async () => {
    for (const locale of LOCALES) {
      const { map } = await look('none', locale);
      for (const fault of FAULTS) {
        if (!fault.critical) continue;
        const test = testOf(fault.critical[locale], locale, map);
        say(`critical ${fault.id}/${locale}: clean ${await verdict(test, 'none')}, with the fault ${await verdict(test, fault.id)}`);
      }
    }
    expect(FAULTS.length).toBeGreaterThan(0);
  });

  it.runIf(PART === 'scenarios')('suggestions', { timeout: 2_400_000 }, async () => {
    const { map } = await look('none', 'en');
    const suggested = suggestScenarios(masarProfile, map, 'en').filter((s) => s.runnable).map((s) => testOf(s.sentence, 'en', map)).filter((test): test is TestCase => !!test);
    const actions = (test: TestCase): string => test.steps.filter((s) => !isCheck(s) && s.kind !== 'observe').map(stepSignature).join(' > ');
    const checks = (test: TestCase): string[] => test.steps.filter(isCheck).map(stepSignature);
    let covered = 0;
    for (const reference of REFERENCE) {
      const test = testOf(reference.en, 'en', map);
      const clean = await verdict(test, 'none');
      const hit = !!test && suggested.some((s) => actions(s) === actions(test) && checks(s).some((c) => checks(test).includes(c)));
      if (hit) covered++;
      say(`scenario ${reference.id} ${reference.kind}: ${hit ? 'covered' : 'MISSED'}, clean ${clean}`);
    }
    for (const test of suggested) {
      const clean = await verdict(test, 'none');
      if (/^(failed|blocked)/.test(clean)) say(`suggested but ${clean} on the healthy app: ${test.source}`);
    }
    say(`scenarios: ${covered} of ${REFERENCE.length}, ${suggested.length} suggested`);
    expect(suggested.length).toBeGreaterThan(0);
  });
});
