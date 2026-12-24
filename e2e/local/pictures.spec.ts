import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { join, resolve } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { runTest, type RunResult, type Step, type TestCase } from '@qa/core';
import { PlaywrightDriver } from '@qa/runner-playwright';

/**
 * The local engine's pictures, looked at pixel by pixel. Every page here prints a made-up password
 * back in pure red; everything that must stay readable is pure blue. A picture is right when no red
 * is left in it and the blue is still there. When the driver cannot be sure, there is no picture at all.
 */
const ROOT = resolve(import.meta.dirname, '..', '..');
const AGENT = readFileSync(resolve(ROOT, 'apps/local/dist/page-agent.js'), 'utf8');
const SHOTS = resolve(ROOT, 'e2e/.results/secret-pictures');
const VALUES = { en: 'Zx9-made-up!', ar: 'سر-تجريبي٧٨' } as const;

const STYLE = '<style>body{font:20px sans-serif;margin:20px}.s,.s *,input,textarea{color:#f00}.k{color:#00f}</style>';
/** What the page does with the typed value `v`, by kind of place. `red` elements hold it, blue text must survive. */
const PLACES: Record<string, string> = {
  sentence: `out.innerHTML='<p class="k">Kept text <b class="s"></b> kept after</p>'; out.querySelector('b').textContent=v;`,
  field: `out.innerHTML='<p class="k">Kept text</p><input id="e"><textarea></textarea>'; out.querySelector('input').value=v; out.querySelector('textarea').value='x '+v;`,
  split: `out.innerHTML='<p class="k">Kept text</p><p class="s"></p>'; for (const c of [v.slice(0,3), v.slice(3,5), v.slice(5)]) { const s=document.createElement('span'); s.textContent=c; out.querySelector('.s').append(s,'\\n '); }`,
  encoded: `out.innerHTML='<p class="k">Kept text</p><p class="s"></p>'; out.querySelector('.s').textContent=encodeURIComponent(v);`,
  shadow: `out.innerHTML='<p class="k">Kept text</p><x-open></x-open>'; const r=out.querySelector('x-open').attachShadow({mode:'open'}); r.innerHTML='<p style="color:#f00"></p>'; r.querySelector('p').textContent=v;`,
  frame: `out.innerHTML='<p class="k">Kept text</p><iframe style="border:5px solid #000;padding:7px;width:400px;height:90px"></iframe>'; const d=out.querySelector('iframe').contentDocument; d.body.innerHTML='<p style="color:#00f">kept too</p><p style="color:#f00"></p>'; d.querySelectorAll('p')[1].textContent=v;`,
  toggled: `out.innerHTML='<p class="k">Kept text</p>'; document.querySelector('#pw').type='text';`,
  drawn: `out.innerHTML='<p class="k">Kept text</p><canvas width="400" height="60"></canvas>'; const c=out.querySelector('canvas').getContext('2d'); c.fillStyle='#f00'; c.font='30px sans-serif'; c.fillText(v,5,40);`,
  closed: `out.innerHTML='<p class="k">Kept text</p><div></div>'; out.querySelector('div').attachShadow({mode:'closed'}).innerHTML='<p style="color:#f00">'+v+'</p>';`,
  style: `out.innerHTML='<p class="k">Kept text</p><p class="s g"></p><style>.g::after{content:attr(data-v)}</style>'; out.querySelector('.g').dataset.v=v;`,
  moving: `out.innerHTML='<p class="k">Kept text</p><p class="s" style="position:absolute"></p>'; const m=out.querySelector('.s'); m.textContent=v; let x=0; (function f(){ m.style.left=(x=(x+3)%300)+'px'; requestAnimationFrame(f); })();`,
};
/** Places the driver cannot be sure about: the picture is left out and that is said. */
const LEFT_OUT = new Set(['closed', 'style', 'moving']);

let server: Server;
let origin = '';
test.beforeAll(async () => {
  mkdirSync(SHOTS, { recursive: true });
  server = createServer((req, res) => {
    const place = new URL(req.url ?? '/', 'http://x').pathname.slice(1);
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(`<!doctype html><html><head><title>Sign in</title>${STYLE}</head><body><label class="k">Password <input id="pw" type="password"></label><button type="button">Show</button><div id="out"></div><script>document.querySelector('button').onclick=()=>{const v=document.querySelector('#pw').value;const out=document.querySelector('#out');document.title='Hi '+v;console.error('typed '+v);location.hash='p='+encodeURIComponent(v);${PLACES[place] ?? ''}}</script></body></html>`);
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}/`;
});
test.afterAll(() => new Promise<void>((done) => server.close(() => done())));

function testOf(place: string, value: string, secret?: 'ask'): TestCase {
  const steps: Step[] = [
    { id: 's1', kind: 'fill', source: '', target: { name: 'Password' }, value, ...(secret ? { secret } : {}) },
    { id: 's2', kind: 'click', source: '', target: { name: 'Show' } },
    { id: 's3', kind: 'expectVisible', source: '', text: 'Kept text' },
  ];
  return { id: 't', title: 't', locale: 'en', appId: 'a', startPath: place, source: '', steps };
}

/** Counts strong red and strong blue pixels of a picture, in the browser. */
async function colours(page: Page, picture: string): Promise<{ red: number; blue: number }> {
  return page.evaluate(async (src) => {
    const image = new Image();
    image.src = src;
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = image.naturalWidth;
    canvas.height = image.naturalHeight;
    const pen = canvas.getContext('2d') as CanvasRenderingContext2D;
    pen.drawImage(image, 0, 0);
    const { data } = pen.getImageData(0, 0, canvas.width, canvas.height);
    const out = { red: 0, blue: 0 };
    for (let i = 0; i < data.length; i += 4) {
      const [r = 0, g = 0, b = 0] = [data[i], data[i + 1], data[i + 2]];
      if (r > 150 && g < 140 && b < 140) out.red++;
      if (b > 150 && r < 140 && g < 140) out.blue++;
    }
    return out;
  }, picture);
}

for (const [language, value] of Object.entries(VALUES)) {
  test(`no picture shows a secret the page prints back (${language} value)`, async ({ page, browser }, info) => {
    test.skip(info.project.name !== 'desktop', 'the engine has one browser size of its own');
    test.setTimeout(180_000);
    await Promise.all(
      Object.keys(PLACES).map(async (place) => {
        const driver = new PlaywrightDriver({ baseUrl: origin, agentSource: AGENT, newContext: () => browser.newContext({ viewport: { width: 900, height: 500 } }), writes: 'allow' });
        let run: RunResult;
        try {
          run = await runTest(testOf(place, value), driver);
        } finally {
          await driver.close();
        }
        expect(run.verdict.result, place).toBe('passed');
        const evidence = run.attempts[0]?.steps.at(-1)?.evidence;
        const text = JSON.stringify(run, (key, item: unknown) => (key === 'screenshot' ? '' : item));
        expect(text, place).not.toContain(value);
        expect(text, place).not.toContain(encodeURIComponent(value));
        if (LEFT_OUT.has(place)) {
          expect(evidence?.screenshot, place).toBeUndefined();
          expect(evidence?.pictureLeftOut, place).toBe('secret');
          return;
        }
        expect(evidence?.screenshot, place).toBeDefined();
        writeFileSync(join(SHOTS, `${language}-${place}.jpg`), Buffer.from((evidence?.screenshot ?? '').split(',')[1] ?? '', 'base64'));
        const seen = await colours(page, evidence?.screenshot ?? '');
        expect(seen.red, `${place}: red pixels left`).toBe(0);
        expect(seen.blue, `${place}: the rest is still readable`).toBeGreaterThan(100);
      }),
    );
  });
}

test('taking the pictures changes nothing in the page under test', async ({ browser }, info) => {
  test.skip(info.project.name !== 'desktop', 'the engine has one browser size of its own');
  const driver = new PlaywrightDriver({ baseUrl: origin, agentSource: AGENT, newContext: () => browser.newContext(), writes: 'allow' });
  try {
    driver.protect([VALUES.en]);
    await driver.reset('sentence');
    for (const step of testOf('sentence', VALUES.en).steps) await driver.perform(step);
    await driver.page.evaluate(() => {
      const state = window as unknown as { changes: number };
      state.changes = 0;
      new MutationObserver((list) => (state.changes += list.length)).observe(document, { childList: true, subtree: true, attributes: true, characterData: true });
    });
    const before = await driver.page.content();
    expect((await driver.capture()).screenshot).toBeDefined();
    expect(await driver.page.content()).toBe(before);
    expect(await driver.page.evaluate(() => (window as unknown as { changes: number }).changes)).toBe(0);
  } finally {
    await driver.close();
  }
});
