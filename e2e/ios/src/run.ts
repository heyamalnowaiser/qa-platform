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
/**
 * The helper that Appium needs on the phone is already installed there, and the simulator is up without a window. Its first
 * start on a new simulator took more than the usual minute once, so it gets three.
 */
const CAPABILITIES = { 'appium:usePreinstalledWDA': true, 'appium:wdaLaunchTimeout': 180000, 'appium:isHeadless': true, 'appium:reduceMotion': true };
// The generated scripts run with the same settings, from their environment.
process.env['IOS_CAPABILITIES'] = JSON.stringify(CAPABILITIES);
process.env['QA_NETWORK_SWITCH'] = SWITCH;

const run = (command: string, ...args: string[]): string => execFileSync(command, args, { encoding: 'utf8', timeout: 90000, maxBuffer: 256 * 1024 * 1024 });
const simctl = (...args: string[]): string => run('xcrun', 'simctl', ...args);
const sleep = (ms: number): Promise<void> => new Promise((done) => setTimeout(done, ms));

const FILM = join(tmpdir(), 'film.mp4');
const SMALL = join(tmpdir(), 'small.mp4');
const SHRINK = resolve(import.meta.dirname, '../film');
let camera: ChildProcess | null = null;
let since = new Date();
/** The time as Apple's log wants it: local, to the second. */
const stamp = (at: Date): string => new Date(at.getTime() - at.getTimezoneOffset() * 60000).toISOString().slice(0, 19).replace('T', ' ');
/** What was written on the simulator since this test began. */
const logOf = (wanted: string): string => simctl('spawn', UDID, 'log', 'show', '--start', stamp(since), '--info', '--style', 'compact', '--predicate', wanted);

await runSuite<AppiumIosPhone>({
  phone: 'ios',
  prepare: () => Promise.resolve(),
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
    try {
      run(SHRINK, FILM, SMALL);
      return readFileSync(SMALL);
    } catch (error) {
      console.log(`No film of this test: ${error instanceof Error ? error.message.slice(0, 200) : String(error)}`);
      return null;
    }
  },
  startLog: () => {
    since = new Date();
  },
  appLog: async () => {
    // Apple's log keeps lines in memory for a moment before they can be read.
    await sleep(500);
    // The app's own lines only. Two tests can share a second, so what is older than this test is cut.
    const from = stamp(since).slice(0, 19) + `.${String(since.getMilliseconds()).padStart(3, '0')}`;
    return logOf(`subsystem == "${APP_ID}"`).split('\n').filter((line) => line.includes(`[${APP_ID}:`) && line.slice(0, 23) >= from).join('\n');
  },
  phoneLog: () => logOf('process IN {"Rihla", "SpringBoard", "runningboardd", "ReportCrash"}').slice(-1_000_000),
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
