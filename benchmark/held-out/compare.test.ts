import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, it } from 'vitest';
import type { FreshOutcome } from '../../apps/web/src/corpus/fresh/judge';
import type { ExploreOutcome, JobResult } from './harness/engine';
import { HELD_OUT, LATER } from './harness/set';

/** Every single verdict of run 1 beside the same one of a later run. Nothing is measured or scored here. */
const RUN = process.env.HELD_STEP === 'compare';
const read = <T>(run: string, name: string): T => JSON.parse(readFileSync(resolve(HELD_OUT, 'results', run, name), 'utf8')) as T;

function moves(before: ReadonlyMap<string, string>, after: ReadonlyMap<string, string>): Array<{ from: string; to: string; ids: string[] }> {
  expect([...after.keys()].sort()).toEqual([...before.keys()].sort());
  const by = new Map<string, { from: string; to: string; ids: string[] }>();
  for (const [id, from] of before) {
    const to = after.get(id) as string;
    if (from === to) continue;
    const one = by.get(`${from}>${to}`) ?? { from, to, ids: [] };
    one.ids.push(id);
    by.set(`${from}>${to}`, one);
  }
  return [...by.values()].sort((a, b) => b.ids.length - a.ids.length);
}

it.runIf(RUN)('lists the verdicts that moved', () => {
  if (!LATER) throw new Error('Name the run to compare with run 1');
  const later: string = LATER;
  const target = resolve(HELD_OUT, 'results', later, 'compared.json');
  if (existsSync(target)) throw new Error('This run is already compared.');
  const map = <T>(run: string, name: string, id: (x: T) => string, value: (x: T) => string): Map<string, string> => {
    const list = read<T[]>(run, name);
    const out = new Map(list.map((x) => [id(x), value(x)]));
    expect(out.size).toBe(list.length);
    return out;
  };
  const both = <T>(name: string, id: (x: T) => string, value: (x: T) => string): ReturnType<typeof moves> => moves(map('run-1', name, id, value), map(later, name, id, value));
  const testId = (r: JobResult): string => `${r.kind} ${r.app} ${r.id} ${r.test}-${r.locale}`;
  const kinds = ['clean', 'bug', 'harmless', 'trap'] as const;
  const count = (run: string, kind: string): Record<string, number> => {
    const out: Record<string, number> = { passed: 0, failed: 0, blocked: 0, inconclusive: 0 };
    for (const r of read<JobResult[]>(run, 'tests.json')) if (r.kind === kind) out[r.result] = (out[r.result] ?? 0) + 1;
    return out;
  };
  const list = both<JobResult>('tests.json', testId, (r) => r.result);
  const compared = {
    verdicts: kinds.map((kind) => ({
      kind,
      before: count('run-1', kind),
      after: count(later, kind),
      moved: list.map((m) => ({ ...m, ids: m.ids.filter((id) => id.startsWith(`${kind} `)) })).filter((m) => m.ids.length > 0).map(({ from, to, ids }) => ({ from, to, count: ids.length, ids })),
    })),
    language: both<FreshOutcome>('language.json', (o) => o.id, (o) => o.verdict),
    exploring: both<ExploreOutcome>('explore.json', (e) => `${e.app} ${e.id} ${e.locale}`, (e) => JSON.stringify(e.findings.map((f) => `${f.code}|${f.detail}|${f.basis}`).sort())).map((m) => m.ids).flat(),
    localEngine: moves(new Map(read<{ tests: Array<{ id: string; engine: string }> }>('run-1', 'generated.json').tests.map((t) => [t.id, t.engine])), new Map(read<{ tests: Array<{ id: string; engine: string }> }>(later, 'generated.json').tests.map((t) => [t.id, t.engine]))),
  };
  writeFileSync(target, `${JSON.stringify(compared, null, 1)}\n`, 'utf8');
  // The Quality page gets counts only.
  const small = compared.verdicts.map(({ kind, before, after, moved }) => ({ kind, before, after, moved: moved.map(({ from, to, count: n }) => ({ from, to, count: n })) }));
  writeFileSync(resolve(HELD_OUT, '..', '..', `apps/web/public/quality/held-out-${later}-moved.json`), `${JSON.stringify({ verdicts: small }, null, 1)}\n`, 'utf8');
  console.warn(JSON.stringify(small, null, 1));
});
it.skipIf(RUN)('is skipped unless two runs are being compared', () => {});
