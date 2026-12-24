// Opens QA Platform on this computer: the one thing the desktop icon runs.
//
// If it is already running, the browser is simply opened on it. Otherwise the local app is
// built when it is missing or older than the code, started in the background, and the
// browser is opened once it answers. Nothing here needs an account, a key or the network.
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, openSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';

const ROOT = resolve(import.meta.dirname, '..', '..');
const DIST = join(import.meta.dirname, 'dist');
const SERVER = join(DIST, 'server.mjs');
const HOME = process.env.QA_LOCAL_HOME || join(homedir(), '.qa-platform-local');
const STATE = join(HOME, 'server.json');
const LOG = join(HOME, 'server.log');
const PROBLEM = join(HOME, 'start-problem.txt');
const quiet = process.argv.includes('--no-browser');

const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

function running() {
  try {
    return JSON.parse(readFileSync(STATE, 'utf8'));
  } catch {
    return null;
  }
}

/** True when the port in the state file really is QA Platform answering. */
async function answers(state) {
  if (!state || !Number.isInteger(state.port)) return false;
  try {
    const reply = await fetch(`http://127.0.0.1:${state.port}/api/ping`, { signal: AbortSignal.timeout(1500) });
    return reply.ok && (await reply.json()).app === 'qa-platform-local';
  } catch {
    return false;
  }
}

function newest(folder) {
  let latest = 0;
  for (const entry of readdirSync(folder, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name === 'dist' || entry.name.startsWith('.')) continue;
    const path = join(folder, entry.name);
    latest = Math.max(latest, entry.isDirectory() ? newest(path) : statSync(path).mtimeMs);
  }
  return latest;
}

/** The built app is missing, or the code changed after it was built. */
function stale() {
  if (!existsSync(SERVER) || !existsSync(join(DIST, 'web', 'index.html')) || !existsSync(join(DIST, 'page-agent.js'))) return true;
  const built = statSync(SERVER).mtimeMs;
  return [join(ROOT, 'packages'), join(ROOT, 'apps', 'web'), join(ROOT, 'apps', 'local', 'src'), join(ROOT, 'scripts', 'build-local.mjs')].some((path) => existsSync(path) && (statSync(path).isDirectory() ? newest(path) : statSync(path).mtimeMs) > built);
}

function open(url) {
  if (quiet) return;
  const [command, args] = process.platform === 'win32' ? ['cmd', ['/c', 'start', '', url]] : process.platform === 'darwin' ? ['open', [url]] : ['xdg-open', [url]];
  spawn(command, args, { detached: true, stdio: 'ignore', windowsHide: true }).unref();
}

function fail(message) {
  const text = `QA Platform could not start.\n\n${message}\n\nLog: ${LOG}\n\nمنصة الجودة ما قدرت تشتغل. انسخي هذا النص وأرسليه للمساعد.\n`;
  console.error(text);
  try {
    mkdirSync(HOME, { recursive: true });
    writeFileSync(PROBLEM, text);
    // The icon runs minimised, so the message is shown in a window the user can read.
    if (process.platform === 'win32' && !quiet) spawn('notepad.exe', [PROBLEM], { detached: true, stdio: 'ignore' }).unref();
  } catch {
    // Nothing more can be done than the message already printed.
  }
  process.exit(1);
}

mkdirSync(HOME, { recursive: true });
let state = running();
let alive = await answers(state);
const rebuild = stale();

if (alive && rebuild && Number.isInteger(state.pid)) {
  // The code is newer than the copy that is running: that copy is ours (it answered as QA Platform), so it is replaced.
  try {
    process.kill(state.pid);
  } catch {
    // Already gone.
  }
  await sleep(800);
  alive = false;
}

if (!alive) {
  if (rebuild) {
    if (!existsSync(join(ROOT, 'node_modules'))) fail('The project is not installed yet. Run "npm install" in the project folder once.');
    console.warn('Preparing QA Platform (this takes a moment the first time)...');
    const built = spawnSync(process.execPath, [join(ROOT, 'scripts', 'build-local.mjs')], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'], encoding: 'utf8', windowsHide: true });
    if (built.status !== 0) fail(`The build failed:\n${(built.stderr || built.stdout || '').slice(-2000)}`);
  }
  const out = openSync(LOG, 'a');
  spawn(process.execPath, [SERVER], { cwd: ROOT, detached: true, stdio: ['ignore', out, out], windowsHide: true, env: { ...process.env } }).unref();
  const deadline = Date.now() + 30_000;
  while (Date.now() < deadline) {
    await sleep(300);
    state = running();
    if (await answers(state)) {
      alive = true;
      break;
    }
  }
  if (!alive) fail('The local app did not answer within 30 seconds.');
}

const url = `http://127.0.0.1:${state.port}/`;
console.warn(`QA Platform is open at ${url}`);
open(url);
