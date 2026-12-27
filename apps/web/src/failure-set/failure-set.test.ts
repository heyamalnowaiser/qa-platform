import type { TestCase } from '@qa/core';
import { FAILURES, parseFailures, tryFailures, type FailureReport } from '@qa/failures';
import { DomDriver } from '@qa/runner-web';
import { describe, expect, it } from 'vitest';
import { DEMO_MOUNTS } from '../testing/apps';
import { JsdomHost } from '../testing/jsdom-host';
import { FAILURE_SET, failureTest, finds } from './cases';

/** Every seeded problem in the Lab's engine, and the same test on the app without it. The real browser has its own measurement. */
const DRIVER = { useLayout: false, pollMs: 20, timeoutMs: 3000, settleMs: 300, confirmMs: 900, quietMs: 100, calmMs: 600 };
const TIMING = { slowMs: 3000, patienceMs: 3000 };
async function onLab(test: TestCase, bugs: string, server = true): Promise<FailureReport> {
  const host = new JsdomHost(DEMO_MOUNTS, `bugs=${bugs}`, undefined, server);
  try {
    return (await tryFailures(test, new DomDriver(host, DRIVER), { timing: TIMING })) as FailureReport;
  } finally {
    host.close();
  }
}

describe.concurrent('seeded failure problems that an ordinary run does not see', () => {
  for (const one of FAILURE_SET)
    for (const locale of ['en', 'ar'] as const)
      it(`${one.id}/${locale}: ${one.what}`, { timeout: 180_000 }, async () => {
        const test = failureTest(one, locale);
        const [sick, clean] = await Promise.all([onLab(test, one.problem), onLab(test, 'none')]);
        // The ordinary run passed: the problem is invisible to it.
        expect(sick.why).toBeUndefined();
        expect(finds(one, sick), JSON.stringify(sick.results)).toBe(true);
        expect(clean.why).toBeUndefined();
        expect(clean.results.filter((each) => each.outcome === 'bad')).toEqual([]);
        // Every failure has its line, and the report survives being saved.
        expect(new Set(clean.results.map((each) => each.kind))).toEqual(new Set(FAILURES));
        expect(parseFailures(JSON.parse(JSON.stringify(sick)))).toEqual(sick);
      });
});

it('an app that asks its server for nothing: "not tried", never "handled well"', { timeout: 60_000 }, async () => {
  const one = FAILURE_SET[1];
  if (!one) throw new Error('no case');
  const report = await onLab(failureTest(one, 'en'), 'none', false);
  for (const kind of ['slow', 'offline', 'session', 'api'] as const) expect(report.results.filter((each) => each.kind === kind)).toEqual([{ kind, outcome: 'not-tried', why: 'no-request', said: [], met: 0 }]);
});
