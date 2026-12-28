import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { chromium, expect, test } from '@playwright/test';
import type { CheckResult } from '@qa/checks';
import type { Step, TestCase } from '@qa/core';
import { Engine } from '../../apps/local/src/engine';
import { Store, type Project } from '../../apps/local/src/store';
import { giveTabs, readTabs, type Tabs } from '../../apps/local/src/tabs';

/** The engine of the local app itself: a site that is silent does not hold it, and a sign-in kept for one tab is there again. */

const DIST = join(resolve(import.meta.dirname, '..', '..'), 'apps/local/dist');
const ACCOUNT = `<h1 id="who"></h1><button onclick="sessionStorage.clear(); location.reload()">Sign out</button><script>who.textContent = sessionStorage.getItem('token') === 'made-up' ? 'Hello Sara' : 'Please sign in'</script>`;

test.describe('the engine of the local app', () => {
  test.skip(({ isMobile }) => isMobile, 'the engine opens its own browser; once is enough');
  let home = '';
  let server: Server;
  let store: Store;
  let engine: Engine;
  let project: Project;
  test.beforeEach(async () => {
    home = mkdtempSync(join(tmpdir(), 'qa-engine-'));
    server = createServer((req, res) => {
      if (req.url === '/silent') return;
      if (req.url === '/robots.txt') return void res.writeHead(404).end();
      res.writeHead(200, { 'Content-Type': 'text/html' }).end(`<!doctype html><title>Site</title><body>${ACCOUNT}</body>`);
    });
    await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
    store = new Store(home);
    project = { id: 'site', name: 'Site', origin: `http://127.0.0.1:${(server.address() as AddressInfo).port}/`, startPath: '', writes: 'allow', createdAt: 1 };
    store.saveProject(project);
    engine = new Engine(store, readFileSync(join(DIST, 'page-agent.js'), 'utf8'), readFileSync(join(DIST, 'axe.js'), 'utf8'));
  });
  test.afterEach(async () => {
    // Where the tests are skipped there is nothing to close.
    await (engine as Engine | undefined)?.close();
    (server as Server | undefined)?.closeAllConnections();
    (server as Server | undefined)?.close();
    if (home) rmSync(home, { recursive: true, force: true });
  });
  const testOf = (steps: object[]): TestCase => ({ id: 't1', title: 't', locale: 'en', appId: 'site', startPath: '', source: '', steps: steps.map((step, i) => ({ id: `s${i + 1}`, source: '', ...step }) as Step) });

  test('stopping an exploring, a run and a page check of a silent site takes a few seconds', async () => {
    const silent = { ...project, startPath: 'silent' };
    const jobs: Array<[string, () => Promise<unknown>]> = [
      ['explore', () => engine.explore(silent, 5, () => undefined)],
      ['run', () => engine.run(silent, { ...testOf([{ kind: 'expectVisible', text: 'x' }]), startPath: 'silent' }, [], true, () => undefined)],
      ['check', () => engine.check(silent, { kinds: ['ui', 'links', 'speed'], path: 'silent', size: 'desktop', locale: 'en' }, () => undefined)],
    ];
    for (const [name, start] of jobs) {
      const running = start().catch(() => undefined);
      await new Promise((done) => setTimeout(done, 1500));
      expect(engine.busy, name).not.toBeNull();
      const from = Date.now();
      await engine.stop();
      await running;
      expect(Date.now() - from, name).toBeLessThan(5000);
      expect(engine.busy, name).toBeNull();
    }
  });

  test('page checks of a silent site wait for it once, not once for every kind', async () => {
    test.setTimeout(90_000);
    const from = Date.now();
    const results: CheckResult[] = await engine.check(project, { kinds: ['ui', 'accessibility', 'links', 'speed'], path: 'silent', size: 'desktop', locale: 'en' }, () => undefined);
    expect(results.map((one) => [one.result, one.why.code])).toEqual(Array(4).fill(['blocked', 'why-could-not']));
    expect(results[3]?.why.params.message).toMatch(/did not answer within 30 seconds/);
    expect(Date.now() - from).toBeLessThan(45_000);
  });

  test('a sign-in the site keeps for one tab is put back, and signing out still signs out', async () => {
    const done = async (steps: object[]): Promise<string> => {
      let result = '';
      await engine.run(project, testOf(steps), [], true, (event) => {
        if (event.type === 'done') result = (event.run as { verdict: { result: string } }).verdict.result;
      });
      return result;
    };
    const hello = { kind: 'expectVisible', text: 'Hello Sara' };
    expect(await done([hello])).toBe('failed');
    const origin = project.origin.slice(0, -1);
    store.saveSession('site', { cookies: [], origins: [], tabs: { [origin]: { token: 'made-up' }, 'https://other.test': { token: 'x' } } });
    expect(await done([hello])).toBe('passed');
    expect(await done([hello, { kind: 'click', target: { name: 'Sign out' } }, { kind: 'expectVisible', text: 'Please sign in' }])).toBe('passed');
    // A sign-in saved by an earlier version has no such part and still opens.
    store.saveSession('site', { cookies: [], origins: [] });
    expect(await done([{ kind: 'expectVisible', text: 'Please sign in' }])).toBe('passed');
  });

  test('only what the tabs of the named site hold is read', async () => {
    const browser = await chromium.launch();
    try {
      const context = await browser.newContext();
      const page = await context.newPage();
      await page.goto(project.origin);
      await page.evaluate(() => sessionStorage.setItem('token', 'made-up'));
      const mine: Tabs = {};
      await readTabs(context, '127.0.0.1', mine);
      expect(mine).toEqual({ [project.origin.slice(0, -1)]: { token: 'made-up' } });
      const others: Tabs = {};
      await readTabs(context, 'other.test', others);
      expect(others).toEqual({});
      await page.evaluate(() => sessionStorage.clear());
      await readTabs(context, '127.0.0.1', mine);
      expect(mine).toEqual({});
      const next = await context.newPage();
      const leave = await giveTabs(next, { 'https://other.test': { token: 'x' } });
      await next.goto(project.origin);
      await leave();
      expect(await next.evaluate(() => sessionStorage.length)).toBe(0);
    } finally {
      await browser.close();
    }
  });
});
