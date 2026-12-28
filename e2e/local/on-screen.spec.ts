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
const total = (number: number, unit?: string): Bare => ({ kind: 'expectValue', label: 'Total', expected: { number, ...(unit ? { unit } : {}) } });
const fill = (name: string, value: string): Bare => ({ kind: 'fill', target: { name }, value });
/** A page that says what was done on it. */
const says = (body: string): string => `<p id="o"></p>${body}`;

interface Case {
  html: string;
  steps: Bare[];
  want: Result;
  /** The exported code has no word for "could not be done": it stops, or says it is not sure. */
  code?: Result;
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
  // A value where a person finds it: in the row of a table, in a list, with words around it.
  'value-in-row': { html: '<table><tr><td>Total</td><td>2</td><td>105 SAR</td></tr></table>', steps: [total(105, 'SAR')], want: 'passed' },
  'value-in-row-wrong': { html: '<table><tr><td>Total</td><td>2</td><td>90 SAR</td></tr></table>', steps: [total(105, 'SAR')], want: 'failed' },
  'value-in-other-column': { html: '<table><tr><td>Total</td><td>105 SAR</td><td>90 SAR</td></tr></table>', steps: [total(105, 'SAR')], want: 'blocked', code: 'inconclusive' },
  'value-in-row-hidden': { html: '<table><tr><td>Total</td><td style="display:none">105 SAR</td></tr></table>', steps: [total(105)], want: 'failed' },
  'value-bold-label': { html: '<table><tr><td><b>Total</b></td><td><b>105 SAR</b></td><td><button>Change</button></td></tr></table>', steps: [total(105, 'SAR')], want: 'passed' },
  'value-under-heading': { html: '<table><thead><tr><th>Item</th><th>Total</th></tr></thead><tbody><tr><td>Coffee</td><td>105 SAR</td></tr></tbody></table>', steps: [total(105)], want: 'passed' },
  'value-heading-and-row': { html: '<table><thead><tr><th>Item</th><th>Total</th></tr></thead><tbody><tr><td>Coffee</td><td>35</td></tr><tr><td>Tea</td><td>70</td></tr></tbody><tfoot><tr><td>Total</td><td>105</td></tr></tfoot></table>', steps: [total(105)], want: 'passed' },
  'value-in-list': { html: '<dl><dt>Subtotal</dt><dd>100 SAR</dd><dt>Total</dt><dd>105 SAR</dd></dl>', steps: [total(105, 'SAR')], want: 'passed' },
  'value-in-list-wrong': { html: '<dl><dt>Total</dt><dd>100 SAR</dd><dt>Shipping</dt><dd>105 SAR</dd></dl>', steps: [total(105, 'SAR')], want: 'failed' },
  'value-with-vat': { html: '<p><span>Total</span> <span>105 SAR (VAT included)</span></p>', steps: [total(105, 'SAR')], want: 'passed' },
  'value-with-vat-rate': { html: '<p><span>Total</span> <span>105 SAR (incl. 15% VAT)</span></p>', steps: [total(105, 'SAR')], want: 'passed' },
  'value-other-unit': { html: '<p><span>Total</span> <span>105 USD</span></p>', steps: [total(105, 'SAR')], want: 'failed' },
  'value-with-colon': { html: '<p><span>Total:</span> <span>105 SAR</span></p>', steps: [total(105, 'SAR')], want: 'passed' },
  'value-browser-currency': { html: `<p><span>Total</span> <span>${new Intl.NumberFormat('ar-SA-u-nu-arab', { style: 'currency', currency: 'SAR' }).format(105)}</span></p>`, steps: [total(105, 'SAR')], want: 'passed' },
  'value-browser-minus': { html: `<p><span>Total</span> <span>${new Intl.NumberFormat('en', { style: 'currency', currency: 'SAR' }).format(-105)}</span></p>`, steps: [total(105)], want: 'failed' },
  // Text as it reads, not as it is written.
  'line-break': { html: '<h2>Welcome<br>Sara</h2>', steps: [see('Welcome Sara')], want: 'passed' },
  'cells-apart': { html: '<table><tr><td>3</td><td>0</td></tr></table>', steps: [see('30')], want: 'failed' },
  'letters-one-by-one': { html: '<h2><span style="display:inline-block">W</span><span style="display:inline-block">elcome</span></h2>', steps: [see('Welcome')], want: 'passed' },
  'arabic-digits': { html: '<p>المجموع ١٠٥ ريال</p>', steps: [see('المجموع 105 ريال')], want: 'passed' },
  'arabic-digits-longer': { html: '<p>المجموع ١٠٥٠ ريال</p>', steps: [see('المجموع 105')], want: 'failed' },
  'curly-quote': { html: '<p>You’re in</p>', steps: [see("You're in")], want: 'passed' },
  'curly-quote-hidden': { html: '<p>You’re in</p>', steps: [no("You're in")], want: 'failed' },
  // A page inside the page is on the screen as well.
  'in-a-frame': { html: '<iframe srcdoc="<p>Order placed</p>"></iframe>', steps: [see('Order placed')], want: 'passed' },
  'in-a-hidden-frame': { html: '<iframe style="display:none" srcdoc="<p>Order placed</p>"></iframe><p>Hello</p>', steps: [see('Order placed')], want: 'failed' },
  'not-in-the-frame': { html: '<iframe srcdoc="<p>Chat with us</p>"></iframe>', steps: [see('Order placed')], want: 'failed' },
  'error-in-a-frame': { html: '<iframe srcdoc="<p>Payment failed</p>"></iframe>', steps: [no('Payment failed')], want: 'failed' },
  'in-a-frame-of-another-site': { html: '<iframe id="f"></iframe><script>f.src = location.origin.replace("127.0.0.1", "localhost") + "/good-page"</script>', steps: [see('Orders'), no('Payment failed')], want: 'passed' },
  'in-a-hidden-frame-of-another-site': { html: '<iframe id="f" style="opacity:0"></iframe><p>Hello</p><script>f.src = location.origin.replace("127.0.0.1", "localhost") + "/good-page"</script>', steps: [see('Orders')], want: 'failed' },
  // Names.
  'button-hidden-words': { html: says('<button onclick="o.textContent=\'Done\'">Log in<span hidden>Please wait</span></button>'), steps: [press('Log in'), see('Done')], want: 'passed' },
  'button-picture': { html: says('<button onclick="o.textContent=\'Done\'"><img alt="cart" src="data:,">Buy</button>'), steps: [press('Buy'), see('Done')], want: 'passed' },
  'button-svg-title': { html: says('<button onclick="o.textContent=\'Done\'"><svg width="20" height="20"><title>Search</title><rect width="20" height="20"/></svg></button>'), steps: [press('Search'), see('Done')], want: 'passed' },
  'button-icon-font': { html: says('<style>.material-icons{font-family:"Material Icons"} .x::before{content:"\\e001"}</style><button class="x" onclick="o.textContent=\'Done\'"><i class="material-icons">shopping_cart</i> Cart</button>'), steps: [press('Cart'), see('Done')], want: 'passed' },
  'button-two-lines': { html: says('<button onclick="o.textContent=\'Done\'"><div>Add</div><div>to cart</div></button>'), steps: [press('Add to cart'), see('Done')], want: 'passed' },
  'button-twice': { html: says('<div style="display:none"><button>Save</button></div><button onclick="o.textContent=\'Done\'">Save</button><button aria-hidden="true">Save</button><button>Save</button>'), steps: [press('Save'), see('Done')], want: 'passed' },
  'summary': { html: '<details><summary>More</summary><p>Order placed</p></details>', steps: [press('More'), see('Order placed')], want: 'passed' },
  'field-labelled-by': { html: says('<span id="n">Email</span><input aria-labelledby="n" oninput="o.textContent=\'Hi \'+value">'), steps: [fill('Email', 'sara'), see('Hi sara')], want: 'passed' },
  'fields-same-name': { html: says('<div style="display:none"><label>Email <input></label></div><button aria-label="Email">@</button><label>Email <input oninput="o.textContent=\'Hi \'+value"></label><label>Email <input></label>'), steps: [fill('Email', 'sara'), see('Hi sara')], want: 'passed' },
  'fields-same-hint': { html: says('<input placeholder="Email" oninput="o.textContent=\'Hi \'+value"><input placeholder="Email">'), steps: [fill('Email', 'sara'), see('Hi sara')], want: 'passed' },
  'list-by-label': { html: says('<label>City <select onchange="o.textContent=\'In \'+value"><option value="">-</option><option value="r">Riyadh</option><option value="j">Jeddah</option></select></label>'), steps: [fill('City', 'Jeddah'), see('In j')], want: 'passed' },
  'list-by-value': { html: says('<label for="c">City</label><select id="c" onchange="o.textContent=\'In \'+value"><option value="r">Riyadh</option><option value="j">Jeddah</option></select>'), steps: [fill('City', 'j'), see('In j')], want: 'passed' },
  'list-without-it': { html: says('<label for="c">City</label><select id="c"><option value="r">Riyadh</option></select>'), steps: [fill('City', 'Paris')], want: 'blocked', code: 'failed' },
  'box-drawn': { html: says('<style>input{position:absolute;opacity:0;width:0;height:0}i{display:inline-block;width:16px;height:16px;border:1px solid}</style><label><input type="checkbox" onchange="o.textContent=checked?\'Agreed\':\'Not agreed\'"><i></i>I agree to the <a href="/good-page">terms of the shop</a></label>'), steps: [press('I agree to the terms of the shop'), see('Agreed')], want: 'passed' },
  'box-not-drawn': { html: says('<input id="b" type="checkbox" style="display:none" onchange="o.textContent=checked?\'Agreed\':\'Not agreed\'"><label for="b">I agree</label>'), steps: [press('I agree'), see('Agreed')], want: 'passed' },
  // What a press does without a change on the page.
  'box-ticked': { html: `${TOTAL}<label><input type="checkbox"> Gift</label>`, steps: [press('Gift'), total(105)], want: 'passed' },
  'copy': { html: `${TOTAL}<button onclick="navigator.clipboard.writeText('SAVE10').catch(() => {})">Copy</button>`, steps: [press('Copy'), total(105)], want: 'passed' },
  'dead-after-typing': { html: `${TOTAL}<label>Coupon <input></label>${DEAD}`, steps: [fill('Coupon', 'x'), press('Apply coupon'), total(105)], want: 'inconclusive' },
  'new-tab': { html: '<a href="/good-page" target="_blank">Orders page</a>', steps: [press('Orders page'), see('Orders'), no('Orders page')], want: 'passed' },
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

// Each case is a run of its own, twice, so they are asked in parts.
const PARTS = 4;
for (let part = 0; part < PARTS; part++) test(`the engine and the exported code read a page as a person does, and give the same answer (part ${part + 1} of ${PARTS})`, async ({ browser }, info) => {
  const cases = Object.entries(CASES).filter((_, at) => at % PARTS === part);
  test.skip(info.project.name !== 'desktop', 'the engine has one browser size of its own');
  const engine = await all(cases.map(([name]) => name), async (name): Promise<RunResult> => {
    const driver = new PlaywrightDriver({ baseUrl: origin, agentSource: AGENT, newContext: () => browser.newContext(), writes: 'allow', timeoutMs: 1500, screenshots: false });
    try {
      return await runTest(testOf(name, CASES[name]!.steps), driver);
    } finally {
      await driver.close();
    }
  });

  const dir = resolve(ROOT, `e2e/.results/on-screen-${part + 1}`);
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  for (const [name, run] of engine) writeFileSync(resolve(dir, `${name}.spec.ts`), generatePlaywright(testOf(name, CASES[name]!.steps), run).code);
  writeFileSync(resolve(dir, 'playwright.config.ts'), `export default { testDir: '.', fullyParallel: true, workers: 4, timeout: 30000, expect: { timeout: 1500 }, use: { baseURL: '${origin}' }, outputDir: './output', reporter: [['json', { outputFile: 'report.json' }]] };\n`);
  // The server of these pages lives in this process, so it must not be blocked.
  await new Promise<void>((done) => spawn('npx', ['playwright', 'test', '-c', '"' + resolve(dir, 'playwright.config.ts') + '"'], { cwd: ROOT, shell: true, stdio: 'ignore' }).on('close', () => done()));
  const report = JSON.parse(readFileSync(resolve(dir, 'report.json'), 'utf8')) as { suites: Array<{ file: string; specs: Array<{ tests: Array<{ status: string }> }> }> };
  const code = new Map(report.suites.map((suite) => [suite.file.replace(/\.spec\.ts$/, ''), { expected: 'passed', unexpected: 'failed', skipped: 'inconclusive' }[suite.specs[0]?.tests[0]?.status ?? '']]));

  const told = cases.map(([name]) => `${name}: engine ${engine.get(name)?.verdict.result}, code ${code.get(name)}`);
  expect(told).toEqual(cases.map(([name, one]) => `${name}: engine ${one.want}, code ${one.code ?? one.want}`));
  if (engine.has('error-page')) expect(engine.get('error-page')?.verdict).toMatchObject({ reason: 'page-in-doubt', cause: null });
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
