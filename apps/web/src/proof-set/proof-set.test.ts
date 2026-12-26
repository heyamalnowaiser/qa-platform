import { runTest, type TestCase } from '@qa/core';
import { proveTest, type Proof } from '@qa/proof';
import { describe, expect, it } from 'vitest';
import { testDriver } from '../testing/apps';
import { PROOF_SET, proofTests } from './cases';

async function verdictWith(test: TestCase, variant: string): Promise<string> {
  const { driver, host } = testDriver(variant);
  try {
    return (await runTest(test, driver)).verdict.result;
  } finally {
    host.close();
  }
}

async function prove(test: TestCase): Promise<Proof | null> {
  const { driver, host } = testDriver('bugs=none');
  try {
    return await proveTest(test, driver);
  } finally {
    host.close();
  }
}

const told = (proof: Proof | null): string => JSON.stringify(proof?.faults.map((f) => [f.kind, f.stepId, f.outcome, f.why, f.silent]));

describe('the proof set: tests known to be strong, known to be weak, and known to prove nothing', () => {
  it('has both kinds in both apps, each id once', () => {
    expect(new Set(PROOF_SET.map((c) => c.id)).size).toBe(PROOF_SET.length);
    for (const appId of ['dukkan', 'mawid']) for (const answer of ['proven', 'weak', 'not-proven']) expect(PROOF_SET.some((c) => c.appId === appId && c.expect === answer)).toBe(true);
  });

  for (const { one, locale, test } of proofTests()) {
    it.concurrent(`${one.id} ${locale}: ${one.expect}${one.bug ? ` (known from seeded bug ${one.bug})` : ''}`, async ({ expect: ok }) => {
      // First the right answer, without the feature: does the test notice a real bug in what it is about?
      if (one.bug) ok(await verdictWith(test, `bugs=${one.bug}`)).toBe(one.expect === 'proven' ? 'failed' : 'passed');
      const before = JSON.stringify(test);
      const proof = await prove(test);
      ok(proof?.outcome, told(proof)).toBe(one.expect);
      if (one.why) ok(proof?.why).toBe(one.why);
      ok(JSON.stringify(test)).toBe(before);
    }, 60_000);
  }
});
