// The smoke suite (the code the Lab generated, on a computer and a phone size) fifty times in a row, and what came of it.
// Usage: node scripts/measure-smoke.mjs [rounds]   (after `npm run build`)
// QA_COMMIT names the measured commit when a temporary branch only adds the workflow that measures it.
// Every round runs once: nothing is repeated, chosen or left out. A round that left no report counts as failed.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const ROOT = resolve(import.meta.dirname, '..');
const OUT = join(ROOT, 'apps/web/public/quality/smoke.json');
const rounds = Number(process.argv[2] ?? 50);
if (!Number.isInteger(rounds) || rounds < 1) throw new Error('Usage: node scripts/measure-smoke.mjs [rounds]');
const playwright = (args, more = {}) => spawnSync(process.execPath, ['node_modules/@playwright/test/cli.js', 'test', '--retries=0', ...args], { cwd: ROOT, ...more });
// First the Lab writes the suite: what is replayed is its code of today, never files left from another day.
rmSync(join(ROOT, 'e2e/generated'), { recursive: true, force: true });
const made = playwright(['-c', 'e2e/playwright.lab.config.ts', '--project=desktop', '--reporter=line', '-g', 'example ".*" gives'], { stdio: 'inherit' });
if (made.status !== 0) throw new Error('The Lab could not write the suite');
const reports = mkdtempSync(join(tmpdir(), 'qa-smoke-'));
const failures = [];
let runs = 0;
let passed = 0;
let size = 0;
for (let round = 1; round <= rounds; round++) {
  const report = join(reports, `${round}.json`);
  playwright(['-c', 'e2e/playwright.generated.config.ts', '--reporter=json'], { stdio: 'ignore', env: { ...process.env, PLAYWRIGHT_JSON_OUTPUT_NAME: report } });
  const stats = existsSync(report) ? JSON.parse(readFileSync(report, 'utf8')).stats : null;
  const all = stats ? stats.expected + stats.unexpected + stats.flaky + stats.skipped : 0;
  size = Math.max(size, all);
  runs += all;
  passed += stats?.expected ?? 0;
  if (all === 0) failures.push(`round ${round}: no report`);
  else if (stats.expected < all) failures.push(`round ${round}: ${all - stats.expected} of ${all} did not pass`);
  console.log(`round ${round}: ${stats?.expected ?? 0} of ${all}`);
}
runs += failures.filter((one) => one.endsWith('no report')).length * size;
if (runs === 0) throw new Error('No round left a report');
const value = Math.floor((passed / runs) * 1000) / 10;
const commit = process.env.QA_COMMIT ?? spawnSync('git', ['rev-parse', 'HEAD'], { cwd: ROOT, encoding: 'utf8' }).stdout.trim();
writeFileSync(OUT, `${JSON.stringify({ generatedAt: new Date().toISOString(), commit, rounds, measures: [{ id: 'smoke', unit: 'percent', value, sample: runs, target: { op: 'at-least', value: 99 }, met: value >= 99, failures }] }, null, 1)}\n`);
rmSync(reports, { recursive: true, force: true });
console.log(`SMOKE ${passed} of ${runs} runs in ${rounds} rounds passed`);
