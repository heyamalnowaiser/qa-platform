// Runs the suite on the iOS simulator that is already up, and keeps the evidence in ./out.
// Usage: node dist/run.mjs [ar|en]      (see .github/workflows/ios.yml; needs IOS_UDID)
import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { generateIos } from '@qa/codegen';
import { AppiumIosPhone, IosDriver } from '@qa/runner-mobile';
import { runSuite } from '../../mobile/bench';
import { APP_ID } from '../../mobile/suite';

const UDID = process.env['IOS_UDID'] ?? '';
if (!UDID) throw new Error('Set IOS_UDID to the simulator to use');
const SWITCH = resolve(import.meta.dirname, '../network.sh');
/** The helper that Appium needs on the phone is already installed there, and the simulator is up without a window. */
const CAPABILITIES = { 'appium:usePreinstalledWDA': true, 'appium:isHeadless': true, 'appium:reduceMotion': true };
// The generated scripts run with the same settings, from their environment.
process.env['IOS_CAPABILITIES'] = JSON.stringify(CAPABILITIES);
process.env['QA_NETWORK_SWITCH'] = SWITCH;

const run = (command: string, ...args: string[]): string => execFileSync(command, args, { encoding: 'utf8', timeout: 90000, maxBuffer: 256 * 1024 * 1024 });
const simctl = (...args: string[]): string => run('xcrun', 'simctl', ...args);
const sleep = (ms: number): Promise<void> => new Promise((done) => setTimeout(done, ms));

const FILM = join(tmpdir(), 'film.mp4');
const SMALL = join(tmpdir(), 'small.mp4');
let camera: ChildProcess | null = null;
let written = '';

await runSuite<AppiumIosPhone>({
  phone: 'ios',
  prepare: () => {
    // The app's own lines only, as they are written.
    const log = spawn('xcrun', ['simctl', 'spawn', UDID, 'log', 'stream', '--level', 'info', '--style', 'compact', '--predicate', `subsystem == "${APP_ID}"`], { stdio: ['ignore', 'pipe', 'ignore'] });
    log.stdout.on('data', (chunk: Buffer) => (written += chunk.toString()));
    return Promise.resolve();
  },
  connect: (server) =>
    AppiumIosPhone.connect({
      server,
      app: APP_ID,
      udid: UDID,
      capabilities: CAPABILITIES,
      network: (online) => {
        try {
          run(SWITCH, online ? 'on' : 'off');
          return Promise.resolve(online);
        } catch {
          return Promise.resolve(!online);
        }
      },
    }),
  driver: (phone, paint) => new IosDriver(phone, { app: APP_ID, paint }),
  breakTool: () => void run('pkill', '-f', 'WebDriverAgentRunner'),
  startVideo: async () => {
    rmSync(FILM, { force: true });
    const now = spawn('xcrun', ['simctl', 'io', UDID, 'recordVideo', '--codec', 'h264', '--force', FILM], { stdio: ['ignore', 'ignore', 'pipe'] });
    camera = now;
    // It says so when the first frame is in; a test that starts earlier would miss its own beginning.
    await Promise.race([new Promise<void>((done) => now.stderr.on('data', (chunk: Buffer) => chunk.toString().includes('Recording started') && done())), sleep(10000)]);
  },
  stopVideo: async () => {
    const now = camera;
    camera = null;
    if (!now || now.exitCode !== null) return null;
    const closed = new Promise<void>((done) => now.on('close', () => done()));
    now.kill('SIGINT');
    await closed;
    run('avconvert', '--preset', 'Preset960x540', '--source', FILM, '--output', SMALL, '--replace');
    return readFileSync(SMALL);
  },
  startLog: () => {
    written = '';
  },
  appLog: async () => {
    await sleep(500);
    return written.split('\n').filter((line) => line.includes(`[${APP_ID}:`)).join('\n');
  },
  phoneLog: () => simctl('spawn', UDID, 'log', 'show', '--last', '3m', '--info', '--style', 'compact', '--predicate', 'process IN {"Rihla", "SpringBoard", "runningboardd", "ReportCrash", "WebDriverAgentRunner-Runner"}').slice(-3_000_000),
  device: () => {
    const { devices } = JSON.parse(simctl('list', 'devices', '-j')) as { devices: Record<string, Array<{ udid: string; deviceTypeIdentifier: string }>> };
    const [runtime = '', one] = Object.entries(devices).flatMap(([name, list]) => list.filter((d) => d.udid === UDID).map((d) => [name, d] as const))[0] ?? [];
    return Promise.resolve({
      ios: runtime.replace(/^.*iOS-/, '').replace(/-/g, '.'),
      model: (one?.deviceTypeIdentifier ?? '').replace(/^.*SimDeviceType\./, '').replace(/-/g, ' '),
      xcode: /Xcode (\S+)/.exec(run('xcodebuild', '-version'))?.[1] ?? '',
      macos: run('sw_vers', '-productVersion').trim(),
    });
  },
  generate: (test, result) => generateIos(test, result, { id: APP_ID }),
});
