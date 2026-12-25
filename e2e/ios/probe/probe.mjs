// A trial, not part of the suite: what can really be done on the simulator?
import { execFileSync, spawn } from 'node:child_process';
import { mkdirSync, openSync, writeFileSync } from 'node:fs';
const [mode, udid] = process.argv.slice(2);
const S = 'http://127.0.0.1:4723';
mkdirSync('out', { recursive: true });
const t0 = Date.now();
const say = (...a) => console.log(((Date.now() - t0) / 1000).toFixed(1).padStart(6), ...a);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const sh = (c, ...a) => { try { return execFileSync(c, a, { encoding: 'utf8', timeout: 60000, stdio: ['ignore', 'pipe', 'pipe'] }).trim(); } catch (e) { return `ERR ${e.message.slice(0, 300)} ${String(e.stderr ?? '').slice(0, 300)}`; } };
const log = openSync('out/appium.log', 'a');
spawn('npx', ['appium', '--log-level', 'info', '--log-no-colors'], { env: { ...process.env, APPIUM_HOME: process.cwd() }, stdio: ['ignore', log, log], detached: true });
while (!(await fetch(`${S}/status`).then((r) => r.ok, () => false))) await sleep(500);
say('appium up');
async function req(method, path, body, ms = 240000, headers = {}) {
  const r = await fetch(S + path, { method, headers: { 'content-type': 'application/json', ...headers }, body: body && JSON.stringify(body), signal: AbortSignal.timeout(ms) });
  const { value } = await r.json();
  if (!r.ok) throw new Error(`${value.error}: ${(value.message ?? '').slice(0, 400)}`);
  return value;
}
const { sessionId, capabilities } = await req('POST', '/session', { capabilities: { firstMatch: [{}], alwaysMatch: { platformName: 'iOS', 'appium:automationName': 'XCUITest', 'appium:udid': udid, 'appium:autoLaunch': false, 'appium:noReset': true, 'appium:usePreinstalledWDA': true, 'appium:prebuiltWDAPath': `${process.cwd()}/wda/WebDriverAgentRunner-Runner.app`, 'appium:newCommandTimeout': 300, 'appium:reduceMotion': true } } });
say('session', JSON.stringify(capabilities).slice(0, 600));
const call = (m, p, b, h) => req(m, `/session/${sessionId}${p}`, b, 90000, h);
const mobile = (n, a = {}) => call('POST', '/execute/sync', { script: `mobile: ${n}`, args: [a] });
let n = 0;
async function look(name) {
  const a = Date.now();
  const src = await call('GET', '/source').catch((e) => `SOURCE FAILED ${e.message}`);
  const b = Date.now();
  const png = await call('GET', '/screenshot').catch((e) => (say('SHOT FAILED', e.message), ''));
  writeFileSync(`out/${++n}-${name}.xml`, src);
  if (png) writeFileSync(`out/${n}-${name}.png`, Buffer.from(png, 'base64'));
  say(`${name}: source ${b - a} ms, picture ${Date.now() - b} ms, said: ${/label="((?:nothing|taps|card|cold|warm|return)[^"]*)"/.exec(src)?.[1]} ${/label="(network [^"]*)"/.exec(src)?.[1]}`);
  return src;
}
async function step(name, f) { const a = Date.now(); try { const v = await f(); say(`${name}: ${Date.now() - a} ms ->`, JSON.stringify(v)?.slice(0, 500)); return v; } catch (e) { say(`${name}: FAILED after ${Date.now() - a} ms: ${e.message}`); } }
const el = async (using, value) => Object.values(await call('POST', '/element', { using, value }))[0];
const pred = (s) => el('-ios predicate string', s);
const tap = async (label) => call('POST', `/element/${await pred(`label == "${label}" AND visible == 1`)}/click`, {});
await step('settings', () => call('POST', '/appium/settings', { settings: { waitForIdleTimeout: 0.5, animationCoolOffTimeout: 0 } }));
await step('cold link', () => mobile('deepLink', { url: 'probe://app/one', bundleId: 'demo.probe' }));
await look('cold-link'); await sleep(2000); await look('cold-link-later');
if (mode === 'network') {
  for (let i = 0; i < 12; i++) {
    const at = Date.now();
    await mobile('terminateApp', { bundleId: 'demo.probe' }); const b = Date.now();
    await mobile('clearApp', { bundleId: 'demo.probe' }); const c = Date.now();
    await mobile('deepLink', { url: `probe://app/again${i}`, bundleId: 'demo.probe' }); const d = Date.now();
    const src = await call('GET', '/source');
    say(`start ${i}: close ${b - at}, clear ${c - b}, open ${d - c}, look ${Date.now() - d} ms, right page: ${src.includes(`again${i}"`)}`);
  }
  await step('crash', () => tap('Crash')); await look('crash'); await step('active', () => mobile('activeAppInfo')); await sleep(3000); await look('crash-later');
  await step('start after crash', () => mobile('deepLink', { url: 'probe://app/after', bundleId: 'demo.probe' })); await look('after-crash');
  const dev = sh('sh', '-c', "route -n get default | awk '/interface/{print $2}'");
  say('interface', dev, sh('networksetup', '-listallhardwareports').replace(/\n/g, ' | '));
  spawn('sh', ['-c', `sleep 150; sudo ifconfig ${dev} up`], { detached: true, stdio: 'ignore' }).unref();
  for (let i = 1; i <= 3; i++) {
    await step('down', async () => sh('sudo', 'ifconfig', dev, 'down'));
    for (let k = 0; k < 4; k++) { await sleep(1500); await look(`down-${i}-${k}`); }
    await step('internet while down', () => fetch('https://github.com', { signal: AbortSignal.timeout(4000) }).then((r) => r.status));
    await step('up', async () => sh('sudo', 'ifconfig', dev, 'up'));
    for (let k = 0; k < 8; k++) { await sleep(1500); await look(`up-${i}-${k}`); if (await fetch('https://github.com', { signal: AbortSignal.timeout(3000) }).then(() => true, () => false)) say('internet is back'); }
  }
  process.exit(0);
}
const film = spawn('xcrun', ['simctl', 'io', udid, 'recordVideo', '--codec', 'h264', '--force', 'out/film.mp4'], { stdio: 'inherit' });
await sleep(1500);
await step('tap', () => tap('Add a seat')); await look('tapped');
await step('tap card', () => tap('الرياض إلى جدة')); await look('card');
await step('hold card', async () => mobile('touchAndHold', { elementId: await pred('label == "الرياض إلى جدة"'), duration: 0.9 })); await look('held');
await step('active app', () => mobile('activeAppInfo'));
await step('type', async () => { const id = await pred('placeholderValue == "Search for a city"'); await call('POST', `/element/${id}/click`, {}); await call('POST', `/element/${id}/clear`, {}); await call('POST', `/element/${id}/value`, { text: 'نجران' }); });
await step('keyboard shown', () => mobile('isKeyboardShown')); await look('typed');
await step('search key', async () => call('POST', `/element/${await el('-ios class chain', '**/XCUIElementTypeKeyboard/**/XCUIElementTypeButton[`name == "Search"`]')}/click`, {})); await look('search-key');
await step('keyboard shown', () => mobile('isKeyboardShown'));
await step('type secret', async () => { const id = await pred('placeholderValue == "Password"'); await call('POST', `/element/${id}/click`, {}); await call('POST', `/element/${id}/value`, { text: 'demo1234' }, { 'x-appium-is-sensitive': 'true' }); }); await look('secret');
await step('done key', async () => call('POST', `/element/${await el('-ios class chain', '**/XCUIElementTypeKeyboard/**/XCUIElementTypeButton[`name == "Done"`]')}/click`, {})); await look('done-key');
await step('show password', () => tap('Show password')); await look('shown');
await step('drag', () => call('POST', '/actions', { actions: [{ type: 'pointer', id: 'f', parameters: { pointerType: 'touch' }, actions: [{ type: 'pointerMove', duration: 0, x: 200, y: 650 }, { type: 'pointerDown', button: 0 }, { type: 'pointerMove', duration: 400, x: 200, y: 200 }, { type: 'pause', duration: 200 }, { type: 'pointerUp', button: 0 }] }] })); await look('scrolled');
await step('landscape', async () => { await call('POST', '/orientation', { orientation: 'LANDSCAPE' }); return call('GET', '/orientation'); }); await look('landscape');
await step('portrait', async () => { await call('POST', '/orientation', { orientation: 'PORTRAIT' }); return call('GET', '/orientation'); }); await look('portrait');
await step('home', () => mobile('pressButton', { name: 'home' })); await sleep(2000);
await step('state', () => mobile('queryAppState', { bundleId: 'demo.probe' })); await look('home');
await step('activate', () => mobile('activateApp', { bundleId: 'demo.probe' })); await step('state', () => mobile('queryAppState', { bundleId: 'demo.probe' })); await look('back');
await step('warm link', () => mobile('deepLink', { url: 'probe://app/two?lang=ar', bundleId: 'demo.probe' })); await look('warm');
await step('simctl link', async () => sh('xcrun', 'simctl', 'openurl', udid, 'probe://app/three')); await sleep(1500); await look('simctl-link');
await step('back key', () => mobile('pressButton', { name: 'back' }));
film.kill('SIGINT'); await new Promise((r) => film.on('close', r));
say(sh('ls', '-la', 'out/film.mp4'), sh('avconvert', '--preset', 'PresetLowQuality', '--source', 'out/film.mp4', '--output', 'out/small.mp4', '--replace'), sh('ls', '-la', 'out/small.mp4'));
for (let i = 0; i < 10; i++) {
  await step('terminate', () => mobile('terminateApp', { bundleId: 'demo.probe' }));
  await step('clear', () => mobile('clearApp', { bundleId: 'demo.probe' }));
  await step('cold link', () => mobile('deepLink', { url: `probe://app/again${i}`, bundleId: 'demo.probe' })); await look(`again${i}`);
}
await step('crash', () => tap('Crash')); await look('crash'); await sleep(2000); await look('crash-later'); await step('active app', () => mobile('activeAppInfo'));
await step('kill tool', async () => sh('pkill', '-f', 'WebDriverAgentRunner')); await step('source after kill', () => call('GET', '/source'));
writeFileSync('out/app-log.txt', sh('xcrun', 'simctl', 'spawn', udid, 'log', 'show', '--last', '10m', '--style', 'compact', '--info', '--predicate', 'subsystem == "demo.probe"'));
say(sh('grep', '-rlc', 'demo1234', 'out'));
process.exit(0);
