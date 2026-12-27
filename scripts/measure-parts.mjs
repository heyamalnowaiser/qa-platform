// Measures the tester personalities or the failure simulation with several programs side by side, then joins what they found.
// Usage: node scripts/measure-parts.mjs personas|failures [programs]   (after `npm run build` and `npm run build:local`)
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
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
await Promise.all(Array.from({ length: parts }, (_, i) => run({ MEASURE_SHARD: `${i}/${parts}` }, false)));
// A part counts when it wrote down what it measured, which is the last thing it does. Without all of them there is no result.
const missing = Array.from({ length: parts }, (_, i) => i).filter((i) => !existsSync(join(raw, `${i}.json`)));
if (missing.length > 0) {
  console.error(`These parts did not finish: ${missing.join(', ')}. What the others measured is kept in ${raw}`);
  process.exitCode = 1;
} else {
  process.exitCode = await run({}, true);
  rmSync(raw, { recursive: true, force: true });
}
