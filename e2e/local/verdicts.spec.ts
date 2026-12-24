import { readFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { resolve } from 'node:path';
import { expect, test } from '@playwright/test';
import { runTest, type RunResult, type Step } from '@qa/core';
import { PlaywrightDriver } from '@qa/runner-playwright';
import { HealingDriver } from '@qa/runner-web';

/** The local engine, in a real browser, follows the Lab's rules for "failed", "blocked" and replaced controls. */
const AGENT = readFileSync(resolve(import.meta.dirname, '..', '..', 'apps/local/dist/page-agent.js'), 'utf8');
const PAGES: Record<string, string> = {
  dropped: '<button onclick="out.innerHTML=\'<p>1 item added</p>\'">Add</button><div id="out"></div>',
  renamed: '<button onclick="out.innerHTML=\'<p><span>Grand total</span><b>90 SAR</b></p>\'">Add</button><div id="out"></div>',
  disabled: '<button disabled>Add</button><button onclick="out.innerHTML=\'pressed\'">Add all</button><div id="out"></div>',
  gone: '<h1>Notes</h1><button onclick="out.innerHTML=\'account deleted\'">Delete account</button><div id="out"></div>',
};

let server: Server;
let origin = '';
test.beforeAll(async () => {
  server = createServer((req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(`<!doctype html><title>Shop</title><body>${PAGES[(req.url ?? '').slice(1)] ?? ''}</body>`);
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}/`;
});
test.afterAll(() => new Promise<void>((done) => server.close(() => done())));

test('a dropped value is failed; an unclear one, a disabled control and a control that is gone stay blocked and press nothing else', async ({ browser }, info) => {
  test.skip(info.project.name !== 'desktop', 'the engine has one browser size of its own');
  const add: Step = { id: 's1', kind: 'click', source: '', target: { name: 'Add' } };
  const total: Step = { id: 's2', kind: 'expectValue', source: '', label: 'Total', expected: { number: 105, unit: 'SAR' } };
  const run = async (page: string, steps: Step[]): Promise<{ run: RunResult; driver: HealingDriver }> => {
    const inner = new PlaywrightDriver({ baseUrl: origin, agentSource: AGENT, newContext: () => browser.newContext(), writes: 'allow', timeoutMs: 600 });
    const driver = new HealingDriver(inner);
    try {
      return { run: await runTest({ id: 't', title: 't', locale: 'en', appId: 'a', startPath: page, source: '', steps }, driver), driver };
    } finally {
      await inner.close();
    }
  };
  const [dropped, renamed, disabled, gone] = await Promise.all([run('dropped', [add, total]), run('renamed', [add, total]), run('disabled', [add, total]), run('gone', [{ ...add, target: { name: 'Delete note' } }, total])]);
  const note = (one: { run: RunResult }) => one.run.attempts.at(-1)?.steps.at(-1)?.note;
  expect(dropped.run.verdict).toMatchObject({ result: 'failed', reason: 'check-failed', cause: 'product-bug' });
  expect(note(dropped)).toEqual({ code: 'value-missing', params: { label: 'Total', expected: '105 SAR' } });
  expect(renamed.run.verdict).toMatchObject({ result: 'blocked', reason: 'element-not-found' });
  expect(note(renamed)).toEqual({ code: 'label-unclear', params: { label: 'Total', seen: 'Grand total' } });
  expect(disabled.run.verdict.result).toBe('blocked');
  expect(note(disabled)?.code).toBe('clickable-disabled');
  expect(gone.run.verdict.result).toBe('blocked');
  expect(gone.driver.stops[0]?.candidates).toEqual(['Delete account']);
  for (const one of [disabled, gone]) {
    expect(one.driver.heals).toEqual([]);
    expect(one.run.attempts.at(-1)?.steps.at(-1)?.evidence.visibleText).not.toMatch(/pressed|deleted/);
  }
});
