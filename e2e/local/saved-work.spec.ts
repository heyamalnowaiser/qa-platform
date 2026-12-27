import { spawn, type ChildProcess } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { expect, test, type Page } from '@playwright/test';

/** Work kept on this computer is never lost without a word. Each test has a local app and a data folder of its own. */

const ROOT = resolve(import.meta.dirname, '..', '..');
const old = (): string => JSON.stringify(JSON.parse(readFileSync(join(ROOT, 'apps/web/src/testing/old-work/stage-9.json'), 'utf8')));
const PORT = 4893;
const APP = `http://127.0.0.1:${PORT}/`;

test.describe('the work on this computer', () => {
  test.skip(({ isMobile }) => isMobile, 'the program is the same for every screen; once is enough');
  test.describe.configure({ mode: 'serial' });
  let home = '';
  let app: ChildProcess | null = null;
  const file = (): string => join(home, 'demo-workspace.json');
  const start = async (): Promise<void> => {
    app = spawn(process.execPath, [join(ROOT, 'apps/local/dist/server.mjs')], { env: { ...process.env, QA_LOCAL_HOME: home, QA_PORT: String(PORT) }, stdio: 'ignore' });
    await expect.poll(() => fetch(`${APP}api/ping`).then((r) => r.ok, () => false), { timeout: 20_000 }).toBe(true);
  };
  const stop = async (): Promise<void> => {
    const running = app;
    app = null;
    if (!running || running.exitCode !== null) return;
    const gone = new Promise((done) => running.once('exit', done));
    running.kill();
    await gone;
  };
  test.beforeEach(() => {
    home = mkdtempSync(join(tmpdir(), 'qa-saved-'));
  });
  test.afterEach(async () => {
    await stop();
    rmSync(home, { recursive: true, force: true });
  });

  const library = async (page: Page): Promise<void> => {
    await page.addInitScript(() => window.top === window && localStorage.setItem('qa-platform:locale', 'en'));
    await page.goto(`${APP}#/library`);
    await expect(page.getByTestId('library-export')).toBeVisible();
  };
  const word = async (page: Page, term: string): Promise<void> => {
    await page.getByTestId('glossary-term').fill(term);
    await page.getByTestId('glossary-value').fill('Cart');
    await page.getByTestId('glossary-add').click();
  };
  const onDisk = (): string => readFileSync(file(), 'utf8');

  test('two windows: the second to save is told, and the first one keeps its work', async ({ page, context }) => {
    await start();
    await library(page);
    const other = await context.newPage();
    await library(other);
    await word(page, 'first');
    await expect.poll(onDisk).toContain('first');
    await word(other, 'second');
    await expect(other.getByTestId('save-problem')).toContainText('changed in another window');
    expect(onDisk()).toContain('first');
    expect(onDisk()).not.toContain('second');
    await other.reload();
    await expect(other.getByTestId('glossary-list')).toContainText('first');
    await word(other, 'second');
    await expect.poll(onDisk).toContain('second');
    expect(onDisk()).toContain('first');
  });

  test('a damaged file is copied before anything is written over it', async ({ page }) => {
    const damaged = old().slice(0, 6000);
    writeFileSync(file(), damaged);
    await start();
    await library(page);
    await expect(page.getByTestId('unread-work')).toBeVisible();
    await word(page, 'the basket');
    await expect.poll(onDisk).toContain('the basket');
    const copies = readdirSync(home).filter((name) => name.startsWith('demo-workspace.unread-'));
    expect(copies).toHaveLength(1);
    expect(readFileSync(join(home, copies[0] ?? ''), 'utf8')).toBe(damaged);
  });

  test('work larger than 6 MB is still saved, and a change made while the app was started anew arrives', async ({ page }) => {
    const work = JSON.parse(old()) as { tests: Array<Record<string, unknown>> };
    const [one] = work.tests;
    work.tests = Array.from({ length: 1500 }, (_, i) => ({ ...one, id: `big-${i}`, title: `${String(one?.title)} ${i} ${'long '.repeat(600)}` }));
    writeFileSync(file(), JSON.stringify(work));
    expect(onDisk().length).toBeGreaterThan(6 * 1024 * 1024);
    await start();
    await page.addInitScript(() => window.top === window && localStorage.setItem('qa-platform:locale', 'en'));
    await page.goto(`${APP}#/library`);
    await expect(page.getByTestId('glossary-term')).toBeVisible({ timeout: 60_000 });
    await word(page, 'large');
    await expect.poll(() => onDisk().includes('"large"'), { timeout: 30_000 }).toBe(true);
    await expect(page.getByTestId('save-problem')).toBeHidden();
    // Small again, so that the browser can hold the change while the page loads anew.
    await stop();
    writeFileSync(file(), old());
    await start();
    await page.goto('about:blank');
    await page.goto(`${APP}#/library`);
    await expect(page.getByTestId('library-export')).toBeVisible();
    await stop();
    await start();
    await word(page, 'after the restart');
    await expect.poll(onDisk, { timeout: 20_000 }).toContain('after the restart');
    await expect(page.getByTestId('glossary-list')).toContainText('after the restart');
  });
});
