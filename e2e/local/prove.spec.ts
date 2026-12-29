import { readFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { resolve } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import type { Step, TestCase } from '@qa/core';
import { proveTest, type Proof } from '@qa/proof';
import { PlaywrightDriver } from '@qa/runner-playwright';
import { watchErrors } from '../lab/helpers';

/** "Prove it can fail" in a real browser: what reaches a server while the app is broken on purpose, and the local app's own screen. */

const AGENT = readFileSync(resolve(import.meta.dirname, '..', '..', 'apps/local/dist/page-agent.js'), 'utf8');
const WAIT = { timeout: 90_000 };
/** A shop that keeps its orders on the server. The page's own script listens on the window, before anything else could. */
const SHOP = `<!doctype html><meta http-equiv="Content-Security-Policy" content="default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self'"><title>Shop</title><body><h1>Shop</h1><div id="out"></div><button id="add">Add tea</button><form method="post" action="/buy"><button>Buy now</button></form>
<script>window.addEventListener('click', (e) => { if (e.target.id === 'add') fetch('/add', { method: 'POST' }).then(() => { out.innerHTML = '<p>Tea added</p>'; }); }, true);</script></body>`;

let server: Server;
let origin = '';
let sent: string[] = [];
test.beforeAll(async () => {
  server = createServer((req, res) => {
    if (req.method !== 'GET') sent.push(`${req.method} ${req.url}`);
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(req.url === '/buy' ? '<!doctype html><title>Thanks</title><body><h1>Thank you</h1></body>' : req.url === '/add' ? 'ok' : SHOP);
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}/`;
});
test.afterAll(() => new Promise<void>((done) => server.close(() => done())));

const press = (id: string, name: string): Step => ({ id, kind: 'click', source: '', target: { name } });
const sees = (id: string, text: string): Step => ({ id, kind: 'expectVisible', source: '', text });
const testOf = (...steps: Step[]): TestCase => ({ id: 't', title: 't', locale: 'en', appId: 'a', startPath: '', source: '', steps });

test('a broken press sends nothing to a real server, and no later press does either', async ({ browser }, info) => {
  test.skip(info.project.name !== 'desktop', 'the engine has one browser size of its own');
  const prove = async (one: TestCase, writes: 'ask' | 'allow'): Promise<{ proof: Proof | null; sent: string[] }> => {
    sent = [];
    const driver = new PlaywrightDriver({ baseUrl: origin, agentSource: AGENT, newContext: () => browser.newContext(), writes, screenshots: false, faults: true, timeoutMs: 800 });
    try {
      return { proof: await proveTest(one, driver), sent: [...sent].sort() };
    } finally {
      await driver.close();
    }
  };

  // Only the ordinary run before the fault sends its one request. The two broken runs send none.
  const add = await prove(testOf(press('s1', 'Add tea'), sees('s2', 'Tea added')), 'allow');
  expect(add.proof).toMatchObject({ outcome: 'proven', faults: [{ kind: 'ignored', outcome: 'caught', endedAt: 's2' }] });
  expect(add.sent).toEqual(['POST /add']);

  // A press that sends a form is swallowed too: one order from the ordinary run, none from the broken ones.
  const buy = await prove(testOf(press('s1', 'Buy now'), sees('s2', 'Thank you')), 'allow');
  expect(buy.proof).toMatchObject({ outcome: 'proven', faults: [{ outcome: 'caught' }] });
  expect(buy.sent).toEqual(['POST /buy']);

  // The first press is broken and its check does not notice. The order after it would be another order than the
  // test means, so it is held, although this site may be changed. That is said to be no proof.
  const both = await prove(testOf(press('s1', 'Add tea'), sees('s2', 'Shop'), press('s3', 'Buy now'), sees('s4', 'Thank you')), 'allow');
  expect(both.proof?.faults).toMatchObject([{ stepId: 's1', outcome: 'unclear', why: 'stopped', endedAt: 's3', silent: ['s2'] }, { stepId: 's3', outcome: 'caught' }]);
  expect(both.sent.filter((one) => one === 'POST /buy')).toHaveLength(1);

  // On a site that must not be changed nothing is approved here: held at the first press, exactly as in a run.
  const ask = await prove(testOf(press('s1', 'Buy now'), sees('s2', 'Thank you')), 'ask');
  expect(ask.proof).toMatchObject({ outcome: 'not-proven', why: 'not-passing', first: { result: 'blocked', reason: 'needs-approval' }, faults: [] });
  expect(ask.sent).toEqual([]);

  // A failed page works under a strict content policy as well.
  const page = await prove(testOf({ id: 's1', kind: 'expectHidden', source: '', text: 'Sold out' }), 'ask');
  expect(page.proof).toMatchObject({ outcome: 'weak', faults: [{ kind: 'error-page', stepId: 'start', outcome: 'missed' }] });
});

async function openLocal(page: Page, locale: 'en' | 'ar'): Promise<void> {
  await page.addInitScript((value) => {
    if (window.top === window) window.localStorage.setItem('qa-platform:locale', value);
  }, locale);
  await page.goto('./');
  await expect(page.locator('html')).toHaveAttribute('lang', locale);
}

for (const [locale, text, answer] of [['en', 'Your cart', 'proven'], ['ar', 'Products', 'weak']] as const) {
  test(`local app (${locale}): a saved test is ${answer}, said in words and kept on disk, and its runs stay as they were`, async ({ page }, info) => {
    const errors = watchErrors(page);
    await openLocal(page, locale);
    await page.getByTestId('site-address').fill(`localhost:4173/qa-platform/demo/shop/?t=prove-${locale}-${info.project.name}`);
    await page.getByTestId('site-explore').click();
    await expect(page.getByTestId('site-done')).toBeVisible(WAIT);
    await page.getByTestId('site-build').click();
    for (const [kind, target] of [['click', 'Cart'], ['see', text]] as const) {
      await page.getByTestId('builder-kind').selectOption(kind);
      await page.getByTestId('builder-target').selectOption(target);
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
    await expect(row.locator('[data-proof]')).toHaveAttribute('data-proof', 'none');
    await row.getByTestId('proof-run').click();
    // A site on this computer may be changed, so it says what that means and waits for a yes.
    await expect(page.getByTestId('proof-ask')).toContainText('3');
    await page.getByTestId('proof-go').click();
    await expect(page.getByTestId('proof-answer')).toHaveAttribute('data-proof', answer, WAIT);
    await expect(page.getByTestId('proof-fault')).toHaveCount(1);
    await expect(page.getByTestId('proof-advice')).toHaveCount(answer === 'weak' ? 1 : 0);
    // Proven or weak, one run is too little for a Trust Score, and that is said instead of a number.
    await expect(row.getByTestId('trust')).toHaveAttribute('data-trust', 'not-enough');
    await page.reload();
    await expect(row.locator('[data-proof]')).toHaveAttribute('data-proof', answer);
    await row.scrollIntoViewIfNeeded();
    await expect(row.locator('td').nth(2)).toHaveText(lastRun, { useInnerText: true });
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
    expect(errors).toEqual([]);
  });
}
