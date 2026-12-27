import { readFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { resolve } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import type { Step, TestCase } from '@qa/core';
import { tryFailures, type FailureReport } from '@qa/failures';
import { PlaywrightDriver } from '@qa/runner-playwright';
import { watchErrors } from '../lab/helpers';

/** The failure simulation in a real browser: what reaches a server, that the failure really happens, and the local app's own screen. */

const AGENT = readFileSync(resolve(import.meta.dirname, '..', '..', 'apps/local/dist/page-agent.js'), 'utf8');
const WAIT = { timeout: 200_000 };
const PAGE = `<!doctype html><title>Shop</title><body><h1>Shop</h1>
<button id="show">Show offers</button><button id="add">Add tea</button><button id="quiet">Count visit</button><a href="/next">Next page</a>
<form method="post" action="/buy"><button>Buy now</button></form><div id="out"></div>
<script>const say=(t)=>{out.innerHTML='<p>'+t+'</p>'};
show.onclick=()=>{const slow=setTimeout(()=>say('Loading offers'),700);fetch('/offers').then((r)=>{clearTimeout(slow);say(r.ok?'Two offers':r.status===401?'Sign in again':'Sorry, try again')},()=>{clearTimeout(slow);say('No connection')});};
add.onclick=()=>{fetch('/add',{method:'POST',body:'tea'}).then(()=>say('Tea added'),()=>say('Tea added'));};
quiet.onclick=()=>{fetch('/count').then(()=>{},()=>{});};</script></body>`;

let server: Server;
let origin = '';
let seen: string[] = [];
test.beforeAll(async () => {
  server = createServer((req, res) => {
    seen.push(`${req.method} ${req.url}`);
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(PAGE);
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}/`;
});
test.afterAll(() => new Promise<void>((done) => server.close(() => done())));

const press = (id: string, name: string): Step => ({ id, kind: 'click', source: '', target: { name } });
const sees = (id: string, text: string): Step => ({ id, kind: 'expectVisible', source: '', text });
const testOf = (...steps: Step[]): TestCase => ({ id: 't', title: 't', locale: 'en', appId: 'a', startPath: '', source: '', steps });

test('the failure is really made, and nothing is ever sent, also where changes are allowed', async ({ browser }, info) => {
  test.skip(info.project.name !== 'desktop', 'the engine has one browser size of its own');
  test.setTimeout(200_000);
  const on = async (one: TestCase, writes: 'ask' | 'allow', signedIn = false): Promise<FailureReport> => {
    const driver = new PlaywrightDriver({ baseUrl: origin, agentSource: AGENT, newContext: () => browser.newContext(), writes, sendNothing: 'hold', signedIn, screenshots: false, timeoutMs: 800 });
    try {
      return (await tryFailures(one, driver)) as FailureReport;
    } finally {
      await driver.close();
    }
  };
  const said = (report: FailureReport): string[] => report.results.map((one) => `${one.kind} ${one.outcome} ${one.why}`);
  seen = [];
  const [buy, add, allowed] = await Promise.all([on(testOf(press('s1', 'Buy now'), sees('s2', 'Shop')), 'allow'), on(testOf(press('s1', 'Add tea'), sees('s2', 'Tea added')), 'ask'), on(testOf(press('s1', 'Add tea'), sees('s2', 'Tea added')), 'allow')]);
  // What reads like an order is not pressed at all.
  expect(buy).toMatchObject({ why: 'not-passing', first: { result: 'blocked', reason: 'needs-approval' }, results: [] });
  // What only shows that it sends once it is pressed is stopped on its way out, and is then no fault of the page.
  for (const report of [add, allowed]) expect(report.results.filter((one) => one.outcome === 'bad')).toEqual([]);
  expect(seen.filter((one) => !one.startsWith('GET'))).toEqual([]);

  seen = [];
  const offers = await on(testOf(press('s1', 'Show offers'), sees('s2', 'Two offers')), 'ask', true);
  expect(said(offers)).toEqual(['slow well waited', 'offline well said-so', 'session well said-so', 'api well said-so', 'double well once']);
  // Offline, expired and refused never reached the server; the ordinary run, the slow one and the two quick presses did.
  expect(seen.filter((one) => one === 'GET /offers')).toHaveLength(4);
  // A press that shows nothing even when all is well, and one that opens a whole page.
  const quiet = await on(testOf(press('s1', 'Count visit'), sees('s2', 'Shop')), 'ask');
  expect(quiet.why ?? said(quiet).filter((one) => one.includes('bad'))).toBe('not-passing');
  const next = await on(testOf(press('s1', 'Next page'), sees('s2', 'Shop')), 'ask');
  expect(said(next).slice(0, 4)).toEqual(['slow not-tried page-load', 'offline not-tried page-load', 'session not-tried page-load', 'api not-tried page-load']);
  expect(seen.filter((one) => !one.startsWith('GET'))).toEqual([]);
});

async function openLocal(page: Page, locale: 'en' | 'ar'): Promise<void> {
  await page.addInitScript((value) => {
    if (window.top === window) window.localStorage.setItem('qa-platform:locale', value);
  }, locale);
  await page.goto('./');
  await expect(page.locator('html')).toHaveAttribute('lang', locale);
}

// Without a bug every failure is handled well, but two presses on "Add to cart" are two pieces: that stays undecided.
for (const [locale, bugs, state] of [['en', 'F2', 'bad'], ['ar', 'none', 'undecided']] as const) {
  test(`local app (${locale}): failures are simulated on a saved test, said in words and kept on disk`, async ({ page }, info) => {
    test.setTimeout(300_000);
    const errors = watchErrors(page);
    await openLocal(page, locale);
    await page.getByTestId('site-address').fill(`localhost:4173/qa-platform/demo/shop/?bugs=${bugs}&t=failures-${locale}-${info.project.name}`);
    await page.getByTestId('site-explore').click();
    await expect(page.getByTestId('site-done')).toBeVisible(WAIT);
    await page.getByTestId('site-build').click();
    await page.getByTestId('builder-kind').selectOption('click');
    await page.getByTestId('builder-target').selectOption('Add to cart: Saffron');
    await page.getByTestId('builder-add').click();
    await page.getByTestId('builder-kind').selectOption('see');
    await page.getByTestId('builder-target').selectOption({ index: 1 });
    await page.getByTestId('builder-add').click();
    await page.getByTestId('builder-run').click();
    await expect(page.getByTestId('verdict').last()).toHaveAttribute('data-result', 'passed', WAIT);
    await page.getByTestId('save-test').last().click();
    await page.goto('./#/library');
    const row = page.getByTestId('library-table').locator('tbody tr');
    await row.getByTestId('failures-open').click();
    await page.getByTestId('failures-start').press('Enter');
    await expect(page.getByTestId('failures-found')).toHaveAttribute('data-state', state, WAIT);
    await expect(page.locator('[data-kind="api"][data-outcome="well"]')).toHaveCount(1);
    if (state === 'bad') await expect(page.locator('[data-kind="offline"][data-outcome="bad"]')).toHaveCount(1);
    await page.reload();
    await expect(row.locator('[data-failures]')).toHaveAttribute('data-failures', state);
    await page.goto('./#/report');
    await expect(page.getByTestId('report-failures')).toHaveCount(1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
    expect(errors).toEqual([]);
  });
}
