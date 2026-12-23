import { writeFileSync } from 'node:fs';
import { describe, it } from 'vitest';
import { isCheck, type TestCase } from '@qa/core';
import { buildTestCase, lexiconFromMap, stepSignature, understand } from '@qa/language';
import { suggestScenarios } from '@qa/scenarios';
import { profileById, shippedMap } from '../../profiles';
import { VISIBLE_BENCHMARK } from '../visible';

/** Development tool: SCENARIOS_SHOW=<file> lists the suggested scenarios next to the reference list, as the benchmark compares them. */
const OUT = process.env.SCENARIOS_SHOW;

describe.skipIf(!OUT)('scenarios: show coverage', () => {
  it('lists it', () => {
    const lines: string[] = [];
    for (const app of VISIBLE_BENCHMARK) {
      const profile = profileById(app.appId);
      const map = shippedMap(app.appId, 'en');
      if (!map) continue;
      const build = (sentence: string): TestCase | null => {
        const u = understand(sentence, { profile, lexicon: lexiconFromMap(map), locale: 'en' });
        return u.ready && !u.needsConfirm && !u.assumption ? buildTestCase(u, profile) : null;
      };
      const actions = (test: TestCase): string => test.steps.filter((s) => !isCheck(s) && s.kind !== 'observe').map(stepSignature).join(' > ');
      const checks = (test: TestCase): string[] => test.steps.filter(isCheck).map(stepSignature);
      const all = suggestScenarios(profile, map, 'en');
      const suggested = all.filter((s) => s.runnable).map((s) => ({ s, test: build(s.sentence) }));
      lines.push(`== ${app.appId}: ${all.length} suggestions, ${suggested.length} runnable, ${suggested.filter((x) => x.test).length} built`);
      for (const { s, test } of suggested) lines.push(`  [${s.rule}/${s.priority}] ${s.sentence}\n      ${test ? `${actions(test)}  ##  ${checks(test).join(' + ')}` : 'NOT BUILT'}`);
      let covered = 0;
      for (const b of app.behaviours) {
        const ref = build(b.en);
        const hit = ref && suggested.some((x) => x.test && actions(x.test) === actions(ref) && checks(x.test).some((c) => checks(ref).includes(c)));
        if (hit) covered++;
        lines.push(`${hit ? 'OK  ' : 'MISS'} ${b.id}: ${b.en}\n      ${ref ? `${actions(ref)}  ##  ${checks(ref).join(' + ')}` : 'NOT BUILT'}`);
      }
      lines.push(`== ${app.appId} covered ${covered}/${app.behaviours.length}`);
    }
    writeFileSync(OUT as string, `${lines.join('\n')}\n`);
  });
});
