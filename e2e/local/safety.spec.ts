import { readFileSync } from 'node:fs';
import { request as httpRequest } from 'node:http';
import { join, resolve } from 'node:path';
import { chromium, expect, test, type Browser } from '@playwright/test';
import { runTest, type RunResult, type Step } from '@qa/core';
import { PlaywrightDriver } from '@qa/runner-playwright';
import { serveRoughSite, type RoughSite } from '../fixtures/rough-site';

/** The promises of `safety.ts`, kept against a website that does its worst: nothing leaves without approval, and nothing is read elsewhere. */

const AGENT = readFileSync(join(resolve(import.meta.dirname, '..', '..'), 'apps/local/dist/page-agent.js'), 'utf8');
type Loose = Step extends infer S ? (S extends Step ? Omit<S, 'id' | 'source'> : never) : never;

test.describe('a website that was not cleared for changes', () => {
  test.skip(({ isMobile }) => isMobile, 'the driver opens its own browser; once is enough');
  let browser: Browser;
  let site: RoughSite;
  test.beforeAll(async () => {
    browser = await chromium.launch();
  });
  test.afterAll(() => browser.close());
  test.beforeEach(async () => {
    site = await serveRoughSite();
  });
  // Where the tests are skipped there is no site.
  test.afterEach(() => (site as RoughSite | undefined)?.close());

  async function run(startPath: string, steps: Loose[], more: { approved?: string[]; writes?: 'allow' } = {}): Promise<{ run: RunResult; says: string; note: Record<string, string> }> {
    const driver = new PlaywrightDriver({ baseUrl: site.origin, agentSource: AGENT, newContext: () => browser.newContext({ serviceWorkers: 'block' }), timeoutMs: 1500, screenshots: false, approved: new Set(more.approved ?? []), ...(more.writes ? { writes: more.writes } : {}) });
    try {
      const result = await runTest({ id: 't', title: 't', locale: 'en', appId: 'rough', startPath, source: '', steps: steps.map((step, i) => ({ id: `s${i + 1}`, source: '', ...step }) as Step) }, driver);
      const last = result.attempts.at(-1)?.steps.at(-1);
      return { run: result, says: `${result.verdict.result} ${result.verdict.reason}`, note: last?.note.params ?? {} };
    } finally {
      await driver.close();
    }
  }
  const click = (name: string): Loose => ({ kind: 'click', target: { name } });
  const sees = (text: string): Loose => ({ kind: 'expectVisible', text });

  test('a link that sends something is stopped like a button, and one named like an action is not pressed', async () => {
    expect((await run('', [click('Show panel'), sees('Panel open')])).says).toBe('blocked needs-approval');
    expect((await run('', [click('Item details')])).says).toBe('blocked needs-approval');
    const named = await run('', [click('Delete account'), sees('Account gone')]);
    expect([named.says, named.note.why]).toEqual(['blocked needs-approval', 'changes-data']);
    expect(site.got).toEqual([]);
  });

  test('a plain link still opens its page, and that page may load what it needs', async () => {
    expect((await run('', [click('Next page'), sees('Plain page')])).says).toBe('passed all-checks-held');
    expect(site.got).toEqual(['POST /sent/reading']);
  });

  test('what is sent long after the press or the typing is stopped too, and names the step to approve', async () => {
    const late = await run('', [click('Open panel'), sees('Panel open'), { kind: 'expectHidden', text: 'Never' }, { kind: 'expectHidden', text: 'Nowhere' }]);
    expect([late.says, late.note.step, late.note.name]).toEqual(['blocked needs-approval', 's1', 'Open panel']);
    const typed = await run('', [{ kind: 'fill', target: { name: 'Notes' }, value: 'tea' }, { kind: 'expectHidden', text: 'Never' }]);
    expect([typed.says, typed.note.step]).toEqual(['blocked needs-approval', 's1']);
    expect(site.got).toEqual([]);
    // Approved, the same test goes through; a quiet press needs no approval at all.
    expect((await run('', [{ kind: 'fill', target: { name: 'Notes' }, value: 'tea' }, { kind: 'expectHidden', text: 'Never' }], { approved: ['s1'] })).says).toBe('passed all-checks-held');
    expect(site.got).toEqual(['POST /sent/autosave']);
    expect((await run('', [click('Quiet panel'), sees('Panel open'), { kind: 'expectHidden', text: 'Never' }])).says).toBe('passed all-checks-held');
  });

  test('a shared worker is not there, and a check that fails after a live message was stopped is no bug of the site', async () => {
    expect((await run('', [click('Work together'), sees('No shared worker')])).says).toBe('passed all-checks-held');
    const live = await run('', [click('Go live'), sees('Live answer')]);
    expect([live.says, live.note.step]).toEqual(['blocked needs-approval', 's1']);
    expect(site.got).toEqual([]);
    expect((await run('', [click('Go live'), sees('Live answer')], { approved: ['s1'] })).says).toBe('passed all-checks-held');
  });

  test('a page that moves the browser to another website is left: nothing is read there and no password is typed', async () => {
    const read = await run('drift', [{ kind: 'expectVisible', text: 'Inside only' }]);
    expect(read.says).toBe('blocked left-site');
    expect(JSON.stringify(read.run)).not.toContain('zebras');
    // The page moves 0.7 seconds after it opens. Six looks take longer than that on any machine; one look did not on a fast one.
    const looks = Array.from({ length: 6 }, (): Loose => ({ kind: 'expectHidden', text: 'Never' }));
    const typed = await run('drift', [...looks, { kind: 'fill', target: { name: 'Password' }, value: 'Zx9-secret' }]);
    expect(typed.says).toBe('blocked left-site');
    expect(site.other.join()).not.toContain('Zx9');
  });

  test('an address that is an action is not opened, unless the site may be changed', async () => {
    const open: Loose = { kind: 'open', pageId: 'x', path: 'logout' };
    expect((await run('', [open])).says).toBe('blocked needs-approval');
    expect(site.got).toEqual([]);
    expect((await run('', [open, sees('Signed out')], { writes: 'allow' })).says).toBe('passed all-checks-held');
  });
});

test('an address that is none does not stop the local app', async ({ baseURL }) => {
  const { hostname, port } = new URL(baseURL ?? '');
  const ask = (path: string): Promise<number> => new Promise((done, fail) => httpRequest({ host: hostname, port, path, agent: false }, (res) => (res.resume(), done(res.statusCode ?? 0))).on('error', fail).end());
  expect([await ask('//'), await ask('//:80/'), await ask('http://['), await ask('/api/ping')]).toEqual([400, 400, 400, 200]);
});

test('the app itself is never shown in a frame, and the demo apps only in its own', async ({ request }) => {
  const frames = async (path: string): Promise<string | undefined> => (await request.get(path)).headers()['x-frame-options'];
  expect([await frames('/'), await frames('/index.html'), await frames('/demo/shop/')]).toEqual(['DENY', 'DENY', 'SAMEORIGIN']);
});
