// Turns the real Playwright reports from this run into the JSON and
// screenshots that the site's "Cloud runs" page shows. Nothing is invented:
// if a report is missing, the script fails.
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const ROOT = resolve(import.meta.dirname, '..');
const RESULTS = resolve(ROOT, 'e2e/.results');
const OUT = resolve(ROOT, 'apps/web/dist/cloud');
const STATUS = { expected: 'passed', unexpected: 'failed', flaky: 'flaky', skipped: 'skipped' };

rmSync(OUT, { recursive: true, force: true });
mkdirSync(resolve(OUT, 'evidence'), { recursive: true });

let shots = 0;
function collect(suite, tests) {
  for (const spec of suite.specs ?? []) {
    for (const test of spec.tests ?? []) {
      const last = test.results?.at(-1);
      const entry = { title: `[${test.projectName}] ${spec.title}`, status: STATUS[test.status] ?? 'other', durationMs: last?.duration ?? 0 };
      const shot = last?.attachments?.find((a) => a.name === 'screenshot' && a.path && existsSync(a.path));
      if (shot) {
        const name = `shot-${String(++shots).padStart(3, '0')}.png`;
        copyFileSync(shot.path, resolve(OUT, 'evidence', name));
        entry.screenshot = `evidence/${name}`;
      }
      tests.push(entry);
    }
  }
  for (const child of suite.suites ?? []) collect(child, tests);
}

const suites = [];
for (const id of ['lab', 'generated', 'parity']) {
  const file = resolve(RESULTS, `${id}.json`);
  if (!existsSync(file)) throw new Error(`Missing Playwright report: ${file}`);
  const report = JSON.parse(readFileSync(file, 'utf8'));
  const tests = [];
  for (const suite of report.suites ?? []) collect(suite, tests);
  if (tests.length === 0) throw new Error(`Report "${id}" contains no tests`);
  suites.push({ id, tests });
}

const all = suites.flatMap((s) => s.tests);
const passed = all.filter((t) => t.status === 'passed').length;
const failed = all.filter((t) => t.status === 'failed').length;
const repo = process.env.GITHUB_REPOSITORY ?? '';
const sha = process.env.GITHUB_SHA ?? 'local';
const server = process.env.GITHUB_SERVER_URL ?? 'https://github.com';
const results = {
  generatedAt: new Date().toISOString(),
  commit: sha,
  commitUrl: repo ? `${server}/${repo}/commit/${sha}` : '',
  runUrl: repo && process.env.GITHUB_RUN_ID ? `${server}/${repo}/actions/runs/${process.env.GITHUB_RUN_ID}` : '',
  suites,
  totals: { passed, failed, other: all.length - passed - failed, total: all.length },
};
writeFileSync(resolve(OUT, 'results.json'), `${JSON.stringify(results, null, 2)}\n`);
console.log(`Cloud results written: ${passed} passed, ${failed} failed, ${all.length} total, ${shots} screenshots.`);

// The Quality page also shows whether the Lab and the generated code agreed in this very run.
const parityFile = resolve(RESULTS, 'parity-summary.json');
const qualityFile = resolve(ROOT, 'apps/web/dist/quality/results.json');
if (existsSync(parityFile) && existsSync(qualityFile)) {
  const parity = JSON.parse(readFileSync(parityFile, 'utf8'));
  const quality = JSON.parse(readFileSync(qualityFile, 'utf8'));
  const value = parity.compared === 0 ? 0 : Math.round((parity.same / parity.compared) * 1000) / 10;
  quality.measures = quality.measures.filter((m) => m.id !== 'parity');
  quality.measures.push({ id: 'parity', unit: 'percent', value, sample: parity.compared, target: { op: 'exactly', value: 100 }, met: value === 100, failures: parity.mismatches });
  writeFileSync(qualityFile, `${JSON.stringify(quality, null, 2)}\n`);
  console.log(`Quality page: parity ${value}% of ${parity.compared} runs.`);
}
