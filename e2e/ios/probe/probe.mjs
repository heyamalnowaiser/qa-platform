// Trial only: how often does each way of opening and leaving the app go wrong?
import { execFileSync, spawn } from 'node:child_process';
import { mkdirSync, openSync, writeFileSync } from 'node:fs';
const UDID = process.env.IOS_UDID, APP = 'demo.rihla', BASE = 'http://127.0.0.1:4723';
mkdirSync('out', { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = openSync('out/appium.txt', 'w');
spawn('npx', ['appium', '--log-level', 'info', '--log-no-colors', '--log-timestamp'], { env: { ...process.env, APPIUM_HOME: process.cwd() }, stdio: ['ignore', log, log], detached: true }).unref();
for (let i = 0; i < 120; i++) { try { if ((await fetch(`${BASE}/status`)).ok) break; } catch { /* not up yet */ } await sleep(500); }
const call = async (method, path, body) => {
  const answer = await fetch(BASE + path, { method, headers: { 'content-type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}) });
  const { value } = await answer.json();
  if (!answer.ok) throw new Error(value?.message ?? String(answer.status));
  return value;
};
const { sessionId } = await call('POST', '/session', { capabilities: { alwaysMatch: { platformName: 'iOS', 'appium:automationName': 'XCUITest', 'appium:udid': UDID, 'appium:noReset': true, 'appium:autoLaunch': false, 'appium:newCommandTimeout': 600, 'appium:usePreinstalledWDA': true, 'appium:isHeadless': true, 'appium:reduceMotion': true }, firstMatch: [{}] } });
const s = `/session/${sessionId}`;
await call('POST', `${s}/appium/settings`, { settings: { waitForIdleTimeout: 0.5, animationCoolOffTimeout: 0 } });
const mobile = (name, args) => call('POST', `${s}/execute/sync`, { script: `mobile: ${name}`, args: [args] });
const source = () => call('GET', `${s}/source`).catch((e) => `ERROR ${e.message}`);
const there = (xml) => xml.includes(`bundleId="${APP}"`);
const shows = (xml) => there(xml) && /<XCUIElementTypeButton[^>]*label="Trips"[^>]*visible="true"/.test(xml);
const until = async (probe, ms) => { const end = Date.now() + ms; do { if (await probe()) return true; await sleep(100); } while (Date.now() < end); return false; };
const link = (path) => mobile('deepLink', { url: `rihla://app/${path}?lang=en&bugs=none`, bundleId: APP });
const phoneLog = (from) => execFileSync('xcrun', ['simctl', 'spawn', UDID, 'log', 'show', '--start', from, '--info', '--style', 'compact', '--predicate', 'process IN {"Rihla", "SpringBoard"} AND NOT subsystem BEGINSWITH "com.apple.Accessibility"'], { encoding: 'utf8', maxBuffer: 512e6 });
const stamp = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 19).replace('T', ' ');
let film = null;
const filmOn = () => { film = spawn('xcrun', ['simctl', 'io', UDID, 'recordVideo', '--codec', 'h264', '--force', '/tmp/f.mp4'], { stdio: 'ignore' }); return sleep(1500); };
const filmOff = async () => { const f = film; film = null; if (!f) return; const closed = new Promise((r) => f.on('close', r)); f.kill('SIGINT'); await closed; };
const rows = [];
const say = (row) => { rows.push(row); console.log(JSON.stringify(row)); writeFileSync('out/rows.json', JSON.stringify(rows)); };

let kept = 0;
for (let round = 1; round <= Number(process.env.OPENS ?? 40); round++) {
  await filmOn();
  for (const way of ['double', 'waited', 'single']) {
    const from = stamp();
    try {
      await mobile('terminateApp', { bundleId: APP });
      await until(async () => (await mobile('queryAppState', { bundleId: APP })) <= 1, 10000);
      await mobile('clearApp', { bundleId: APP });
      const t0 = Date.now();
      await link('trips');
      await until(async () => there(await source()), 30000);
      const named = Date.now() - t0;
      let shown = null;
      if (way !== 'double') { shown = (await until(async () => shows(await source()), 15000)) ? Date.now() - t0 : -1; }
      if (way === 'waited') { let last = ''; await until(async () => { const now = await source(); const same = now === last; last = now; return same; }, 5000); }
      if (way !== 'single') await link('trips');
      const ok = await until(async () => shows(await source()), 8000);
      const row = { kind: 'open', round, way, named, shown, ok, total: Date.now() - t0 };
      if (!ok) {
        writeFileSync(`out/black-${round}-${way}.png`, Buffer.from(await call('GET', `${s}/screenshot`), 'base64'));
        row.recovered = await until(async () => shows(await source()), 20000);
        if (kept++ < 4) writeFileSync(`out/black-${round}-${way}.log`, phoneLog(from).slice(0, 6e6));
      }
      say(row);
    } catch (error) { say({ kind: 'open', round, way, error: String(error.message).slice(0, 200) }); }
  }
  await filmOff();
}

for (let round = 1; round <= Number(process.env.LEAVES ?? 25); round++) {
  await filmOn();
  for (const way of ['source', 'info', 'state', 'wait']) {
    try {
      await mobile('activateApp', { bundleId: APP });
      await until(async () => shows(await source()), 10000);
      const t0 = Date.now();
      await mobile('pressButton', { name: 'home' });
      const pressed = Date.now() - t0;
      let slowest = 0, asks = 0;
      const timed = async (ask) => { const a = Date.now(); const v = await ask(); slowest = Math.max(slowest, Date.now() - a); asks++; return v; };
      if (way === 'wait') await sleep(1500);
      const left = await until(async () => {
        if (way === 'info') return (await timed(() => mobile('activeAppInfo', {}))).bundleId !== APP;
        if (way === 'state') return (await timed(() => mobile('queryAppState', { bundleId: APP }))) !== 4;
        return !there(await timed(source));
      }, 5000);
      const gone = Date.now() - t0;
      const a = Date.now(); const agrees = !there(await source()); const check = Date.now() - a;
      await sleep(1000);
      await mobile('activateApp', { bundleId: APP });
      const back = await until(async () => shows(await source()), 10000);
      say({ kind: 'leave', round, way, pressed, left, gone, asks, slowest, agrees, check, back });
    } catch (error) { say({ kind: 'leave', round, way, error: String(error.message).slice(0, 200) }); }
  }
  await filmOff();
}
for (const kind of ['open', 'leave']) for (const way of [...new Set(rows.filter((r) => r.kind === kind).map((r) => r.way))]) {
  const mine = rows.filter((r) => r.kind === kind && r.way === way);
  console.log('SUMMARY', kind, way, 'runs', mine.length, 'errors', mine.filter((r) => r.error).length, kind === 'open' ? `black ${mine.filter((r) => r.ok === false).length}, never recovered ${mine.filter((r) => r.recovered === false).length}` : `not left ${mine.filter((r) => r.left === false).length}, disagrees ${mine.filter((r) => r.left && !r.agrees).length}, slowest ask ${Math.max(...mine.map((r) => r.slowest ?? 0))}, slowest check ${Math.max(...mine.map((r) => r.check ?? 0))}`);
}
process.exit(0);
