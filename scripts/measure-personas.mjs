// Measures the tester personalities with several programs side by side, then joins what they found.
// Usage: node scripts/measure-personas.mjs [programs]   (after `npm run build` and `npm run build:local`)
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { availableParallelism, tmpdir } from 'node:os';
import { join } from 'node:path';

const parts = Number(process.argv[2]) || Math.max(1, Math.min(6, Math.floor(availableParallelism() / 3)));
const raw = mkdtempSync(join(tmpdir(), 'qa-persona-parts-'));
const run = (more, show) =>
  new Promise((done) => {
    const child = spawn('npx', ['vitest', 'run', 'e2e/engine/persona-measure'], { shell: true, stdio: show ? 'inherit' : ['ignore', 'ignore', 'inherit'], env: { ...process.env, RUN_BENCHMARK: 'personas', PERSONA_RAW: raw, ...more } });
    child.on('close', (code) => done(code ?? 1));
  });
try {
  const codes = await Promise.all(Array.from({ length: parts }, (_, i) => run({ PERSONA_SHARD: `${i}/${parts}` }, false)));
  if (codes.some((code) => code !== 0)) throw new Error(`A part did not finish: ${codes.join(', ')}`);
  process.exitCode = await run({}, true);
} finally {
  rmSync(raw, { recursive: true, force: true });
}
