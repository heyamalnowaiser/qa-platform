// Runs the suite on the phone that is already up, and keeps the evidence in ./out. The same for both phones; what differs is in Bench.
import { spawn, type ChildProcess } from 'node:child_process';
import { mkdirSync, openSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { hideSecrets, runTest, secretsIn, type Attempt, type Driver, type RunResult, type Step, type TestCase } from '@qa/core';
import type { Box, Painter } from '@qa/runner-mobile';
import sharp from 'sharp';
import { plan, SECRETS, type PhoneKind, type PlannedRun } from './suite';

/** What one kind of phone brings to the bench. */
export interface Bench<P extends { close(): Promise<void> }> {
  phone: PhoneKind;
  /** Once, before the first test. */
  prepare(): Promise<void>;
  connect(server: string): Promise<P>;
  driver(phone: P, paint: Painter): Driver;
  /** Breaks the test tool for real, in the middle of a test. */
  breakTool(): void;
  startVideo(phone: P): Promise<void>;
  /** The film so far as MP4, or null when there is none. */
  stopVideo(phone: P): Promise<Buffer | null>;
  /** Forgets what was logged before this test. */
  startLog(): void;
  /** What the app itself wrote since then. */
  appLog(): Promise<string>;
  /** The phone's whole log since then, to find out why something was not as expected. */
  phoneLog(): string;
  device(phone: P): Promise<Record<string, string>>;
  generate(test: TestCase, run: RunResult): { fileName: string; code: string };
}

const HERE = resolve(import.meta.dirname, '..');
const OUT = join(HERE, 'out');
const GENERATED = join(HERE, 'generated');
const SERVER = 'http://127.0.0.1:4723';
const APPIUM_LOG = join(HERE, 'appium-raw.log');
const only = process.argv[2];
const NAME: Record<PhoneKind, string> = { android: 'Android', ios: 'iOS' };

const sleep = (ms: number): Promise<void> => new Promise((done) => setTimeout(done, ms));
export const clean = (text: string): string => hideSecrets(text, SECRETS);
const message = (error: unknown): string => clean(error instanceof Error ? error.message : String(error));

/** Covers what must not be seen, then makes the picture small enough for a web page. */
async function paint(png: string, cover: readonly Box[]): Promise<string> {
  const image = sharp(Buffer.from(png, 'base64'));
  const { width = 0, height = 0 } = await image.metadata();
  const blocks = cover.flatMap((box) => {
    const left = Math.max(0, box.left - 8);
    const top = Math.max(0, box.top - 8);
    const w = Math.min(width, box.right + 8) - left;
    const h = Math.min(height, box.bottom + 8) - top;
    return w > 0 && h > 0 ? [{ input: { create: { width: w, height: h, channels: 4 as const, background: '#111111' } }, left, top }] : [];
  });
  const covered = await image.composite(blocks).png().toBuffer();
  const small = await sharp(covered).resize({ width: width > height ? 640 : 360 }).webp({ quality: 62 }).toBuffer();
  return `data:image/webp;base64,${small.toString('base64')}`;
}

let server: ChildProcess | null = null;
/** Also when the suite itself breaks: a tool that is left behind would answer the next round in place of its own. */
function stopAppium(): void {
  const now = server;
  server = null;
  if (now?.pid === undefined || now.exitCode !== null) return;
  try {
    process.kill(-now.pid);
  } catch {
    // It is gone already.
  }
}
process.on('exit', stopAppium);

async function startAppium(): Promise<void> {
  const log = openSync(APPIUM_LOG, 'a');
  server = spawn('npx', ['appium', '--log-level', 'info', '--log-no-colors', '--log-timestamp'], { cwd: HERE, env: { ...process.env, APPIUM_HOME: HERE }, stdio: ['ignore', log, log], detached: true });
  // Usually a few seconds. A Mac that is still busy with a new simulator once needed more than a minute.
  for (let i = 0; i < 360; i++) {
    if (server.exitCode !== null) throw new Error(`Appium stopped right after its start: ${clean(readFileSync(APPIUM_LOG, 'utf8').slice(-500))}`);
    const up = await fetch(`${SERVER}/status`).then((r) => r.ok, () => false);
    if (up) return;
    await sleep(500);
  }
  throw new Error('Appium did not start');
}

function keepAttempt(key: string, attempt: Attempt, steps: readonly Step[]): unknown {
  return {
    number: attempt.number,
    result: attempt.outcome.result,
    reason: attempt.outcome.reason,
    steps: attempt.steps.map((record) => {
      let shot: string | undefined;
      if (record.evidence.screenshot) {
        shot = `shots/${key}-${attempt.number}-${record.stepId}.webp`;
        writeFileSync(join(OUT, shot), Buffer.from(record.evidence.screenshot.split(',')[1] ?? '', 'base64'));
      }
      return {
        id: record.stepId,
        source: clean(steps[record.index]?.source ?? ''),
        status: record.status,
        note: record.note,
        ms: record.durationMs,
        ...(record.heldBefore ? { heldBefore: true } : {}),
        screen: record.evidence.url,
        structure: record.evidence.structure ?? '',
        ...(shot ? { shot } : {}),
        ...(record.evidence.pictureLeftOut ? { pictureLeftOut: true } : {}),
      };
    }),
  };
}

async function runOne<P extends { close(): Promise<void> }>(bench: Bench<P>, phone: P, planned: PlannedRun): Promise<{ summary: Record<string, unknown>; run: RunResult }> {
  const { key, test } = planned;
  const secret = secretsIn(test.steps).length > 0;
  bench.startLog();
  const toolLogFrom = statSync(APPIUM_LOG).size;
  // A moving picture cannot be covered frame by frame, so a test that types a secret is not filmed at all.
  let filming = false;
  if (!secret && planned.purpose !== 'rule') {
    await bench.startVideo(phone);
    filming = true;
  }
  const driver = bench.driver(phone, paint);
  const run = await runTest(test, driver, {
    onEvent: (event) => {
      // A real break: the helper that Appium runs on the phone is killed in the middle of the test.
      if (event.type === 'step-start' && event.attempt === 1 && event.step.id === planned.breakAt) bench.breakTool();
    },
  });
  let video: string | undefined;
  if (filming) {
    const film = await bench.stopVideo(phone).catch(() => null);
    if (film) {
      video = `video/${key}.mp4`;
      writeFileSync(join(OUT, video), film);
    }
  }
  const { verdict } = run;
  const failed = test.steps.find((step) => step.id === verdict.failedStepId);
  const met = verdict.result === planned.expected && (planned.reason === undefined || verdict.reason === planned.reason);
  const summary = {
    key,
    locale: test.locale,
    title: test.title,
    skill: planned.skill,
    purpose: planned.purpose,
    ...(planned.bug ? { bug: planned.bug } : {}),
    expected: planned.expected,
    result: verdict.result,
    reason: verdict.reason,
    met,
    attempts: run.attempts.map((attempt) => attempt.outcome.result),
    durationMs: run.finishedAt - run.startedAt,
    ...(failed ? { failedStep: clean(failed.source) } : {}),
    ...(video ? { video } : {}),
    ...(secret ? { videoLeftOut: true } : {}),
  };
  const log = clean(await bench.appLog());
  const detail = { ...summary, steps: test.steps.map((step) => clean(step.source)), tries: run.attempts.map((attempt) => keepAttempt(key, attempt, test.steps)), log };
  writeFileSync(join(OUT, 'runs', `${key}.json`), `${JSON.stringify(detail)}\n`);
  // The phone's own log and the test tool's log say why something was not as expected. Kept with the run in GitHub, not on the site;
  // never after a secret was typed.
  if (!met && !secret) {
    writeFileSync(join(OUT, 'phone-logs', `${key}.txt`), clean(bench.phoneLog()));
    writeFileSync(join(OUT, 'phone-logs', `${key}-tool.txt`), clean(readFileSync(APPIUM_LOG).subarray(toolLogFrom).toString('utf8').slice(-1_000_000)));
  }
  return { summary, run };
}

interface Script {
  key: string;
  file: string;
  code: string;
  expected: 'passed' | 'failed';
  bug?: string;
  env: Record<string, string>;
}

/** Runs one generated script with Node's own test runner, exactly as written. */
async function runScript(script: Script): Promise<Record<string, unknown>> {
  writeFileSync(join(GENERATED, script.file), script.code);
  const startedAt = Date.now();
  const { exit, output } = await new Promise<{ exit: number; output: string }>((done) => {
    const child = spawn(process.execPath, ['--test', '--test-reporter=tap', `generated/${script.file}`], { cwd: HERE, env: { ...process.env, ...script.env } });
    let output = '';
    child.stdout.on('data', (chunk: Buffer) => (output += chunk.toString()));
    child.stderr.on('data', (chunk: Buffer) => (output += chunk.toString()));
    const timer = setTimeout(() => child.kill('SIGKILL'), 180000);
    child.on('close', (code) => {
      clearTimeout(timer);
      done({ exit: code ?? 1, output });
    });
  });
  // Only a check that did not hold counts as "failed". Anything else that went wrong is a broken script or tool.
  const asserted = /ERR_ASSERTION|code: 'ERR_ASSERTION'/.test(output);
  const result = exit === 0 ? 'passed' : asserted ? 'failed' : 'broken';
  const said = /error: (?:\|-\n\s*)?(.*)/.exec(output)?.[1] ?? '';
  return { key: script.key, ...(script.bug ? { bug: script.bug } : {}), expected: script.expected, result, met: result === script.expected, durationMs: Date.now() - startedAt, ...(exit === 0 ? {} : { said: clean(said).slice(0, 300) }), ...(result === 'broken' ? { output: clean(output).slice(-3000) } : {}) };
}

/** The last look: no secret may be left in anything that is kept, in any of the forms it could hide in. */
function leaks(dir: string): string[] {
  const forms = SECRETS.flatMap((value) => [Buffer.from(value, 'utf8'), Buffer.from(value, 'utf16le'), ...[0, 1, 2].map((shift) => Buffer.from(Buffer.concat([Buffer.alloc(shift), Buffer.from(value)]).toString('base64').slice(shift === 0 ? 0 : shift + 1, -4)))]);
  const found: string[] = [];
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) found.push(...leaks(path));
    else if (forms.some((form) => readFileSync(path).includes(form))) found.push(path);
  }
  return found;
}

export async function runSuite<P extends { close(): Promise<void> }>(bench: Bench<P>): Promise<void> {
  const connect = (): Promise<P> => bench.connect(SERVER);
  const all = plan(bench.phone);
  await bench.prepare();
  for (const dir of [OUT, GENERATED]) rmSync(dir, { recursive: true, force: true });
  for (const dir of ['shots', 'video', 'runs', 'code', 'phone-logs']) mkdirSync(join(OUT, dir), { recursive: true });
  mkdirSync(GENERATED, { recursive: true });
  const startedAt = Date.now();
  const planned = all.filter((one) => only === undefined || one.test.locale === only);
  const summaries: Array<Record<string, unknown>> = [];
  const scripts: Script[] = [];
  const passing = new Map<string, RunResult>();
  /** Every time the tool had to be started again. Published, because it tells how steady it is. */
  const restarts: string[] = [];

  await startAppium();
  let phone = await connect();
  for (const one of planned) {
    try {
      const { summary, run } = await runOne(bench, phone, one);
      summaries.push(summary);
      console.log(`${summary['met'] ? 'as expected ' : 'NOT EXPECTED'} ${one.key}: ${String(summary['result'])} (${String(summary['reason'])}), ${String(summary['durationMs'])} ms`);
      if (one.purpose === 'correct' && run.verdict.result === 'passed') passing.set(one.key, run);
      if (summary['reason'] !== 'driver-error') continue;
    } catch (error) {
      // The run itself could not be carried out. It is counted as blocked, with what the tool said.
      summaries.push({ key: one.key, locale: one.test.locale, title: one.test.title, skill: one.skill, purpose: one.purpose, ...(one.bug ? { bug: one.bug } : {}), expected: one.expected, result: 'blocked', reason: 'driver-error', met: false, attempts: ['blocked'], durationMs: 0, said: message(error).slice(0, 300) });
      console.log(`NOT EXPECTED ${one.key}: the tool broke: ${message(error).slice(0, 300)}`);
    }
    restarts.push(one.key);
    await phone.close().catch(() => undefined);
    phone = await connect();
  }
  const device = await bench.device(phone);
  await phone.close();

  const code: Array<Record<string, unknown>> = [];
  for (const one of planned) {
    const run = passing.get(one.purpose === 'bug' ? one.key.split('+')[0] ?? '' : one.key);
    if (one.purpose === 'rule') continue;
    if (!run) {
      // Counted, so that the sample is the same in every round.
      code.push({ key: one.key, ...(one.bug ? { bug: one.bug } : {}), expected: one.bug ? 'failed' : 'passed', result: 'blocked', met: false, durationMs: 0, said: 'No script was written, because the test it comes from did not pass.' });
      console.log(`NOT EXPECTED generated ${one.key}: no script, its test did not pass`);
      continue;
    }
    // The script always comes from the passing run. For a bug it is that same script, opened on the app with the bug.
    const written = bench.generate(all.find((p) => p.key === run.testId)?.test ?? one.test, run);
    const text = one.bug ? written.code.replaceAll('bugs=none', `bugs=${one.bug}`) : written.code;
    const env = Object.fromEntries(one.test.steps.flatMap((step) => (step.kind === 'fill' && step.secret ? [[`QA_SECRET_${step.id.toUpperCase()}`, step.value]] : [])));
    scripts.push({ key: one.key, file: `${one.key.replace('+', '--')}.test.mjs`, code: text, expected: one.bug ? 'failed' : 'passed', ...(one.bug ? { bug: one.bug } : {}), env });
    if (!one.bug) writeFileSync(join(OUT, 'code', written.fileName), written.code);
  }
  for (const script of scripts) {
    const result = await runScript(script);
    code.push(result);
    console.log(`${result['met'] ? 'as expected ' : 'NOT EXPECTED'} generated ${script.key}: ${String(result['result'])}, ${String(result['durationMs'])} ms ${String(result['said'] ?? '')}`);
  }

  stopAppium();
  const appiumLog = readFileSync(APPIUM_LOG, 'utf8');
  writeFileSync(join(OUT, 'appium-tail.txt'), clean(appiumLog.slice(-200000)));
  const result = {
    only: only ?? 'all',
    commit: process.env['QA_COMMIT'] ?? 'local',
    runUrl: process.env['QA_RUN_URL'] ?? '',
    round: Number(process.env['QA_ROUND'] ?? 1),
    startedAt: new Date(startedAt).toISOString(),
    durationMs: Date.now() - startedAt,
    device,
    restarts,
    tests: summaries,
    code,
  };
  writeFileSync(join(OUT, 'result.json'), `${JSON.stringify(result, null, 1)}\n`);

  const leaked = leaks(OUT);
  if (leaked.length > 0) {
    // Nothing that holds a secret may leave this machine.
    rmSync(OUT, { recursive: true, force: true });
    console.error(`A secret was left in: ${leaked.join(', ')}. The evidence was deleted.`);
    process.exit(2);
  }
  const wrong = [...summaries, ...code].filter((one) => !one['met']);
  console.log(`${NAME[bench.phone]} ${only ?? 'all'}: ${summaries.length} test runs, ${code.length} generated scripts, ${wrong.length} not as expected, ${Math.round((Date.now() - startedAt) / 1000)} s.`);
  process.exit(wrong.length > 0 ? 1 : 0);
}
