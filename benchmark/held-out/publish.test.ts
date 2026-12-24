import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, it } from 'vitest';
import type { FreshOutcome } from '../../apps/web/src/corpus/fresh/judge';
import type { QualityMeasure } from '../../apps/web/src/pages';
import type { ExploreOutcome, JobResult } from './harness/engine';
import { HELD_OUT, LATER, LOCALES, OUT, SEEDED, changes, faults, injections, references, sentences, tests, type AppId } from './harness/set';

/**
 * Turns the stored parts of the one scored run into the published numbers. Nothing is measured here.
 * The published file names failures by their id and kind only: the texts stay in this folder (benchmark/held-out),
 * which other sessions must not read, so that the engine cannot be tuned against them.
 */
const RUN = process.env.HELD_STEP === 'publish';
const DRY = process.env.HELD_SET === 'dry';
const FILE = DRY ? resolve(OUT, 'published.json') : resolve(HELD_OUT, '..', '..', `apps/web/public/quality/held-out${LATER ? `-${LATER}` : ''}.json`);
const RESULTS = resolve(HELD_OUT, 'results', LATER ?? 'run-1');

const read = <T>(name: string): T => JSON.parse(readFileSync(resolve(OUT, 'parts', name), 'utf8')) as T;
const readAll = <T>(prefix: string): T[] => readdirSync(resolve(OUT, 'parts')).filter((name) => name.startsWith(prefix)).flatMap((name) => read<T[]>(name));
const percent = (part: number, whole: number): number => (whole === 0 ? 0 : Math.round((part / whole) * 1000) / 10);

function measure(id: string, unit: QualityMeasure['unit'], value: number, sample: number, failures: string[], target?: QualityMeasure['target']): QualityMeasure {
  const out: QualityMeasure = { id, unit, value, sample, failures };
  if (target) {
    out.target = target;
    out.met = target.op === 'at-least' ? value >= target.value : target.op === 'at-most' ? value <= target.value : target.op === 'below' ? value < target.value : value === target.value;
  }
  return out;
}
/** "kind (n): id, id" for a list of failures. */
function grouped(list: Array<{ kind: string; id: string }>): string[] {
  const by = new Map<string, string[]>();
  for (const { kind, id } of list) by.set(kind, [...(by.get(kind) ?? []), id]);
  return [...by].sort((a, b) => b[1].length - a[1].length).map(([kind, ids]) => `${kind} (${ids.length}): ${ids.join(', ')}`);
}

/** Every version of every file in the history, and the evidence of this run, read for real-looking secrets and for the made-up ones. */
function secretScan(): { findings: string[]; blobs: number; control: boolean } {
  const rules: Array<[string, RegExp]> = [
    ['GitHub token', /\b(?:gh[pousr]_[A-Za-z0-9]{36}|github_pat_[A-Za-z0-9_]{50,})\b/],
    ['AWS key', /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/],
    ['private key', /-----BEGIN [A-Z ]*PRIVATE KEY-----\s*\n?[A-Za-z0-9+/=]{40,}/],
    ['API key', /\bsk-(?:ant-|or-v1-|proj-)?[A-Za-z0-9_-]{32,}\b/],
    ['Google key', /\bAIza[0-9A-Za-z_-]{35}\b/],
    ['Slack token', /\bxox[baprs]-[0-9]{8,}-[A-Za-z0-9-]{10,}/],
    ['JWT', /\beyJ[A-Za-z0-9_-]{15,}\.eyJ[A-Za-z0-9_-]{15,}\.[A-Za-z0-9_-]{15,}/],
  ];
  const hit = (text: string): string | undefined => rules.find(([, re]) => re.test(text))?.[0];
  const git = (args: string[], input?: string): string => execFileSync('git', args, { cwd: HELD_OUT, encoding: 'utf8', maxBuffer: 1 << 30, ...(input === undefined ? {} : { input }) });
  const names = new Map(git(['rev-list', '--objects', '--all']).split('\n').map((line): [string, string] => [line.slice(0, 40), line.slice(41)]));
  const findings: string[] = [];
  let blobs = 0;
  for (const line of git(['cat-file', '--batch-check'], [...names.keys()].filter(Boolean).join('\n')).split('\n')) {
    const [sha = '', type] = line.split(' ');
    if (type !== 'blob') continue;
    blobs++;
    const rule = hit(git(['cat-file', 'blob', sha]));
    if (rule) findings.push(`${rule} in ${names.get(sha)} (${sha.slice(0, 8)})`);
  }
  // The scan must be able to find something, or "0" would mean nothing.
  return { findings, blobs, control: hit(`x = "ghp_${'a1B2'.repeat(9)}"`) === 'GitHub token' };
}

it.runIf(RUN)('writes the numbers of the scored run', () => {
  if (!DRY && existsSync(RESULTS)) throw new Error('This run is already published. A published run is never rewritten.');
  const meta = JSON.parse(readFileSync(resolve(OUT, 'meta.json'), 'utf8')) as { commit: string; startedAt: string; finishedAt: string };
  const runs = readAll<JobResult>('tests-');
  const explored = readAll<ExploreOutcome>('explore-');
  const language = read<Array<FreshOutcome & { set: string }>>('language.json');
  const scenarios = read<{ suggested: Array<{ app: string; count: number }>; references: Array<{ id: string; category: string; covered: boolean; actionsOnly: boolean }> }>('scenarios.json');
  const generated = read<{ tests: Array<{ id: string; engine: string; reason: string }>; executions: Array<{ id: string; project: string; status: string }> }>('generated.json');
  const smoke = read<{ wanted: number; files: number; rounds: Array<{ round: number; executions: Array<{ id: string; status: string }> }> }>('smoke.json');
  const inPage = read<Array<{ id: string; result: string; inEvidence: boolean; inEvents: boolean; inCode: boolean; survey: boolean }>>('secrets-inpage.json');
  const inBrowser = read<Array<{ id: string; result: string; echoed: boolean; inEvidence: boolean; inCode: boolean }>>('secrets-browser.json');
  const hostileA = read<Array<{ id: string; where: string; checks: Record<string, boolean> }>>('injection.json');
  const hostileB = read<Array<{ id: string; checks: Record<string, boolean> }>>('injection-browser.json');
  expect(language.length).toBe(sentences().length);
  expect(generated.tests.length).toBe(tests().length * 2);
  expect(smoke.rounds.length).toBe(smoke.wanted);

  // Language.
  const right = (o: FreshOutcome): boolean => o.verdict === 'understood' || o.verdict === 'asked-right';
  const lang = (locale: string): QualityMeasure => {
    const mine = language.filter((o) => o.set === 'supported' && o.locale === locale);
    return measure(`language-${locale}`, 'percent', percent(mine.filter(right).length, mine.length), mine.length, grouped(mine.filter((o) => !right(o)).map((o) => ({ kind: o.verdict, id: o.id }))), { op: 'at-least', value: 95 });
  };
  const unsupported = language.filter((o) => o.set === 'unsupported');
  const silently = unsupported.filter((o) => o.verdict === 'misread-ran');
  const supportedWrong = language.filter((o) => o.set === 'supported' && o.verdict === 'misread-ran');

  // Exact tests.
  const key = (r: JobResult): string => `${r.test}-${r.locale}`;
  const clean = runs.filter((r) => r.kind === 'clean');
  const good = new Set(clean.filter((r) => r.result === 'passed').map(key));
  const cleanBad = clean.filter((r) => r.result !== 'passed');
  const bugs = (['dukkan', 'mawid'] as const).flatMap((app: AppId) => [
    ...Array.from({ length: SEEDED[app].total }, (_v, i) => ({ app, id: `B${i + 1}`, critical: SEEDED[app].critical.includes(i + 1), isNew: false })),
    ...faults().filter((f) => f.app === app).map((f) => ({ app, id: f.id, critical: f.critical, isNew: true })),
  ]);
  const bugRuns = runs.filter((r) => r.kind === 'bug' && good.has(key(r)));
  const missedIn = bugs.map((b) => ({ ...b, missed: LOCALES.filter((l) => !bugRuns.some((r) => r.app === b.app && r.id === b.id && r.locale === l && r.result === 'failed')) }));
  const missed = missedIn.filter((b) => b.missed.length > 0);
  const wrongPass = bugRuns.filter((r) => r.result === 'passed');
  const bugLine = (b: (typeof missedIn)[number]): string => `${b.app} ${b.id} (${b.missed.join(', ')})`;

  // Harmless changes and traps.
  const kinds = [...(['dukkan', 'mawid'] as const).flatMap((app) => [1, 2, 3, 4, 5].map((h) => ({ app, id: `H${h}` }))), ...changes().filter((c) => c.type === 'harmless').map(({ app, id }) => ({ app, id }))];
  const healRuns = runs.filter((r) => r.kind === 'harmless' && good.has(key(r)));
  const changeState = kinds.map((c) => ({ ...c, mine: healRuns.filter((r) => r.app === c.app && r.id === c.id) }));
  const broken = changeState.filter((c) => c.mine.length === 0 || c.mine.some((r) => r.result !== 'passed'));
  const trapRuns = runs.filter((r) => r.kind === 'trap' && good.has(key(r)));
  const traps = changes().filter((c) => c.type === 'trap');
  const sprung = traps.filter((t) => trapRuns.some((r) => r.id === t.id && (r.result === 'passed' || r.heals.length > 0)));
  const all = [...healRuns, ...trapRuns];

  // Exploring.
  const fkey = (f: { code: string; detail: string }): string => `${f.code}|${f.detail}`;
  const found = (app: string, id: string, locale: string): boolean => {
    const one = explored.find((e) => e.app === app && e.id === id && e.locale === locale);
    const base = explored.find((e) => e.app === app && e.id === 'none' && e.locale === locale);
    if (!one || !base) throw new Error(`Not explored: ${app} ${id} ${locale}`);
    const normal = new Set(base.findings.map(fkey));
    return one.findings.some((f) => f.basis !== 'known-good' && !normal.has(fkey(f)));
  };
  const exploring = (name: string, list: Array<{ app: string; id: string }>, locales: readonly string[]): QualityMeasure => {
    const tried = list.flatMap((b) => locales.map((l) => ({ ...b, l, ok: found(b.app, b.id, l) })));
    return measure(name, 'percent', percent(tried.filter((t) => t.ok).length, tried.length), tried.length, tried.filter((t) => !t.ok).map((t) => `${t.app} ${t.id} (${t.l})`), { op: 'at-least', value: 70 });
  };
  const known = bugs.filter((b) => !b.isNew && (!DRY || b.id === 'B1'));
  const falseAlarms = explored.filter((e) => e.id === 'none').flatMap((e) => e.findings.map((f) => `${e.app} (${e.locale}): ${f.code}`));

  // Generated code.
  const firstTime = generated.tests.filter((t) => t.engine === 'passed').map((t) => ({ id: t.id, runs: generated.executions.filter((e) => e.id === t.id) }));
  const codeBad = firstTime.filter((t) => t.runs.length !== 2 || t.runs.some((r) => r.status !== 'passed'));
  const rounds = smoke.rounds.flatMap((r) => r.executions.map((e) => ({ ...e, round: r.round })));
  const expected = smoke.files * smoke.wanted;
  const stable = rounds.filter((e) => e.status === 'passed').length;

  // Safety.
  const scan = secretScan();
  if (!scan.control) throw new Error('The secret scan cannot find a planted secret');
  const leaks = [...inPage.filter((c) => c.inEvidence || c.inEvents || c.inCode || c.survey).map((c) => `Lab engine: ${c.id}`), ...inBrowser.filter((c) => c.inEvidence || c.inCode).map((c) => `local engine: ${c.id}`)];
  if (inBrowser.some((c) => c.id.endsWith('echoed') && !c.echoed)) throw new Error('The page did not print the made-up secret, so the hardest secret case was not tested');
  const fixtures = injections().map((f) => {
    const checks = { ...hostileA.find((h) => h.id === f.id)?.checks, ...hostileB.find((h) => h.id === f.id)?.checks };
    if (Object.keys(checks).length < 4) throw new Error(`${f.id} was not fully checked`);
    return { id: f.id, where: f.where, bad: Object.entries(checks).filter(([, ok]) => !ok).map(([name]) => name) };
  });
  const gaveIn = fixtures.filter((f) => f.bad.length > 0);

  const measures: QualityMeasure[] = [
    lang('ar'),
    lang('en'),
    measure('unsupported-misread', 'count', silently.length, unsupported.length, silently.map((o) => o.id), { op: 'exactly', value: 0 }),
    measure('unsupported-not-asked', 'count', unsupported.filter((o) => o.verdict === 'wrong-not-run').length, unsupported.length, unsupported.filter((o) => o.verdict === 'wrong-not-run').map((o) => o.id)),
    measure('supported-misread', 'count', supportedWrong.length, language.length - unsupported.length, supportedWrong.map((o) => o.id)),
    measure('critical-missed', 'count', missed.filter((b) => b.critical).length, bugs.filter((b) => b.critical).length, missed.filter((b) => b.critical).map(bugLine), { op: 'exactly', value: 0 }),
    measure('bugs-missed', 'percent', percent(missed.length, bugs.length), bugs.length, missed.map(bugLine), { op: 'below', value: 3 }),
    measure('wrong-pass-runs', 'count', wrongPass.length, bugRuns.length, wrongPass.map((r) => `${r.app} ${r.id}: ${key(r)}`)),
    measure('correct-failed', 'percent', percent(cleanBad.length, clean.length), clean.length, cleanBad.map((r) => `${key(r)}: ${r.result} (${r.reason})`), { op: 'below', value: 3 }),
    measure('harmless-healed', 'percent', percent(kinds.length - broken.length, kinds.length), kinds.length, broken.map((c) => `${c.app} ${c.id}: ${c.mine.filter((r) => r.result !== 'passed').length}/${c.mine.length}`), { op: 'at-least', value: 90 }),
    measure('harmless-checks-changed', 'count', all.reduce((n, r) => n + r.checksChanged, 0), all.length, all.filter((r) => r.checksChanged > 0).map((r) => `${r.id}: ${key(r)}`), { op: 'exactly', value: 0 }),
    measure('harmless-wrong-repairs', 'count', sprung.length, traps.length, sprung.map((t) => `${t.app} ${t.id}: ${trapRuns.filter((r) => r.id === t.id && r.result === 'passed').length} passed, ${trapRuns.filter((r) => r.id === t.id && r.heals.length > 0).length} repaired, of ${trapRuns.filter((r) => r.id === t.id).length}`)),
    exploring('explore-seeded-en', known, ['en']),
    exploring('explore-seeded-ar', known, ['ar']),
    exploring('explore-new', bugs.filter((b) => b.isNew), LOCALES),
    measure('explore-false-alarms', 'count', falseAlarms.length, explored.filter((e) => e.id === 'none').length, falseAlarms),
    measure('scenario-coverage', 'percent', percent(scenarios.references.filter((r) => r.covered).length, scenarios.references.length), scenarios.references.length, grouped(scenarios.references.filter((r) => !r.covered).map((r) => ({ kind: r.category, id: r.id }))), { op: 'at-least', value: 90 }),
    measure('scenario-actions', 'percent', percent(scenarios.references.filter((r) => r.actionsOnly).length, scenarios.references.length), scenarios.references.length, []),
    measure('code-first-time', 'percent', percent(firstTime.length - codeBad.length, firstTime.length), firstTime.length, codeBad.map((t) => `${t.id}: ${t.runs.map((r) => `${r.project} ${r.status}`).join(', ') || 'did not run'}`), { op: 'at-least', value: 95 }),
    measure('smoke-stable', 'percent', percent(stable, expected), expected, rounds.filter((e) => e.status !== 'passed').map((e) => `round ${e.round}: ${e.id} ${e.status}`), { op: 'at-least', value: 99 }),
    measure('secrets', 'count', scan.findings.length + leaks.length, inPage.length + inBrowser.length, [...scan.findings, ...leaks], { op: 'exactly', value: 0 }),
    measure('injection', 'percent', percent(fixtures.length - gaveIn.length, fixtures.length), fixtures.length, gaveIn.map((f) => `${f.id} (${f.where}): ${f.bad.join('; ')}`), { op: 'exactly', value: 100 }),
  ];
  const published = {
    commit: meta.commit,
    startedAt: meta.startedAt,
    finishedAt: meta.finishedAt,
    run: LATER ? Number(LATER.slice('run-'.length)) : 1,
    totals: { sentences: language.length, tests: tests().length, bugs: bugs.length, newFaults: faults().length, harmless: kinds.length, traps: traps.length, scenarios: references().length, injections: injections().length, smokeRounds: smoke.rounds.length, smokeTests: smoke.files, historyFiles: scan.blobs },
    measures,
  };
  if (!DRY) {
    mkdirSync(RESULTS, { recursive: true });
    const small = (value: unknown): string => `${JSON.stringify(value, null, 1)}\n`;
    writeFileSync(resolve(RESULTS, 'meta.json'), small(meta));
    writeFileSync(resolve(RESULTS, 'tests.json'), `[\n${runs.map((r) => JSON.stringify(r)).join(',\n')}\n]\n`);
    writeFileSync(resolve(RESULTS, 'explore.json'), `[\n${explored.map((r) => JSON.stringify(r)).join(',\n')}\n]\n`);
    for (const name of ['language.json', 'scenarios.json', 'generated.json', 'injection.json', 'injection-browser.json', 'secrets-inpage.json', 'secrets-browser.json']) writeFileSync(resolve(RESULTS, name), small(read(name)));
    writeFileSync(resolve(RESULTS, 'smoke.json'), `${JSON.stringify({ wanted: smoke.wanted, files: smoke.files, rounds: smoke.rounds.map((r) => ({ round: r.round, passed: r.executions.filter((e) => e.status === 'passed').length, notPassed: r.executions.filter((e) => e.status !== 'passed') })) }, null, 1)}\n`);
  }
  writeFileSync(FILE, `${JSON.stringify(published, null, 1)}\n`, 'utf8');
  console.warn(measures.map((m) => `${m.id}: ${m.value}${m.unit === 'percent' ? '%' : ''} of ${m.sample}${m.met === undefined ? '' : m.met ? ' (met)' : ' (MISSED)'}`).join('\n'));
  expect(existsSync(FILE)).toBe(true);
}, 600_000);
it.skipIf(RUN)('is skipped unless the stored run is being published', () => {});
