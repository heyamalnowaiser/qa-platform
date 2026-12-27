// How fast the built site is: first load on a slow phone connection, and every page with a lot of saved work.
//   node scripts/measure-speed.mjs [folder of a built site] [loads]
// Prints one JSON object, times in milliseconds as [middle, least]. The least is what other work on the computer disturbs least.
// Compare two versions on the same computer, in turns.
import { createReadStream, existsSync, readFileSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, resolve } from 'node:path';
import { createGzip } from 'node:zlib';
import { chromium } from '@playwright/test';

const ROOT = resolve(import.meta.dirname, '..');
const DIST = resolve(process.argv[2] ?? join(ROOT, 'apps/web/dist'));
const LOADS = Number(process.argv[3] ?? 5);
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.webp': 'image/webp' };
const least = (list) => Math.round(Math.min(...list));
const median = (list) => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)];

const both = (list) => [Math.round(median(list)), least(list)];

/** 200 tests with 50 runs each, 300 cases by hand and 150 issues, made from work the site itself saved. */
function largeWork() {
  const work = JSON.parse(readFileSync(join(ROOT, 'apps/web/src/testing/old-work/stage-9.json'), 'utf8'));
  const [one, two] = work.tests.filter((test) => test.appId === 'dukkan');
  const day = 86_400_000;
  work.tests = Array.from({ length: 200 }, (_, i) => {
    const from = i % 2 ? one : two;
    const history = Array.from({ length: 50 }, (_, n) => ({ ...from.history[0], at: 1_766_500_000_000 - (50 - n) * day + i, ...(n % 9 === 0 ? { result: 'failed', cause: 'product-bug', reason: 'check-failed', failedStep: 2 } : {}) }));
    return { ...from, id: `t-${i}`, title: `${i + 1}. ${from.title}`, test: { ...from.test, id: `t-${i}` }, history, lastRun: history.at(-1) };
  });
  work.cases = Array.from({ length: 300 }, (_, i) => ({ ...work.cases[0], id: `mc-${i}`, title: `Case ${i + 1}` }));
  work.issues = Array.from({ length: 150 }, (_, i) => ({ ...work.issues[i % 2], id: `is-${i}`, fingerprint: `dukkan|${i}` }));
  return JSON.stringify(work);
}

const server = createServer((req, res) => {
  const path = decodeURIComponent(new URL(req.url, 'http://x').pathname).replace(/^\/qa-platform\//, '/');
  let file = join(DIST, path);
  if (existsSync(file) && statSync(file).isDirectory()) file = join(file, 'index.html');
  if (!file.startsWith(DIST) || !existsSync(file)) return res.writeHead(404).end();
  const zip = ['.html', '.js', '.css', '.json', '.svg'].includes(extname(file));
  res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream', ...(zip ? { 'content-encoding': 'gzip' } : {}) });
  (zip ? createReadStream(file).pipe(createGzip()) : createReadStream(file)).pipe(res);
});
await new Promise((done) => server.listen(0, '127.0.0.1', done));
const site = `http://127.0.0.1:${server.address().port}/qa-platform/`;
const browser = await chromium.launch();
const out = { site: DIST, loads: LOADS };

const firstLoads = [];
for (let i = 0; i < LOADS; i++) {
  const context = await browser.newContext({ viewport: { width: 375, height: 812 } });
  const page = await context.newPage();
  const cdp = await context.newCDPSession(page);
  let bytes = 0;
  await cdp.send('Network.enable');
  cdp.on('Network.loadingFinished', (one) => (bytes += one.encodedDataLength));
  // The usual "slow 4G" and a phone four times slower than this computer.
  await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 150, downloadThroughput: 1_600_000 / 8, uploadThroughput: 750_000 / 8 });
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  const started = Date.now();
  await page.goto(site, { waitUntil: 'commit' });
  await page.getByTestId('run-button').waitFor();
  const ready = Date.now() - started;
  await page.waitForLoadState('load');
  const paint = await page.evaluate(() => window.performance.getEntriesByName('first-contentful-paint')[0]?.startTime ?? 0);
  firstLoads.push({ paint, ready, bytes });
  await context.close();
}
out.firstLoad = { firstPaint: both(firstLoads.map((one) => one.paint)), ready: both(firstLoads.map((one) => one.ready)), kilobytes: Math.round(median(firstLoads.map((one) => one.bytes)) / 1024) };

const work = largeWork();
out.savedKilobytes = Math.round(work.length / 1024);
const context = await browser.newContext({ viewport: { width: 375, height: 812 } });
const page = await context.newPage();
const cdp = await context.newCDPSession(page);
await page.goto(site);
await page.evaluate((text) => {
  window.localStorage.setItem('qa-platform:locale', 'en');
  window.localStorage.setItem('qa-platform:workspace', text);
}, work);
await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
/** From the change of page to the moment the browser has painted it. */
const open = async (route) => {
  const times = [];
  for (let i = 0; i < 7; i++) {
    await page.evaluate(() => (window.location.hash = '#/later'));
    await page.waitForTimeout(150);
    times.push(await page.evaluate((to) => new Promise((done) => {
      const from = window.performance.now();
      window.location.hash = to;
      window.addEventListener('hashchange', () => window.requestAnimationFrame(() => setTimeout(() => done(window.performance.now() - from), 0)), { once: true });
    }), `#/${route}`));
  }
  return both(times);
};
const reload = [];
for (let i = 0; i < 5; i++) {
  const started = Date.now();
  await page.reload({ waitUntil: 'commit' });
  await page.getByTestId('run-button').waitFor();
  reload.push(Date.now() - started);
}
out.large = { reload: both(reload), home: await open('home'), manual: await open('manual'), library: await open('library'), report: await open('report') };
await page.evaluate(() => (window.location.hash = '#/library'));
const saves = [];
for (let i = 0; i < 5; i++) {
  await page.getByTestId('glossary-term').fill(`the basket ${i}`);
  await page.getByTestId('glossary-value').fill('Cart');
  saves.push(await page.evaluate(() => {
    const from = window.performance.now();
    document.querySelector('[data-testid="glossary-add"]').click();
    return new Promise((done) => window.requestAnimationFrame(() => setTimeout(() => done(window.performance.now() - from), 0)));
  }));
}
out.large.saveOneWord = both(saves);
console.log(JSON.stringify(out, null, 1));
await browser.close();
server.close();
