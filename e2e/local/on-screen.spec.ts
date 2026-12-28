import { spawn } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { resolve } from 'node:path';
import { expect, test } from '@playwright/test';
import { generatePlaywright } from '@qa/codegen';
import { runTest, type Result, type RunResult, type Step } from '@qa/core';
import { PlaywrightDriver } from '@qa/runner-playwright';

/**
 * A check is about what a person can see. Each page here once fooled the engine, or could. Every case is run
 * by the local engine and by the code that is exported for it, and both must give the same answer.
 */
const ROOT = resolve(import.meta.dirname, '..', '..');
const AGENT = readFileSync(resolve(ROOT, 'apps/local/dist/page-agent.js'), 'utf8');

type Bare = Step extends infer S ? (S extends Step ? Omit<S, 'id' | 'source'> : never) : never;
const see = (text: string): Bare => ({ kind: 'expectVisible', text });
const no = (text: string): Bare => ({ kind: 'expectHidden', text });
const press = (name: string): Bare => ({ kind: 'click', target: { name } });
const total = (number: number): Bare => ({ kind: 'expectValue', label: 'Total', expected: { number } });

interface Case {
  html: string;
  steps: Bare[];
  want: Result;
  status?: number;
  /** The site sends the browser here instead. */
  sentTo?: string;
}

const DEAD = '<button>Apply coupon</button>';
const TOTAL = '<p><span>Total</span> <span>105 SAR</span></p>';
const CASES: Record<string, Case> = {
  // Not there for anybody.
  'opacity-0': { html: '<p style="opacity:0">Order placed</p>', steps: [see('Order placed')], want: 'failed' },
  'opacity-0-around': { html: '<div style="opacity:0"><p>Order placed</p></div>', steps: [see('Order placed')], want: 'failed' },
  'off-the-page': { html: '<p style="position:absolute;left:-9999px">Order placed</p>', steps: [see('Order placed')], want: 'failed' },
  'pushed-out': { html: '<p style="text-indent:-9999px">Order placed</p>', steps: [see('Order placed')], want: 'failed' },
  'screen-reader-only': { html: '<p style="position:absolute;width:1px;height:1px;overflow:hidden">Order placed</p>', steps: [see('Order placed')], want: 'failed' },
  'closed-to-zero': { html: '<div style="height:0;overflow:hidden"><p>Order placed</p></div>', steps: [see('Order placed')], want: 'failed' },
  'scaled-to-nothing': { html: '<p style="transform:scale(0)">Order placed</p>', steps: [see('Order placed')], want: 'failed' },
  'no-size-letters': { html: '<p style="font-size:0">Order placed</p>', steps: [see('Order placed')], want: 'failed' },
  'transparent-letters': { html: '<p style="color:transparent">Order placed</p>', steps: [see('Order placed')], want: 'failed' },
  'closed-details': { html: '<details><summary>More</summary>Order placed</details>', steps: [see('Order placed')], want: 'failed' },
  'open-details': { html: '<details open><summary>More</summary>Order placed</details>', steps: [see('Order placed'), see('More')], want: 'passed' },
  'half-hidden-sentence': { html: '<p>Your cart is <span style="display:none">empty</span></p>', steps: [see('Your cart is empty')], want: 'failed' },
  'hidden-value': { html: '<p><span>Total</span> <span style="display:none">105 SAR</span></p>', steps: [total(105)], want: 'failed' },
  // There, although it is written in an unusual way.
  'shown-in-hidden': { html: '<div style="visibility:hidden"><p style="visibility:visible">Payment failed</p></div>', steps: [no('Payment failed')], want: 'failed' },
  'contents-box': { html: '<p style="display:contents">Payment failed</p>', steps: [no('Payment failed')], want: 'failed' },
  'hidden-but-drawn': { html: '<style>.b{display:flex}</style><div class="b" hidden>Payment failed</div>', steps: [no('Payment failed')], want: 'failed' },
  'button-value': { html: '<form><input type="submit" value="Pay now"></form>', steps: [no('Pay now')], want: 'failed' },
  'button-value-seen': { html: '<form><input type="submit" value="Pay now"></form>', steps: [see('Pay now')], want: 'passed' },
  'below-the-fold': { html: '<div style="height:4000px"></div><p>Order placed</p>', steps: [see('Order placed')], want: 'passed' },
  'in-a-scroller': { html: '<div style="height:60px;overflow:auto"><div style="height:900px"></div><p>Order placed</p></div>', steps: [see('Order placed')], want: 'passed' },
  'out-of-a-clipped-box': { html: '<div style="height:0;overflow:hidden"><p style="position:absolute;top:200px">Order placed</p></div>', steps: [see('Order placed')], want: 'passed' },
  'wide-rtl': { html: '<div dir="rtl" style="width:300px;overflow:auto"><p style="width:900px">تم الطلب</p></div>', steps: [see('تم الطلب')], want: 'passed' },
  'gradient-letters': { html: '<h2 style="background:linear-gradient(red,blue);background-clip:text;-webkit-background-clip:text;color:transparent">Order placed</h2>', steps: [see('Order placed')], want: 'passed' },
  'two-parts': { html: '<p>Your <b>cart</b> is empty</p>', steps: [see('Your cart is empty')], want: 'passed' },
  // Numbers.
  'longer-number': { html: '<p>Total 1050 SAR</p>', steps: [see('Total 105')], want: 'failed' },
  'decimals': { html: '<p>Total 105.50 SAR</p>', steps: [see('Total 105')], want: 'failed' },
  'end-of-sentence': { html: '<p>The total is 105.</p>', steps: [see('total is 105')], want: 'passed' },
  'minus': { html: '<p><span>Total</span> <span>-105 SAR</span></p>', steps: [total(105)], want: 'failed' },
  'minus-before-currency': { html: '<p><span>Total</span> <span>-$105</span></p>', steps: [total(105)], want: 'failed' },
  'dash-between': { html: '<p><span>Total</span> <span>- 105 SAR</span></p>', steps: [total(105)], want: 'passed' },
  // A missing text says nothing when the page is not there.
  'error-page': { html: '<h1>Something went wrong</h1>', status: 500, steps: [no('Payment failed')], want: 'inconclusive' },
  'not-found-page': { html: '<h1>Not found</h1>', status: 404, steps: [no('Payment failed')], want: 'inconclusive' },
  'empty-page': { html: '', steps: [no('Payment failed')], want: 'inconclusive' },
  'sign-in-instead': { html: '', sentTo: 'sign-in', steps: [no('Payment failed')], want: 'inconclusive' },
  'sign-in-itself': { html: '<label>Password <input type="password"></label>', steps: [no('Payment failed')], want: 'passed' },
  'error-page-known': { html: '<h1>Not found</h1>', status: 404, steps: [see('Not found'), no('Payment failed')], want: 'passed' },
  'good-page': { html: '<h1>Orders</h1>', steps: [no('Payment failed')], want: 'passed' },
  'message-after-1200': { html: '<p id="o"></p><script>setTimeout(() => (o.textContent = "Payment failed"), 1200)</script>', steps: [no('Payment failed')], want: 'failed' },
  // What a page does by itself is no answer to a press.
  'clock-300': { html: `<p id="c">0</p><script>setInterval(() => (c.textContent = +c.textContent + 1), 300)</script>${TOTAL}${DEAD}`, steps: [see('Total'), press('Apply coupon'), total(105)], want: 'inconclusive' },
  'dead-button': { html: `${TOTAL}${DEAD}`, steps: [press('Apply coupon'), total(105)], want: 'inconclusive' },
  'clock-and-answer': { html: '<p id="c">0</p><script>setInterval(() => (c.textContent = +c.textContent + 1), 300)</script><p id="o"></p><button onclick="setTimeout(() => (o.textContent = \'Saved\'), 900)">Save</button>', steps: [press('Save'), see('Saved')], want: 'passed' },
  'written-before': { html: '<p id="o"></p><script>o.textContent = "Loading"; setTimeout(() => (o.textContent = "Ready"), 50)</script><button onclick="o.textContent = \'Saved\'">Save</button>', steps: [see('Ready'), press('Save'), see('Saved')], want: 'passed' },
};

const PAGES: Record<string, string> = { 'sign-in': '<h1>Welcome back</h1><label>Password <input type="password"></label>' };
let server: Server;
let origin = '';
const posts = new Map<string, number>();
const order = (path: string, answer: string): string => `<button onclick="fetch('/${path}', { method: 'POST' }).then(() => { o.textContent = '${answer}' })">Place order</button><p id="o"></p>`;

test.beforeAll(async () => {
  server = createServer((req, res) => {
    const name = (req.url ?? '').slice(1);
    if (req.method === 'POST') {
      posts.set(name, (posts.get(name) ?? 0) + 1);
      res.end('ok');
      return;
    }
    const one = CASES[name];
    if (one?.sentTo) {
      res.writeHead(302, { Location: `/${one.sentTo}` }).end();
      return;
    }
    res.writeHead(one?.status ?? 200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(`<!doctype html><title>Shop</title><body>${one?.html ?? PAGES[name] ?? order(name, name === 'order-late' ? "Sending'; setTimeout(() => { o.textContent = 'Thank you' }, 1800); '" : 'Sorry')}</body>`);
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}/`;
});
test.afterAll(() => new Promise<void>((done) => server.close(() => done())));
const testOf = (id: string, steps: Bare[]) => ({ id, title: id, locale: 'en' as const, appId: 'a', startPath: id, source: '', steps: steps.map((step, i) => ({ ...step, id: `s${i + 1}`, source: '' }) as Step) });
const all = async <T>(names: string[], work: (name: string) => Promise<T>): Promise<Map<string, T>> => {
  const out = new Map<string, T>();
  const left = [...names];
  await Promise.all(Array.from({ length: 4 }, async () => {
    for (let name = left.shift(); name !== undefined; name = left.shift()) out.set(name, await work(name));
  }));
  return out;
};

test('the engine and the exported code read a page as a person does, and give the same answer', async ({ browser }, info) => {
  test.skip(info.project.name !== 'desktop', 'the engine has one browser size of its own');
  const engine = await all(Object.keys(CASES), async (name): Promise<RunResult> => {
    const driver = new PlaywrightDriver({ baseUrl: origin, agentSource: AGENT, newContext: () => browser.newContext(), writes: 'allow', timeoutMs: 1500, screenshots: false });
    try {
      return await runTest(testOf(name, CASES[name]!.steps), driver);
    } finally {
      await driver.close();
    }
  });

  const dir = resolve(ROOT, 'e2e/.results/on-screen');
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  for (const [name, run] of engine) writeFileSync(resolve(dir, `${name}.spec.ts`), generatePlaywright(testOf(name, CASES[name]!.steps), run).code);
  writeFileSync(resolve(dir, 'playwright.config.ts'), `export default { testDir: '.', fullyParallel: true, workers: 4, timeout: 30000, expect: { timeout: 1500 }, use: { baseURL: '${origin}' }, outputDir: './output', reporter: [['json', { outputFile: 'report.json' }]] };\n`);
  // The server of these pages lives in this process, so it must not be blocked.
  await new Promise<void>((done) => spawn('npx', ['playwright', 'test', '-c', '"' + resolve(dir, 'playwright.config.ts') + '"'], { cwd: ROOT, shell: true, stdio: 'ignore' }).on('close', () => done()));
  const report = JSON.parse(readFileSync(resolve(dir, 'report.json'), 'utf8')) as { suites: Array<{ file: string; specs: Array<{ tests: Array<{ status: string }> }> }> };
  const code = new Map(report.suites.map((suite) => [suite.file.replace(/\.spec\.ts$/, ''), { expected: 'passed', unexpected: 'failed', skipped: 'inconclusive' }[suite.specs[0]?.tests[0]?.status ?? '']]));

  const told = Object.keys(CASES).map((name) => `${name}: engine ${engine.get(name)?.verdict.result}, code ${code.get(name)}`);
  expect(told).toEqual(Object.entries(CASES).map(([name, one]) => `${name}: engine ${one.want}, code ${one.want}`));
  expect(engine.get('error-page')?.verdict).toMatchObject({ reason: 'page-in-doubt', cause: null });
});

test('an order is never sent a second time to look at a failure again', async ({ browser }, info) => {
  test.skip(info.project.name !== 'desktop', 'the engine has one browser size of its own');
  const run = async (name: string, options: { stopAfterPress?: boolean } = {}): Promise<RunResult> => {
    const driver = new PlaywrightDriver({ baseUrl: origin, agentSource: AGENT, newContext: () => browser.newContext(), writes: 'allow', timeoutMs: 600, screenshots: false });
    let stopped = false;
    try {
      return await runTest(testOf(name, [press('Place order'), see('Thank you')]), driver, {
        stopped: () => stopped,
        onEvent: (event) => {
          if (options.stopAfterPress && event.type === 'step-end') stopped = true;
        },
      });
    } finally {
      await driver.close();
    }
  };
  const [wrong, late, stopped] = await Promise.all([run('order-wrong'), run('order-late'), run('order-stopped', { stopAfterPress: true })]);
  // It still fails, after a second look at the same screen, and says that the steps were not done again.
  expect(wrong.verdict).toMatchObject({ result: 'failed', reason: 'check-failed', attempts: 1, notRepeated: true });
  expect(late.verdict).toMatchObject({ result: 'inconclusive', reason: 'attempts-disagree', attempts: 1 });
  expect(stopped.attempts).toHaveLength(1);
  expect(Object.fromEntries(posts)).toEqual({ 'order-wrong': 1, 'order-late': 1, 'order-stopped': 1 });
});
