// The Lab and the code it generates must give the same verdict for the same test.
// e2e/lab/parity.spec.ts ran each case in the Lab and saved its code and verdict.
// This script runs that code with real Playwright and compares. Any difference fails.
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const ROOT = resolve(import.meta.dirname, '..');
const DIR = resolve(ROOT, 'e2e/parity');
const REPORT = resolve(ROOT, 'e2e/.results/parity.json');

const cases = existsSync(DIR) ? readdirSync(DIR).filter((f) => f.endsWith('.json')).map((f) => JSON.parse(readFileSync(resolve(DIR, f), 'utf8'))) : [];
if (cases.length === 0) throw new Error('No parity cases were recorded. Run the Lab suite first.');

// Failing tests are expected here, so the exit code of this run is not the answer.
// Generated code reports "inconclusive" by stopping as skipped (a check held after a click the app never reacted to).
spawnSync('npx', ['playwright', 'test', '-c', 'e2e/playwright.parity.config.ts'], { cwd: ROOT, stdio: 'inherit', shell: true });
if (!existsSync(REPORT)) throw new Error('Playwright wrote no parity report.');

const outcomes = new Map();
function collect(suite) {
  for (const spec of suite.specs ?? []) {
    const id = String(spec.file ?? suite.file ?? '').replace(/\\/g, '/').split('/').pop().replace(/\.spec\.ts$/, '');
    for (const test of spec.tests ?? []) {
      const list = outcomes.get(id) ?? [];
      list.push({ project: test.projectName, code: test.status === 'expected' ? 'passed' : test.status === 'unexpected' ? 'failed' : test.status === 'skipped' ? 'inconclusive' : test.status });
      outcomes.set(id, list);
    }
  }
  for (const child of suite.suites ?? []) collect(child);
}
for (const suite of JSON.parse(readFileSync(REPORT, 'utf8')).suites ?? []) collect(suite);

const mismatches = [];
let compared = 0;
for (const item of cases) {
  const runs = outcomes.get(item.id) ?? [];
  if (runs.length === 0) mismatches.push(`${item.id}: the generated code did not run`);
  for (const run of runs) {
    compared++;
    if (run.code !== item.lab) mismatches.push(`${item.id} [${run.project}]: Lab ${item.lab}, generated code ${run.code} - ${item.text}`);
  }
}
const summary = { cases: cases.length, compared, same: compared - mismatches.filter((m) => !m.includes('did not run')).length, mismatches };
writeFileSync(resolve(ROOT, 'e2e/.results/parity-summary.json'), `${JSON.stringify(summary, null, 2)}\n`);
console.log(`Parity: ${summary.same} of ${compared} runs gave the same verdict in the Lab and in the generated code (${cases.length} cases).`);
if (mismatches.length > 0) {
  console.error(mismatches.join('\n'));
  process.exit(1);
}
