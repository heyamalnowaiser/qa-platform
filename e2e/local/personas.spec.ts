import { readFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { resolve } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import type { Step, TestCase } from '@qa/core';
import { tryPersona, type Persona, type PersonaReport } from '@qa/personas';
import { PlaywrightDriver } from '@qa/runner-playwright';
import { watchErrors } from '../lab/helpers';

/** Tester personalities in a real browser: what reaches a server, what the keyboard can do, and the local app's own screen. */

const AGENT = readFileSync(resolve(import.meta.dirname, '..', '..', 'apps/local/dist/page-agent.js'), 'utf8');
const WAIT = { timeout: 120_000 };
const PAGE = `<!doctype html><title>Shop</title><style>.odd:focus{outline:none}</style><body><h1>Shop</h1><div id="top"></div>
<button id="show">Show offers</button><button id="add">Add tea</button><button id="ping">Say hello</button><button id="push">Push down</button>
<form method="post" action="/buy"><button>Buy now</button></form>
<div id="fake" role="button" tabindex="0" onclick="out.innerHTML='<p>Opened by mouse</p>'">Mouse only</div><div id="out"></div>
<script>const say=(t)=>{out.innerHTML='<p>'+t+'</p>'};let n=0;
show.onclick=()=>{n++;say(n===1?'Two offers':'No more to show');};
add.onclick=()=>{say('Tea added');fetch('/add',{method:'POST'}).catch(()=>{});};
push.onclick=()=>{document.getElementById('top').innerHTML='<p>Pushed</p><p style="height:80px"></p>';};
ping.onclick=()=>{say('Hello');navigator.sendBeacon('/beacon','x');new Image().src='/seen.png';};</script></body>`;

const COUNT = `<!doctype html><title>Count</title><body><button id="b">Count</button><p id="out"></p><script>let n=0,d=0;const say=()=>{out.textContent=n+' presses, '+d+' double';};b.onclick=()=>{n++;say();};b.ondblclick=()=>{d++;say();};</script></body>`;

let server: Server;
let origin = '';
let sent: string[] = [];
test.beforeAll(async () => {
  server = createServer((req, res) => {
    if (req.method !== 'GET') sent.push(`${req.method} ${req.url}`);
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(req.url === '/count' ? COUNT : PAGE);
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}/`;
});
test.afterAll(() => new Promise<void>((done) => server.close(() => done())));

const press = (id: string, name: string): Step => ({ id, kind: 'click', source: '', target: { name } });
const sees = (id: string, text: string): Step => ({ id, kind: 'expectVisible', source: '', text });
const testOf = (...steps: Step[]): TestCase => ({ id: 't', title: 't', locale: 'en', appId: 'a', startPath: '', source: '', steps });

test('nothing is ever sent, on none of the ways, also where changes are allowed', async ({ browser }, info) => {
  test.skip(info.project.name !== 'desktop', 'the engine has one browser size of its own');
  test.setTimeout(150_000);
  const as = async (one: TestCase, persona: Persona, writes: 'ask' | 'allow'): Promise<PersonaReport> => {
    const driver = new PlaywrightDriver({ baseUrl: origin, agentSource: AGENT, newContext: () => browser.newContext(), writes, sendNothing: 'hold', screenshots: false, timeoutMs: 800 });
    try {
      return (await tryPersona(one, driver, persona)) as PersonaReport;
    } finally {
      await driver.close();
    }
  };
  sent = [];
  for (const writes of ['ask', 'allow'] as const)
    for (const persona of ['impatient', 'keyboard'] as const) {
      // What reads like an order is not pressed at all.
      expect(await as(testOf(press('s1', 'Buy now'), sees('s2', 'Shop')), persona, writes)).toMatchObject({ why: 'not-passing', first: { result: 'blocked', reason: 'needs-approval' }, moments: [] });
      // What only shows that it sends once it is pressed is stopped on its way out, and is then no bug of the page.
      for (const one of [testOf(press('s1', 'Add tea'), sees('s2', 'Tea added')), testOf(press('s1', 'Say hello'), sees('s2', 'Hello'))]) expect((await as(one, persona, writes)).moments.filter((moment) => moment.outcome === 'bug')).toEqual([]);
    }
  expect(sent).toEqual([]);

  // A counter that means what it shows: twice slowly ends the same way, so it is not called a bug.
  const offers = await as(testOf(press('s1', 'Show offers'), sees('s2', 'Two offers')), 'impatient', 'ask');
  expect(offers.moments.find((one) => one.way === 'double')).toMatchObject({ outcome: 'undecided', why: 'same-slowly' });
  // The button moves away under the second press. That press goes nowhere, and it is not claimed that all went well.
  const moved = await as(testOf(press('s1', 'Push down'), sees('s2', 'Pushed')), 'impatient', 'ask');
  expect(moved.moments.find((one) => one.way === 'double')).toMatchObject({ outcome: 'undecided', why: 'not-done' });
  // Real keys: a thing that listens to the mouse only cannot be pressed.
  const mouse = await as(testOf(press('s1', 'Mouse only'), sees('s2', 'Opened by mouse')), 'keyboard', 'ask');
  expect(mouse.moments).toMatchObject([{ way: 'keys', outcome: 'bug', fact: { code: 'keys-dead', params: { name: 'Mouse only' } } }]);
  expect(mouse.tabs).toBeGreaterThan(0);
  const keys = await as(testOf(press('s1', 'Show offers'), sees('s2', 'Two offers')), 'keyboard', 'ask');
  expect(keys.moments).toMatchObject([{ way: 'keys', outcome: 'fine' }]);
  expect(sent).toEqual([]);
});

test('a quick double press is two presses, not three', async ({ browser }, info) => {
  test.skip(info.project.name !== 'desktop', 'the engine has one browser size of its own');
  const driver = new PlaywrightDriver({ baseUrl: origin, agentSource: AGENT, newContext: () => browser.newContext(), sendNothing: 'hold', screenshots: false, timeoutMs: 800 });
  try {
    await driver.reset('count');
    expect(await driver.press({ id: 's1', kind: 'click', source: '', target: { name: 'Count' } }, 'twice')).toMatchObject({ status: 'ok' });
    expect(await driver.seesNow('2 presses, 1 double')).toBe(true);
  } finally {
    await driver.close();
  }
});

async function openLocal(page: Page, locale: 'en' | 'ar'): Promise<void> {
  await page.addInitScript((value) => {
    if (window.top === window) window.localStorage.setItem('qa-platform:locale', value);
  }, locale);
  await page.goto('./');
  await expect(page.locator('html')).toHaveAttribute('lang', locale);
}

for (const [locale, bugs, state] of [['en', 'P4', 'bug'], ['ar', 'none', 'fine']] as const) {
  test(`local app (${locale}): a saved test done with the keyboard and by a new user, said in words and kept on disk`, async ({ page }, info) => {
    test.setTimeout(240_000);
    const errors = watchErrors(page);
    await openLocal(page, locale);
    await page.getByTestId('site-address').fill(`localhost:4173/qa-platform/demo/shop/?bugs=${bugs}&t=persona-${locale}-${info.project.name}`);
    await page.getByTestId('site-explore').click();
    await expect(page.getByTestId('site-done')).toBeVisible(WAIT);
    await page.getByTestId('site-build').click();
    for (const [kind, target] of [['open', 'Cart'], ['see', 'Your cart']] as const) {
      await page.getByTestId('builder-kind').selectOption(kind);
      const options = page.getByTestId('builder-target');
      if (kind === 'open') await options.selectOption({ index: await options.locator('option').evaluateAll((all) => all.findIndex((one) => /cart/i.test(`${(one as HTMLOptionElement).value} ${one.textContent}`))) });
      else await options.selectOption(target);
      await page.getByTestId('builder-add').click();
    }
    await page.getByTestId('builder-run').click();
    await expect(page.getByTestId('verdict').last()).toHaveAttribute('data-result', 'passed', WAIT);
    await page.getByTestId('save-test').last().click();
    await page.goto('./#/library');
    const row = page.getByTestId('library-table').locator('tbody tr');
    // On a phone a row is only drawn when it comes near the screen, and one that is not drawn reads as empty.
    await row.scrollIntoViewIfNeeded();
    await expect(row.locator('td').nth(2)).toHaveText(/\S/, { useInnerText: true });
    const lastRun = await row.locator('td').nth(2).innerText();
    await row.getByTestId('persona-open').click();
    await expect(page.getByTestId('persona-panel').locator('h2')).toBeFocused();
    // Everything works here, so nothing says "only in the local app".
    await expect(page.getByTestId('persona-local-only')).toHaveCount(0);
    const card = page.locator('[data-testid="persona-card"][data-persona="new"]');
    await card.getByTestId('persona-start').press('Enter');
    await expect(card.getByTestId('persona-found')).toHaveAttribute('data-state', state, WAIT);
    await expect(card.locator('h3')).toBeFocused();
    await expect(row.locator('[data-persona="new"]')).toHaveAttribute('data-state', state);
    await page.reload();
    await expect(row.locator('[data-persona="new"]')).toHaveAttribute('data-state', state);
    await row.scrollIntoViewIfNeeded();
    await expect(row.locator('td').nth(2)).toHaveText(lastRun, { useInnerText: true });
    await page.goto('./#/report');
    await expect(page.getByTestId('report-persona')).toHaveCount(1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
    expect(errors).toEqual([]);
  });
}
