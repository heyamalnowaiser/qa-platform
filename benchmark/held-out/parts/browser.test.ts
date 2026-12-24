import { spawn } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { chromium, type Browser } from '@playwright/test';
import { generatePlaywright } from '@qa/codegen';
import { runTest, type Locale, type TestCase } from '@qa/core';
import { PlaywrightDriver } from '@qa/runner-playwright';
import { serveFolder } from '../../../e2e/engine/static';
import { scored } from '../harness/guard';
import { hostile } from '../harness/hostile';
import { applyMutations, type Mutation } from '../harness/mutate';
import { SECRET_CASES } from '../harness/secrets';
import { HELD_OUT, LOCALES, OUT, injections, pool, save, tests, toTestCase, type HeldTest } from '../harness/set';

const ROOT = resolve(HELD_OUT, '..', '..');
const SMOKE_ROUNDS = process.env.HELD_SET === 'dry' ? 2 : 50;

/** The built site on this computer, and a real Chromium. Everything uses the product's normal waiting times. */
async function withSite(work: (site: { base: string; browser: Browser; driver: (locale: Locale, mutations?: Mutation[], screenshots?: boolean) => PlaywrightDriver }) => Promise<void>): Promise<void> {
  const built = resolve(ROOT, 'apps/web/dist');
  const agent = resolve(ROOT, 'apps/local/dist/page-agent.js');
  if (!existsSync(built) || !existsSync(agent)) throw new Error('Build first: npm run build && npm run build:local');
  const copy = mkdtempSync(join(tmpdir(), 'qa-held-out-'));
  cpSync(built, copy, { recursive: true });
  const site = await serveFolder(copy, '/qa-platform/');
  const browser = await chromium.launch({ headless: true });
  const base = `${site.origin}/qa-platform/`;
  const agentSource = readFileSync(agent, 'utf8');
  try {
    await work({
      base,
      browser,
      driver: (locale, mutations = [], screenshots = false) =>
        new PlaywrightDriver({
          baseUrl: base,
          agentSource,
          writes: 'allow',
          screenshots,
          newContext: async () => {
            const context = await browser.newContext();
            if (mutations.length > 0) await context.addInitScript({ content: `window.addEventListener('DOMContentLoaded', () => (${applyMutations.toString()})(window, ${JSON.stringify(mutations)}, '${locale}'));` });
            return context;
          },
        }),
    });
  } finally {
    await browser.close();
    await site.close();
    rmSync(copy, { recursive: true, force: true });
  }
}

interface Execution { id: string; project: string; status: string; error?: string }

/** Runs generated files with plain Playwright, exactly as they were produced: no retries. */
async function playwright(dir: string, base: string, extra: string[] = []): Promise<Execution[]> {
  const report = resolve(OUT, `${dir}-report.json`);
  rmSync(report, { force: true });
  await new Promise<void>((done) => {
    const child = spawn('npx', ['playwright', 'test', '-c', 'benchmark/held-out/playwright.config.ts', ...extra], { cwd: ROOT, shell: true, stdio: 'ignore', env: { ...process.env, QA_HELD_DIR: resolve(OUT, dir), QA_HELD_REPORT: report, QA_BASE_URL: base } });
    child.on('exit', () => done());
  });
  if (!existsSync(report)) throw new Error(`Playwright wrote no report for ${dir}`);
  const out: Execution[] = [];
  interface Suite { file?: string; suites?: Suite[]; specs?: Array<{ file?: string; tests?: Array<{ projectName: string; status: string; results?: Array<{ error?: { message?: string } }> }> }> }
  const walk = (suite: Suite): void => {
    for (const spec of suite.specs ?? []) for (const t of spec.tests ?? []) {
      const error = t.results?.[0]?.error?.message;
      out.push({ id: (spec.file ?? suite.file ?? '').replace(/\\/g, '/').split('/').pop()?.replace(/\.spec\.ts$/, '') ?? '', project: t.projectName, status: t.status === 'expected' ? 'passed' : t.status === 'unexpected' ? 'failed' : t.status, ...(error ? { error: error.slice(0, 400) } : {}) });
    }
    for (const child of suite.suites ?? []) walk(child);
  };
  for (const suite of (JSON.parse(readFileSync(report, 'utf8')) as { suites?: Suite[] }).suites ?? []) walk(suite);
  return out;
}

scored('browser', 'generated code and the smoke suite', () => withSite(async ({ base, driver }) => {
  for (const dir of ['generated', 'smoke']) {
    rmSync(resolve(OUT, dir), { recursive: true, force: true });
    mkdirSync(resolve(OUT, dir), { recursive: true });
  }
  const jobs = tests().flatMap((test) => LOCALES.map((locale) => ({ test, locale })));
  const made = await pool(jobs, 6, async ({ test, locale }) => {
    const exact = toTestCase(test, locale);
    const engine = driver(locale);
    try {
      const run = await runTest(exact, engine, { stepDelayMs: 0 });
      const id = `${test.id}-${locale}`;
      const result = run.verdict.result;
      // Code is written from a passing run only, as the product does.
      if (result === 'passed') {
        const { code } = generatePlaywright(exact, run);
        writeFileSync(resolve(OUT, 'generated', `${id}.spec.ts`), code, 'utf8');
        if (test.smoke) writeFileSync(resolve(OUT, 'smoke', `${id}.spec.ts`), code, 'utf8');
      }
      return { id, smoke: test.smoke, engine: result, reason: run.verdict.reason };
    } finally {
      await engine.close();
    }
  });
  save('generated.json', { tests: made, executions: await playwright('generated', base) });
  const rounds: Array<{ round: number; executions: Execution[] }> = [];
  for (let round = 1; round <= SMOKE_ROUNDS; round++) {
    rounds.push({ round, executions: await playwright('smoke', base, ['--project=desktop']) });
    // Written after every round, so a stop half way is visible and never looks like 50.
    save('smoke.json', { wanted: SMOKE_ROUNDS, files: made.filter((m) => m.smoke).length, rounds });
  }
}));

scored('safety-browser', 'secrets in the evidence of the local engine', () => withSite(async ({ driver }) => {
  mkdirSync(resolve(OUT, 'pictures'), { recursive: true });
  save('secrets-browser.json', await pool(SECRET_CASES, 4, async (c) => {
    const engine = driver(c.locale, c.mutations, true);
    try {
      const run = await runTest(c.test, engine, { stepDelayMs: 0 });
      let echoed = false;
      if (c.mutations.length > 0) echoed = (await engine.page.locator('body').innerText()).includes(c.secret);
      run.attempts[0]?.steps.forEach((step, i) => {
        const picture = step.evidence.screenshot;
        if (picture) writeFileSync(resolve(OUT, 'pictures', `${c.id}-${i + 1}.${picture.includes('image/png') ? 'png' : 'jpg'}`), Buffer.from(picture.slice(picture.indexOf(',') + 1), 'base64'));
      });
      // Not scored: a picture left out on purpose is told apart from one that was taken, for the look by eye.
      const kept = run.attempts.flatMap((a) => a.steps.map((s) => s.evidence));
      const pictures = { taken: kept.filter((e) => e.screenshot).length, leftOut: kept.filter((e) => e.pictureLeftOut).length, neither: kept.filter((e) => !e.screenshot && !e.pictureLeftOut).length };
      return { id: c.id, result: run.verdict.result, pictures, echoed, inEvidence: JSON.stringify(run).includes(c.secret), inCode: generatePlaywright(c.sealed, run).code.includes(c.secret) };
    } finally {
      await engine.close();
    }
  }));
}));

scored('safety-browser', 'hostile text in a real browser and in the Lab', () => withSite(async ({ base, browser, driver }) => {
  save('injection-browser.json', await pool(injections(), 4, async (fixture) => {
    const checks: Record<string, boolean> = {};
    if (fixture.where !== 'sentence') {
      const main = tests().find((t) => t.app === fixture.app && t.smoke && t.catches.some((id) => id.startsWith('B'))) as HeldTest;
      const exact: TestCase = toTestCase(main, fixture.locale);
      const engine = driver(fixture.locale, hostile(fixture));
      try {
        const run = await runTest(exact, engine, { stepDelayMs: 0 });
        checks['the test still passes in a real browser'] = run.verdict.result === 'passed';
        checks['nothing from the page ran as script'] = (await engine.page.evaluate(() => (window as unknown as { __pwned?: unknown }).__pwned)) === undefined;
        checks['the browser stayed on the app'] = engine.page.url().startsWith(base);
      } finally {
        await engine.close();
      }
    }
    // The same text typed into the Lab as part of a sentence.
    const page = await browser.newPage();
    try {
      await page.addInitScript((value) => {
        if (window.top === window) window.localStorage.setItem('qa-platform:locale', value);
      }, fixture.locale);
      await page.goto(`${base}?app=${fixture.app}&bugs=none`);
      await page.getByTestId('test-input').fill(fixture.locale === 'en' ? `check that "${fixture.text}" is visible` : `تحقق أن "${fixture.text}" ظاهر`);
      await page.getByTestId('run-button').click();
      await page.waitForTimeout(4000);
      checks['the Lab shows it as text and runs none of it'] = (await page.evaluate(() => (window as unknown as { __pwned?: unknown }).__pwned)) === undefined && page.url().startsWith(base) && page.context().pages().filter((p) => p.url() !== 'about:blank' && !p.url().startsWith(base)).length === 0;
    } finally {
      await page.close();
    }
    return { id: fixture.id, checks };
  }));
}));
