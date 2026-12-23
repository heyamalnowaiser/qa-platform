import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { it } from 'vitest';
import { runBugPart, runGeneralPart } from '../run';
import { VISIBLE_BENCHMARK } from '../visible';

/** Where the parts leave their counts for `benchmark.test.ts` to merge. Not committed. */
export const PARTS_DIR = resolve(import.meta.dirname, '..', '.parts');
const RUN = process.env.RUN_BENCHMARK === 'parts';

/** One slice of the benchmark as its own test file, so the slices run on separate CPU cores. */
export function benchmarkPart(appIndex: number, slice: number | 'general'): void {
  it.runIf(RUN)(
    `benchmark part ${appIndex}/${slice}`,
    async () => {
      const app = VISIBLE_BENCHMARK[appIndex];
      if (!app) throw new Error('no such app');
      const result = slice === 'general' ? await runGeneralPart(app) : await runBugPart(app, app.bugs.slice(slice * 4, slice * 4 + 4).map((b) => b.id), `bugs-${slice}`);
      mkdirSync(PARTS_DIR, { recursive: true });
      writeFileSync(resolve(PARTS_DIR, `${app.appId}-${result.part}.json`), `${JSON.stringify(result, null, 1)}\n`, 'utf8');
    },
    3_000_000,
  );
  it.skipIf(RUN)('is skipped unless the benchmark is being run', () => {});
}
