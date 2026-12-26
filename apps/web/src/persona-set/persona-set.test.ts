import type { TestCase } from '@qa/core';
import { tryPersona, type Persona, type PersonaReport } from '@qa/personas';
import { personaLines, personaWords } from '@qa/reports';
import { DomDriver } from '@qa/runner-web';
import { describe, expect, it } from 'vitest';
import { DEMO_MOUNTS } from '../testing/apps';
import { JsdomHost } from '../testing/jsdom-host';
import { PERSONA_SET, personaTest } from './cases';

/**
 * Every seeded problem the Lab can show, and the same tests on the app without it. The real browser has its own measurement.
 * Many run side by side here, so the app takes its time to answer: a quick press then is quick on a busy computer too.
 */
const ANSWER_MS = 500;
const TIMING = { useLayout: false, pollMs: 20, timeoutMs: 4000, settleMs: 700, confirmMs: 1500, quietMs: 100, calmMs: 1200 };
async function onLab(test: TestCase, bugs: string, persona: Persona): Promise<PersonaReport> {
  const host = new JsdomHost(DEMO_MOUNTS, `bugs=${bugs}&latency=${ANSWER_MS}`);
  try {
    return (await tryPersona(test, new DomDriver(host, TIMING), persona)) as PersonaReport;
  } finally {
    host.close();
  }
}
const found = (one: (typeof PERSONA_SET)[number], report: PersonaReport): boolean => (one.want === 'bug' ? report.moments.some((moment) => moment.outcome === 'bug' && moment.way === one.way) : report.advice.some((advice) => advice.code === one.want));

describe.concurrent('seeded problems that an ordinary run does not see', () => {
  for (const one of PERSONA_SET.filter((each) => !each.localOnly))
    for (const locale of ['en', 'ar'] as const)
      it(`${one.id}/${locale}: ${one.what}`, { timeout: 120_000 }, async () => {
        const test = personaTest(one, locale);
        const [sick, clean] = await Promise.all([onLab(test, one.problem, one.persona), onLab(test, 'none', one.persona)]);
        // The ordinary run passed: the problem is invisible to it.
        expect(sick.why).toBeUndefined();
        expect(found(one, sick), JSON.stringify(sick.moments)).toBe(true);
        expect(clean.why).toBeUndefined();
        expect(clean.moments.filter((moment) => moment.outcome === 'bug')).toEqual([]);
        expect(clean.advice).toEqual([]);
        // Said in words in both languages, without an unfilled gap.
        for (const language of ['en', 'ar'] as const) {
          const words = personaWords(language, test, sick, (step) => step.id);
          expect(personaLines(language, test, sick, (step) => step.id).join('\n')).not.toMatch(/\{\w+\}|undefined/);
          expect(words.moments.filter((moment) => moment.outcome === 'bug').every((moment) => moment.evidence.length > 0)).toBe(true);
        }
      });
});

it('the Lab says what it cannot do instead of leaving it out', { timeout: 60_000 }, async () => {
  const one = PERSONA_SET.find((each) => each.id === 'K1');
  if (!one) throw new Error('no K1');
  const test = personaTest(one, 'en');
  expect(await onLab(test, 'none', 'keyboard')).toMatchObject({ why: 'nothing-to-do', cannot: ['keys'], moments: [] });
  expect((await onLab(test, 'none', 'impatient')).cannot).toEqual(['back']);
});
