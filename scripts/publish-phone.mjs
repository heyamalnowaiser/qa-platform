// Puts recorded rounds of one phone on the site: node scripts/publish-phone.mjs android|ios <folder with the downloaded artifacts>
// The folder holds one folder per round and language, "<phone>-<round>-<ar|en>", as the workflow of that phone uploads them,
// directly or inside the folder of an artifact (one Mac runs several rounds).
// Nothing is chosen or left out: every round and every result that was not as expected is written down,
// and a job that left no result counts as a failure. Pictures, videos and logs come from round 1, plus
// those of every unexpected result.
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

const ROOT = resolve(import.meta.dirname, '..');
const phone = process.argv[2];
if (phone !== 'android' && phone !== 'ios') throw new Error('Say which phone: android or ios');
const OUT = resolve(ROOT, 'apps/web/public', phone);
const from = resolve(process.argv[3] ?? '');
const wanted = Number(process.argv[4] ?? 10);
if (!process.argv[3] || !existsSync(from)) throw new Error('Give the folder with the downloaded artifacts');

const read = (path) => JSON.parse(readFileSync(path, 'utf8'));
const places = [from, ...readdirSync(from, { withFileTypes: true }).filter((entry) => entry.isDirectory()).map((entry) => join(from, entry.name))];
const shards = [];
const missing = [];
for (let round = 1; round <= wanted; round++) {
  for (const locale of ['ar', 'en']) {
    const name = `${phone}-${round}-${locale}`;
    const dir = places.map((place) => join(place, name)).find((path) => existsSync(join(path, 'result.json')));
    if (dir) shards.push({ round, locale, dir, data: read(join(dir, 'result.json')) });
    else missing.push({ round, locale });
  }
}
const first = shards[0]?.data;
if (!first) throw new Error('No results found');
for (const { data, dir } of shards) if (data.commit !== first.commit || data.runUrl !== first.runUrl) throw new Error(`${dir} belongs to another run`);

rmSync(OUT, { recursive: true, force: true });
/** Copies one recorded test with its pictures and video. Everything keeps the folder of its round. */
function keep(shard, key, film) {
  const file = join(shard.dir, 'runs', `${key}.json`);
  if (!existsSync(file)) return undefined;
  const detail = read(file);
  const copy = (path) => {
    const to = join(OUT, `r${shard.round}`, path);
    mkdirSync(dirname(to), { recursive: true });
    copyFileSync(join(shard.dir, path), to);
    return `r${shard.round}/${path}`;
  };
  for (const attempt of detail.tries) for (const step of attempt.steps) if (step.shot) step.shot = copy(step.shot);
  if (detail.video && film && existsSync(join(shard.dir, detail.video))) detail.video = copy(detail.video);
  else delete detail.video;
  const code = join(shard.dir, 'code', `${key}.test.mjs`);
  if (existsSync(code)) detail.code = readFileSync(code, 'utf8');
  const to = `r${shard.round}/runs/${key}.json`;
  mkdirSync(dirname(join(OUT, to)), { recursive: true });
  writeFileSync(join(OUT, to), `${JSON.stringify(detail)}\n`);
  return to;
}

const tests = new Map();
const code = new Map();
const unexpected = missing.map(({ round, locale }) => ({ round, kind: 'job', key: `round ${round}, ${locale}`, said: 'This job left no result.' }));
for (const shard of shards) {
  for (const one of shard.data.tests) {
    const { key, locale, title, skill, purpose, bug, expected, videoLeftOut } = one;
    const entry = tests.get(key) ?? { key, locale, title, skill, purpose, ...(bug ? { bug } : {}), expected, ...(videoLeftOut ? { videoLeftOut } : {}), results: [], met: 0, longestMs: 0 };
    entry.results.push(one.result);
    entry.met += one.met ? 1 : 0;
    entry.longestMs = Math.max(entry.longestMs, one.durationMs);
    if (shard.round === 1) entry.detail = keep(shard, key, true);
    tests.set(key, entry);
    if (!one.met) unexpected.push({ round: shard.round, kind: 'test', key, title, expected, result: one.result, reason: one.reason, ...(one.failedStep ? { failedStep: one.failedStep } : {}), ...(one.said ? { said: one.said } : {}), detail: shard.round === 1 ? entry.detail : keep(shard, key, true) });
  }
  for (const one of shard.data.code) {
    const entry = code.get(one.key) ?? { key: one.key, ...(one.bug ? { bug: one.bug } : {}), expected: one.expected, results: [], met: 0 };
    entry.results.push(one.result);
    entry.met += one.met ? 1 : 0;
    code.set(one.key, entry);
    if (!one.met) unexpected.push({ round: shard.round, kind: 'code', key: one.key, expected: one.expected, result: one.result, said: one.said ?? '' });
  }
}
const list = [...tests.values()];
const scripts = [...code.values()];
const sum = (items) => ({ met: items.reduce((n, one) => n + one.met, 0), of: items.reduce((n, one) => n + one.results.length, 0), kinds: items.length });
const rounds = [];
for (let round = 1; round <= wanted; round++) {
  const mine = shards.filter((shard) => shard.round === round);
  const all = mine.flatMap((shard) => [...shard.data.tests, ...shard.data.code]);
  rounds.push({ round, jobs: mine.length, met: all.filter((one) => one.met).length, of: all.length, minutes: Math.round((Math.max(0, ...mine.map((shard) => shard.data.durationMs)) / 60000) * 10) / 10, restarts: mine.flatMap((shard) => shard.data.restarts) });
}
const results = {
  recordedAt: first.startedAt,
  commit: first.commit,
  runUrl: first.runUrl,
  device: first.device,
  measures: {
    correct: sum(list.filter((one) => one.purpose === 'correct')),
    bugs: sum(list.filter((one) => one.purpose === 'bug')),
    rules: sum(list.filter((one) => one.purpose === 'rule')),
    code: sum(scripts.filter((one) => !one.bug)),
    codeBugs: sum(scripts.filter((one) => one.bug)),
  },
  rounds,
  unexpected,
  tests: list,
  code: scripts,
};
writeFileSync(join(OUT, 'results.json'), `${JSON.stringify(results, null, 1)}\n`);
let files = 0;
const count = (dir) => { for (const entry of readdirSync(dir, { withFileTypes: true })) if (entry.isDirectory()) count(join(dir, entry.name)); else files++; };
count(OUT);
console.log(`${phone} results written: ${files} files. Measures: ${JSON.stringify(results.measures)}. Not as expected: ${unexpected.length}.`);
