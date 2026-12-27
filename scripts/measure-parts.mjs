// Measures the tester personalities or the failure simulation with several programs side by side, then joins what they found.
// Usage: node scripts/measure-parts.mjs personas|failures [programs]   (after `npm run build` and `npm run build:local`)
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { availableParallelism, tmpdir } from 'node:os';
import { join } from 'node:path';

const FILES = { personas: 'e2e/engine/persona-measure', failures: 'e2e/engine/failure-measure' };
const what = process.argv[2];
if (!Object.hasOwn(FILES, what)) throw new Error(`Usage: node scripts/measure-parts.mjs ${Object.keys(FILES).join('|')} [programs]`);
const parts = Number(process.argv[3]) || Math.max(1, Math.min(6, Math.floor(availableParallelism() / 3)));
const raw = mkdtempSync(join(tmpdir(), `qa-${what}-parts-`));
const run = (more, show) =>
  new Promise((done) => {
    const child = spawn('npx', ['vitest', 'run', FILES[what]], { shell: true, stdio: show ? 'inherit' : ['ignore', 'ignore', 'inherit'], env: { ...process.env, RUN_BENCHMARK: what, MEASURE_RAW: raw, ...more } });
    child.on('close', (code) => done(code ?? 1));
  });
try {
  const codes = await Promise.all(Array.from({ length: parts }, (_, i) => run({ MEASURE_SHARD: `${i}/${parts}` }, false)));
  if (codes.some((code) => code !== 0)) throw new Error(`A part did not finish: ${codes.join(', ')}`);
  process.exitCode = await run({}, true);
} finally {
  rmSync(raw, { recursive: true, force: true });
}
