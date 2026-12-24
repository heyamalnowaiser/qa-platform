// The held-out benchmark.  Usage: node benchmark/held-out/run.mjs [--dry] [set|score|publish]
//   set      checks the set against the demo apps, without the engine
//   score    measures everything once; refuses if the set is not committed or was already scored
//   publish  turns the stored run into the numbers on the Quality page
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const HERE = import.meta.dirname;
const ROOT = resolve(HERE, '..', '..');
const dry = process.argv.includes('--dry');
const what = process.argv.slice(2).find((arg) => !arg.startsWith('--')) ?? 'set';
const OUT = resolve(HERE, '.out', dry ? 'dry' : 'run');
const PATHS = { set: ['set.test'], engine: ['parts/tests', 'parts/language', 'parts/safety'], explore: ['parts/explore'], browser: ['parts/browser'], 'safety-browser': ['parts/browser'], publish: ['publish.test'] };

function step(name) {
  console.log(`\n== ${name}${dry ? ' (dry)' : ''} ==`);
  const paths = PATHS[name].map((path) => `benchmark/held-out/${path}`);
  const done = spawnSync('npx', ['vitest', 'run', '-c', 'benchmark/held-out/vitest.config.ts', ...paths], { cwd: ROOT, stdio: 'inherit', shell: true, env: { ...process.env, HELD_STEP: name, ...(dry ? { HELD_SET: 'dry' } : {}) } });
  if (done.status !== 0) {
    console.error(`The step "${name}" broke.`);
    process.exit(1);
  }
}

if (what === 'score') {
  if (!dry && (existsSync(resolve(HERE, 'results')) || existsSync(resolve(OUT, 'meta.json')))) throw new Error('This set was already scored. A second run needs a broken harness or environment, a written reason, and the first result kept.');
  if (dry) rmSync(OUT, { recursive: true, force: true });
  mkdirSync(OUT, { recursive: true });
  const commit = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: ROOT, encoding: 'utf8' }).trim();
  const startedAt = new Date().toISOString();
  writeFileSync(resolve(OUT, 'meta.json'), `${JSON.stringify({ commit, startedAt }, null, 1)}\n`);
  // Sequential, so the real-browser parts are not slowed down by the others.
  for (const name of ['engine', 'explore', 'safety-browser', 'browser']) step(name);
  writeFileSync(resolve(OUT, 'meta.json'), `${JSON.stringify({ commit, startedAt, finishedAt: new Date().toISOString() }, null, 1)}\n`);
} else step(what);
