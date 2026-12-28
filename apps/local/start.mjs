// Opens QA Platform on this computer: the one thing the desktop icon runs.
//
// If it is already running, the browser is simply opened on it. Otherwise the local app is
// built when it is missing or older than the code, started in the background, and the
// browser is opened once it answers. Nothing here needs an account, a key or the network.
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, openSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { alone, answers, HOME, ROOT, running, SERVER, stale } from './built.mjs';

const LOG = join(HOME, 'server.log');
const PROBLEM = join(HOME, 'start-problem.txt');
const quiet = process.argv.includes('--no-browser');

const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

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
// A second press on the icon waits here, and then finds the app running.
const release = await alone().catch((error) => fail(`Another start of QA Platform did not finish: ${error.message}`));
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

release();
const url = `http://127.0.0.1:${state.port}/`;
console.warn(`QA Platform is open at ${url}`);
open(url);
