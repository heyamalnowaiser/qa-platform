import { readFileSync } from 'node:fs';
import { createServer, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { join, resolve } from 'node:path';
import { chromium, expect, test, type Browser } from '@playwright/test';
import { runTest, type RunResult, type Step } from '@qa/core';
import { linksOf, PlaywrightDriver } from '@qa/runner-playwright';

/** What is not the fault of the website, or cannot be told, is never called its bug: no answer, a window of the browser, a request we stopped ourselves. */

const AGENT = readFileSync(join(resolve(import.meta.dirname, '..', '..'), 'apps/local/dist/page-agent.js'), 'utf8');
type Loose = Step extends infer S ? (S extends Step ? Omit<S, 'id' | 'source'> : never) : never;
const click = (name: string): Loose => ({ kind: 'click', target: { name } });
const sees = (text: string): Loose => ({ kind: 'expectVisible', text });
const missing = (text: string): Loose => ({ kind: 'expectHidden', text });

test.describe('a verdict that is not the fault of the website', () => {
  test.skip(({ isMobile }) => isMobile, 'the driver opens its own browser; once is enough');
  let browser: Browser;
  let server: Server;
  let port = 0;
  let got: string[] = [];
  const pages = (): Record<string, string> => ({
    '/': `<a href="/silent">To nowhere</a><a href="/late">Slow page</a><a href="/file">Nothing new</a>
<button onclick="setTimeout(() => { for (;;); }, 30)">Freeze</button>
<button onclick="if (confirm('Remove the item?')) out.textContent = 'Item removed'">Take away</button>
<button onclick="out.textContent = prompt('Your name?') ?? 'Nobody'">Name</button>
<button onclick="alert('Saved for you')">Keep</button>
<button onclick="out.textContent = 'Working'; fetch('http://localhost:${port}/api', { method: 'POST', body: 'x' }).then(() => { out.textContent = 'Order placed'; }, () => { out.textContent = 'Network trouble'; })">Continue</button>
<button onclick="out.textContent = 'Working'">Quiet</button><p id="out"></p>`,
    '/late': '<h1>Late but there</h1>',
    '/menu': '<a href="/menu">Menu</a><a href="/menu#">Top</a><a href="/late">Late</a>',
    '/bare': '<h1>No links here</h1>',
    '/dead': ['a', 'b', 'c', 'd', 'e'].map((one) => `<a href="/silent?${one}">${one}</a>`).join(''),
    '/frozen': '<h1>Frozen</h1><script>for (;;);</script>',
  });

  test.beforeAll(async () => {
    browser = await chromium.launch();
    server = createServer((req, res: ServerResponse) => {
      const path = new URL(req.url ?? '/', 'http://x').pathname;
      if (req.method !== 'GET') got.push(`${req.method ?? ''} ${path}`);
      if (path === '/silent') return;
      if (path === '/file') return void res.writeHead(204).end();
      if (path === '/api') return void res.writeHead(200, { 'Access-Control-Allow-Origin': '*' }).end('{}');
      const answer = (): void => void res.writeHead(200, { 'Content-Type': 'text/html' }).end(`<!doctype html><title>Site</title><body>${pages()[path] ?? ''}</body>`);
      if (path === '/late') setTimeout(answer, 2500);
      else answer();
    });
    await new Promise<void>((done) => server.listen(0, done));
    port = (server.address() as AddressInfo).port;
  });
  test.afterAll(async () => {
    await browser.close();
    server.closeAllConnections();
    server.close();
  });
  test.beforeEach(() => {
    got = [];
  });

  const open = (more: { approved?: string[]; writes?: 'allow' } = {}): PlaywrightDriver => new PlaywrightDriver({ baseUrl: `http://127.0.0.1:${port}/`, agentSource: AGENT, newContext: () => browser.newContext({ serviceWorkers: 'block' }), timeoutMs: 1200, loadMs: 4000, screenshots: false, writes: more.writes ?? 'ask', approved: new Set(more.approved ?? []) });
  async function run(startPath: string, steps: Loose[], more: Parameters<typeof open>[0] = {}): Promise<{ run: RunResult; says: string; note: { code: string; params: Record<string, string> }; tookMs: number }> {
    const driver = open(more);
    const from = Date.now();
    try {
      const result = await runTest({ id: 't', title: 't', locale: 'en', appId: 'a', startPath, source: '', steps: steps.map((step, i) => ({ id: `s${i + 1}`, source: '', ...step }) as Step) }, driver);
      const last = result.attempts.at(-1)?.steps.at(-1);
      return { run: result, says: `${result.verdict.result} ${result.verdict.reason}`, note: last?.note ?? { code: '', params: {} }, tookMs: Date.now() - from };
    } finally {
      await driver.close();
    }
  }

  for (const [name, path, steps] of [
    ['never answers', 'silent', [sees('Welcome')]],
    ['has a script that never ends', 'frozen', [sees('Welcome')]],
    ['is left for a page that never answers', '', [click('To nowhere'), sees('Welcome')]],
    ['stops after a press', '', [click('Freeze'), sees('Welcome')]],
  ] as Array<[string, string, Loose[]]>)
    test(`a page that ${name} ends the run in its time, and is no bug`, async () => {
      const seen = await run(path, steps);
      expect(seen.says).toBe('blocked driver-error');
      expect(seen.run.verdict.cause).toBe('environment-problem');
      expect(seen.note.params.message).toMatch(/did not answer within \d+ seconds/);
      // Two attempts, each with one waiting time and the little around it.
      expect(seen.tookMs).toBeLessThan(30_000);
    });

  test('a page that is only slow is waited for, longer than a press may take', async () => {
    expect((await run('', [click('Slow page'), sees('Late but there')])).says).toBe('passed all-checks-held');
    // An answer that brings no page does not hold the test up.
    const none = await run('', [click('Nothing new'), sees('Slow page')]);
    expect(none.run.verdict.result).not.toBe('failed');
    expect(none.tookMs).toBeLessThan(12_000);
  });

  test('stopping ends a run that waits for the website at once', async () => {
    const driver = open();
    const from = Date.now();
    let stopped = false;
    const running = runTest({ id: 't', title: 't', locale: 'en', appId: 'a', startPath: 'silent', source: '', steps: [{ id: 's1', source: '', kind: 'expectVisible', text: 'x' }] }, driver, { stopped: () => stopped }).catch(() => null);
    await new Promise((done) => setTimeout(done, 700));
    stopped = true;
    await driver.stop();
    await running;
    expect(Date.now() - from).toBeLessThan(3000);
    await expect(driver.reset('')).rejects.toThrow('Stopped');
  });

  test('a question of the browser is answered no, it is said, and what fails after it is no bug', async () => {
    const steps = [click('Take away'), sees('Item removed')];
    const seen = await run('', steps, { writes: 'allow' });
    expect([seen.says, seen.run.verdict.cause, seen.note.code, seen.note.params.text]).toEqual(['blocked dialog-dismissed', null, 'dialog-dismissed', 'Remove the item?']);
    expect(seen.run.attempts[0]?.steps[0]?.note.params).toMatchObject({ window: 'confirm', windowText: 'Remove the item?' });
    // Nothing was removed, so "it is gone" proves nothing either.
    expect((await run('', [click('Take away'), missing('Item removed')], { writes: 'allow' })).says).toBe('blocked dialog-dismissed');
    // What the page does with the "no" can be tested.
    expect((await run('', [click('Name'), sees('Nobody')], { writes: 'allow' })).says).toBe('passed all-checks-held');
  });

  test('a message of the browser is said, and one that was only there is not called missing', async () => {
    const seen = await run('', [click('Keep'), sees('Slow page')], { writes: 'allow' });
    expect(seen.says).toBe('passed all-checks-held');
    expect(seen.run.attempts[0]?.steps[0]?.note.params).toMatchObject({ window: 'alert', windowText: 'Saved for you' });
    expect((await run('', [click('Keep'), sees('Saved for you')], { writes: 'allow' })).says).toBe('blocked dialog-dismissed');
    expect((await run('', [click('Keep'), sees('Something else')], { writes: 'allow' })).says).toBe('failed check-failed');
  });

  test('data for another address is stopped as before, and the verdict says that we did it', async () => {
    const steps = [click('Continue'), sees('Order placed')];
    const seen = await run('', steps);
    expect([seen.says, seen.run.verdict.cause]).toEqual(['blocked needs-approval', null]);
    expect(seen.note.params).toMatchObject({ why: 'sent-elsewhere', host: `localhost:${port}`, step: 's1', name: 'Continue' });
    expect(got).toEqual([]);
    expect((await run('', steps, { approved: ['s1'] })).says).toBe('passed all-checks-held');
    expect(got).toEqual(['POST /api']);
    // Where nothing was stopped, a missing text is still a bug.
    expect((await run('', [click('Quiet'), sees('Order placed')])).says).toBe('failed check-failed');
  });

  test('the links check counts a link to the page itself, and gives up on a site that stopped answering', async () => {
    test.setTimeout(90_000);
    const look = async (path: string): Promise<Awaited<ReturnType<typeof linksOf>>> => {
      const driver = open();
      try {
        await driver.reset(path);
        return await linksOf(driver.page, { host: `127.0.0.1:${port}` });
      } finally {
        await driver.close();
      }
    };
    expect((await look('menu')).checked.map((one) => [one.name, one.state])).toEqual([['Menu', 'ok'], ['Top', 'ok'], ['Late', 'ok']]);
    expect(await look('bare')).toEqual({ checked: [], foreign: 0, skipped: 0, overLimit: 0 });
    const dead = await look('dead');
    expect([dead.checked.length, dead.unanswered]).toEqual([3, 2]);
  });
});
