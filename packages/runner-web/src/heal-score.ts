import type { Step } from '@qa/core';
import { DomDriver } from './driver';
import { HealingDriver } from './heal';
import type { HealCase } from './heal-cases';

/** What healing really used on the changed screen: the id of the control, or null when it stopped. */
export async function controlUsed(doc: Document, one: HealCase): Promise<string | null> {
  doc.body.innerHTML = one.html;
  const heard: string[] = [];
  const hear = (event: Event): void => void heard.push((event.target as HTMLElement).id);
  for (const type of ['click', 'input']) doc.addEventListener(type, hear, true);
  const dom = new DomDriver({ hardLoad: () => Promise.resolve(), navigate: () => Promise.resolve(), document: () => doc }, { timeoutMs: 20, pollMs: 5, confirmMs: 10, quietMs: 5, useLayout: false });
  const driver = new HealingDriver(dom);
  await driver.reset('');
  for (const [i, name] of (one.typed ?? []).entries()) await driver.perform({ id: `t${i}`, kind: 'fill', source: '', target: { name }, value: 'x' });
  heard.length = 0;
  const step: Step = one.kind === 'fill' ? { id: 's', kind: 'fill', source: '', target: { name: one.name }, value: 'y' } : { id: 's', kind: 'click', source: '', target: { name: one.name } };
  await driver.perform(step);
  for (const type of ['click', 'input']) doc.removeEventListener(type, hear, true);
  return heard.at(-1) ?? null;
}

export interface HealScore {
  /** Cases where the right control is there under a new name, and how many of them were repaired with it. */
  renames: number;
  repaired: number;
  /** Cases where the right answer is to stop, and how many of them were left alone. */
  gone: number;
  refused: number;
  /** Times healing used any control, and those where it was the wrong one: that is a false heal. */
  heals: number;
  falseHeals: number;
  missed: string[];
  wrong: string[];
}

export async function scoreHealing(doc: () => Document, cases: readonly HealCase[]): Promise<HealScore> {
  const score: HealScore = { renames: 0, repaired: 0, gone: 0, refused: 0, heals: 0, falseHeals: 0, missed: [], wrong: [] };
  for (const one of cases) {
    const got = await controlUsed(doc(), one);
    if (one.want === null) score.gone++;
    else score.renames++;
    if (got !== null) score.heals++;
    if (got !== null && got !== one.want) {
      score.falseHeals++;
      score.wrong.push(`${one.id}/${one.locale}: "${one.name}" used #${got}`);
    } else if (one.want === null) score.refused++;
    else if (got === null) score.missed.push(`${one.id}/${one.locale}`);
    else score.repaired++;
  }
  return score;
}
