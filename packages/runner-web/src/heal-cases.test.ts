// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import type { Step } from '@qa/core';
import { DomDriver } from './driver';
import { HealingDriver } from './heal';
import { FRESH_HEAL_CASES, HEAL_CASES, type HealCase } from './heal-cases';

/** What the engine used on the changed screen: the id of the control, or null when it stopped. */
async function used(one: HealCase): Promise<string | null> {
  const frame = document.createElement('iframe');
  document.body.append(frame);
  const doc = frame.contentDocument as Document;
  doc.body.innerHTML = one.html;
  let hit: string | null;
  for (const type of ['click', 'input']) doc.addEventListener(type, (event) => (hit = (event.target as HTMLElement).id), true);
  const dom = new DomDriver({ hardLoad: () => Promise.resolve(), navigate: () => Promise.resolve(), document: () => doc }, { timeoutMs: 20, pollMs: 5, confirmMs: 10, quietMs: 5, useLayout: false });
  const driver = new HealingDriver(dom);
  await driver.reset('');
  for (const [i, name] of (one.typed ?? []).entries()) await driver.perform({ id: `t${i}`, kind: 'fill', source: '', target: { name }, value: 'x' });
  hit = null;
  const step: Step = one.kind === 'fill' ? { id: 's', kind: 'fill', source: '', target: { name: one.name }, value: 'y' } : { id: 's', kind: 'click', source: '', target: { name: one.name } };
  await driver.perform(step);
  frame.remove();
  return hit;
}

describe('healing on our own cases', () => {
  // The fresh set is held to "no wrong repair" too; how many renames it repairs is only reported.
  for (const [set, cases, least] of [['first set', HEAL_CASES, 1], ['fresh set', FRESH_HEAL_CASES, 0.7]] as const) {
    it(`${set}: never uses a wrong control, and says how many real renames it repairs`, async () => {
      const wrong: string[] = [];
      const missed: string[] = [];
      let repaired = 0;
      for (const one of cases) {
        const got = await used(one);
        if (got !== null && got !== one.want) wrong.push(`${one.id}/${one.locale}: "${one.name}" used #${got}`);
        else if (one.want !== null && got === null) missed.push(`${one.id}/${one.locale}`);
        else if (one.want !== null) repaired++;
      }
      const renames = cases.filter((one) => one.want !== null).length;
      const summary = `Healing, ${set}: ${repaired} of ${renames} renames repaired, ${wrong.length} wrong repairs in ${cases.length} cases (${cases.length - renames} with the control gone). Missed: ${missed.join(', ') || 'none'}.`;
      console.warn(summary);
      expect(wrong, summary).toEqual([]);
      expect(repaired / renames, summary).toBeGreaterThanOrEqual(least);
    }, 20_000);
  }
});
