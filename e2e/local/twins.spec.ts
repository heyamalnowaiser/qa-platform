import { readFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { resolve } from 'node:path';
import { expect, test } from '@playwright/test';
import type { Step, TestCase } from '@qa/core';
import { PlaywrightDriver } from '@qa/runner-playwright';
import { tryTwins, type TwinReport } from '@qa/twins';

/** A twin run on a small website of its own, in a real browser: what reaches the server, and how the other language is found. */

const AGENT = readFileSync(resolve(import.meta.dirname, '..', '..', 'apps/local/dist/page-agent.js'), 'utf8');
const WORDS = {
  en: { dir: 'ltr', shop: 'Shop', show: 'Show offers', two: 'Two offers', add: 'Add tea', added: 'Tea added', buy: 'Buy now', open: 'Contact us' },
  ar: { dir: 'rtl', shop: 'المتجر', show: 'اعرض العروض', two: 'عرضان', add: 'أضف الشاي', added: 'تمت إضافة الشاي', buy: 'اشتر الآن', open: 'تواصل معنا' },
} as const;
const pageOf = (locale: 'en' | 'ar', named: string): string => {
  const w = WORDS[locale];
  return `<!doctype html><html lang="${locale}" dir="${w.dir}"><head><title>${w.shop}</title>${named}</head><body><h1>${w.shop}</h1>
<button id="show">${w.show}</button><button id="add">${w.add}</button><form method="post" action="/buy"><button>${w.buy}</button></form><p>${w.open}</p><div id="out"></div>
<script>const say=(t)=>{out.innerHTML='<p>'+t+'</p>'};
show.onclick=()=>say('${w.two}');add.onclick=()=>{fetch('/add',{method:'POST',body:'tea'}).then(()=>say('${w.added}'),()=>say('${w.added}'));};</script></body></html>`;
};

let server: Server;
let origin = '';
let seen: string[] = [];
test.beforeAll(async () => {
  server = createServer((req, res) => {
    seen.push(`${req.method} ${req.url}`);
    const path = (req.url ?? '').split('?')[0];
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    // "/home" says nothing about its language in its address and names the other page; "/plain" names nothing.
    res.end(path === '/ar/' || path === '/home-arabic' ? pageOf('ar', '') : pageOf('en', path === '/home' ? '<link rel="alternate" hreflang="ar" href="/home-arabic">' : path === '/away' ? '<link rel="alternate" hreflang="ar" href="https://elsewhere.example/ar/">' : ''));
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}/`;
});
test.afterAll(() => new Promise<void>((done) => server.close(() => done())));

const press = (id: string, name: string): Step => ({ id, kind: 'click', source: '', target: { name } });
const sees = (id: string, text: string): Step => ({ id, kind: 'expectVisible', source: '', text });
const testOf = (startPath: string, ...steps: Step[]): TestCase => ({ id: 't', title: 't', locale: 'en', appId: 'a', startPath, source: '', steps });

test('nothing is ever sent, also where changes are allowed, and the other language is only taken from the site itself', async ({ browser }, info) => {
  test.skip(info.project.name !== 'desktop', 'the engine has one browser size of its own');
  test.setTimeout(200_000);
  const on = async (one: TestCase, writes: 'ask' | 'allow' = 'ask'): Promise<TwinReport> => {
    const driver = new PlaywrightDriver({ baseUrl: origin, agentSource: AGENT, newContext: () => browser.newContext(), writes, sendNothing: 'hold', screenshots: false, timeoutMs: 800 });
    try {
      return (await tryTwins(one, driver)) as TwinReport;
    } finally {
      await driver.close();
    }
  };
  seen = [];
  const offers = await on(testOf('en/', press('s1', 'Show offers'), sees('s2', 'Two offers')));
  expect(offers).toMatchObject({ first: { result: 'passed' }, twin: { result: 'passed' }, differences: [], open: [] });
  expect(offers.why).toBeUndefined();
  expect(seen).toContain('GET /ar/');

  // An order is not pressed; what only shows that it sends once it is pressed is stopped on its way out.
  for (const writes of ['ask', 'allow'] as const) {
    const buy = await on(testOf('en/', press('s1', 'Buy now'), sees('s2', 'Shop')), writes);
    expect([buy.why, buy.differences]).toEqual(['held', []]);
    const add = await on(testOf('en/', press('s1', 'Add tea'), sees('s2', 'Tea added')), writes);
    expect([add.why, add.differences]).toEqual(['held', []]);
  }
  expect(seen.filter((one) => !one.startsWith('GET'))).toEqual([]);

  const named = await on(testOf('home', sees('s1', 'Shop')));
  expect(named).toMatchObject({ twin: { result: 'passed' }, differences: [] });
  expect(seen).toContain('GET /home-arabic');
  // No name, or a name that leads to another website, is no address for us.
  expect((await on(testOf('plain', sees('s1', 'Shop')))).why).toBe('no-address');
  expect((await on(testOf('away', sees('s1', 'Shop')))).why).toBe('no-address');
});
