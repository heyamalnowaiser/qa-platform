import { execFileSync, spawn } from 'node:child_process';
import { mkdirSync, openSync, writeFileSync } from 'node:fs';
import { AppiumPhone } from '@qa/runner-mobile';
const log = openSync('out/appium.log', 'a');
const child = spawn('npx', ['appium', '--log-level', 'debug', '--log-timestamp', '--log-no-colors'], { env: { ...process.env, APPIUM_HOME: process.cwd() }, stdio: ['ignore', log, log], detached: true });
mkdirSync('out', { recursive: true });
for (let i = 0; i < 100; i++) { if (await fetch('http://127.0.0.1:4723/status').then((r) => r.ok, () => false)) break; await new Promise((d) => setTimeout(d, 500)); }
const connect = () => AppiumPhone.connect({ server: 'http://127.0.0.1:4723', app: 'demo.rihla', activity: '.MainActivity' });
let phone = await connect();
const mode = process.argv[2];
let hangs = 0;
const adb = (cmd: string): string => { try { return execFileSync('adb', ['shell', cmd], { encoding: 'utf8', timeout: 20000, maxBuffer: 1e8 }); } catch (e) { return String(e).slice(0, 200); } };
const home = async (): Promise<void> => { adb('input keyevent 3'); for (let k = 0; k < 40; k++) { if (/mCurrentFocus=.*launcher/i.test(adb('dumpsys window | grep mCurrentFocus'))) return; await new Promise((d) => setTimeout(d, 250)); } throw new Error('no launcher'); };
for (let i = 0; i < 60; i++) {
  const url = `rihla://app/trip/1?lang=en&bugs=none`;
  const steps: Array<[string, () => Promise<unknown>]> = [
    ['net', () => phone.network(true)],
    ...(mode === 'home' ? [['home', home] as [string, () => Promise<unknown>]] : []),
    ...(mode === 'stop' ? [['stop', () => phone.mobile('terminateApp', { appId: 'demo.rihla' })] as [string, () => Promise<unknown>]] : []),
    ['clear', () => phone.mobile('clearApp', { appId: 'demo.rihla' })],
    ['rotate', () => phone.rotate('portrait')],
    ...(mode === 'settle' ? [['settle', () => new Promise((d) => setTimeout(d, 2000))] as [string, () => Promise<unknown>]] : []),
    ['link', () => phone.mobile('deepLink', { url, package: 'demo.rihla', waitForLaunch: false })],
    ['source', () => phone.source()],
    ['tap', () => phone.tap({ strategy: 'native', using: '-android uiautomator', value: 'new UiSelector().text("Add a seat")' })],
    ['source', () => phone.source()],
  ];
  for (const [name, act] of steps) {
    const t = Date.now();
    let bad = '';
    await act().catch((e: unknown) => { bad = String(e); });
    const ms = Date.now() - t;
    if (ms > 5000 || bad) { hangs++; console.log(`SOAK ${mode} ${new Date().toISOString()} round ${i} ${name}: ${ms} ms ${bad}`); writeFileSync(`out/hang-${i}-${name}.txt`, adb('date; dumpsys window | grep -E "mCurrentFocus|mFocusedApp"; dumpsys activity activities | head -80; logcat -d -v time -b main,system,events,crash -t 1500')); }
    if (bad) { await phone.close().catch(() => 0); phone = await connect(); break; }
  }
  if (hangs >= 14) break;
}
console.log(`SOAK ${mode} done, hangs ${hangs}`);
if (child.pid) process.kill(-child.pid);
process.exit(0);
