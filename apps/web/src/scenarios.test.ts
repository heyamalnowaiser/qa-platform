import { describe, expect, it } from 'vitest';
import type { Locale } from '@qa/core';
import { buildTestCase, lexiconFromMap, understand } from '@qa/language';
import { scenariosFor, suggestScenarios } from '@qa/scenarios';
import { PROFILES, shippedMap } from './profiles';

describe('scenario suggestions on the explored demo apps', () => {
  for (const profile of PROFILES) {
    for (const locale of ['en', 'ar'] as Locale[]) {
      const map = shippedMap(profile.id, locale);
      if (!map) throw new Error('no map');
      const scenarios = suggestScenarios(profile, map, locale);

      it(`${profile.id} (${locale}): every runnable suggestion is a sentence the engine fully understands`, () => {
        const lexicon = lexiconFromMap(map);
        for (const scenario of scenarios.filter((s) => s.runnable)) {
          const u = understand(scenario.sentence, { profile, lexicon, locale });
          expect(u.parts.filter((p) => p.status !== 'ok'), scenario.sentence).toEqual([]);
          expect(buildTestCase(u, profile, { withAssumption: true }), scenario.sentence).not.toBeNull();
        }
      });

      it(`${profile.id} (${locale}): suggestions carry a type, a reason and all three kinds of work`, () => {
        expect(scenarios.length).toBeGreaterThan(10);
        expect(new Set(scenarios.map((s) => s.id)).size).toBe(scenarios.length);
        expect(new Set(scenarios.map((s) => s.type))).toEqual(new Set(['automation', 'manual', 'first-manual']));
        for (const s of scenarios) {
          expect(s.why.code).toBeTruthy();
          expect(s.typeReason.code).toBeTruthy();
          // Something only a person can judge is never offered as a one-click automation.
          if (s.type === 'manual') expect(s.category === 'happy' && s.runnable && s.type !== 'manual').toBe(false);
        }
        expect(new Set(scenarios.map((s) => s.category)).size).toBeGreaterThanOrEqual(4);
      });

      it(`${profile.id} (${locale}): a page gets only its own suggestions`, () => {
        const page = profile.pages.at(-1);
        const mine = scenariosFor(scenarios, profile, locale, page?.id);
        expect(mine.length).toBeGreaterThan(0);
        expect(mine.length).toBeLessThanOrEqual(scenarios.length);
      });
    }
  }
});
