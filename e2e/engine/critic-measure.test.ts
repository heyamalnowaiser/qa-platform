import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { scoreSets, type KnownSet, type Score } from '@qa/critic';
import { describe, expect, it } from 'vitest';

/**
 * The requirement critic, measured on sets with known answers. Another AI session wrote the sets from the three
 * definitions only (missing, conflict, untestable), without seeing a rule, and marked the answers. The rules were
 * in git before each set was opened, so the first tries are fair. No rule was changed after set 3. They are history: kept as they were, never
 * measured again. `npm run benchmark:critic` measures the present rules and rewrites the published file.
 */
const ROOT = resolve(import.meta.dirname, '..', '..');
const FILE = resolve(ROOT, 'apps/web/public/quality/critic.json');
const read = <T>(name: string): T => JSON.parse(readFileSync(resolve(ROOT, 'benchmark/critic', name), 'utf8')) as T;
type Both = Record<'en' | 'ar', Score>;
const measure = (set: string): Both => {
  const all = read<KnownSet[]>(set);
  return { en: scoreSets(all.filter((one) => one.locale === 'en')), ar: scoreSets(all.filter((one) => one.locale === 'ar')) };
};

describe('requirement critic', () => {
  it.skipIf(process.env.RUN_BENCHMARK !== 'critic')('measures and publishes', () => {
    const third = resolve(ROOT, 'benchmark/critic/first-try-set-3.json');
    if (!existsSync(third)) writeFileSync(third, `${JSON.stringify(measure('set-3.json'), null, 1)}\n`);
    const rows = [
      { set: 1, when: 'first', score: read<Both>('first-try-set-1.json') },
      { set: 2, when: 'first', score: read<Both>('first-try-set-2.json') },
      { set: 3, when: 'first', score: read<Both>('first-try-set-3.json') },
      { set: 1, when: 'now', score: measure('set-1.json') },
      { set: 2, when: 'now', score: measure('set-2.json') },
    ];
    writeFileSync(FILE, `${JSON.stringify({ generatedAt: new Date().toISOString(), rows }, null, 1)}\n`);
  });

  it('publishes what the present rules really give, and the first tries as they were', () => {
    const file = JSON.parse(readFileSync(FILE, 'utf8')) as { rows: Array<{ set: number; when: string; score: Both }> };
    const row = (set: number, when: string): Both | undefined => file.rows.find((one) => one.set === set && one.when === when)?.score;
    expect(row(1, 'first')).toEqual(read('first-try-set-1.json'));
    expect(row(2, 'first')).toEqual(read('first-try-set-2.json'));
    expect(row(3, 'first')).toEqual(read('first-try-set-3.json'));
    expect(row(1, 'now')).toEqual(measure('set-1.json'));
    expect(row(2, 'now')).toEqual(measure('set-2.json'));
  });
});
