import { spawn, type ChildProcess } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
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
  /** Nothing until the first save. */
  const onDisk = (): string => (existsSync(file()) ? readFileSync(file(), 'utf8') : '');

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

  test('a website whose file cannot be read is named in the settings, and the others are still there', async ({ page }) => {
    for (const [id, text] of [['good', JSON.stringify({ id: 'good', name: 'Good shop', origin: 'http://127.0.0.1:9/', startPath: '', writes: 'ask', createdAt: 1 })], ['broken', '{"id":"bro']] as const) {
      mkdirSync(join(home, 'projects', id), { recursive: true });
      writeFileSync(join(home, 'projects', id, 'project.json'), text);
    }
    await start();
    await page.addInitScript(() => window.top === window && localStorage.setItem('qa-platform:locale', 'en'));
    await page.goto(`${APP}#/settings`);
    await expect(page.getByTestId('set-site')).toHaveCount(1);
    await expect(page.getByTestId('set-damaged')).toContainText('"broken"');
    expect(readFileSync(join(home, 'projects', 'broken', 'project.json'), 'utf8')).toBe('{"id":"bro');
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

  test('a change made while the app was off survives when the next thing is not a save', async ({ page }) => {
    await start();
    await library(page);
    await stop();
    await word(page, 'while it was off');
    await expect(page.getByTestId('save-problem')).toContainText('could not be saved');
    await start();
    // Any other call: the old pass makes the page load again.
    await page.getByTestId('nav-lab').click();
    await page.getByTestId('site-address').fill('http://127.0.0.1:1/');
    await page.getByTestId('site-explore').click();
    await expect.poll(onDisk, { timeout: 20_000 }).toContain('while it was off');
    await page.getByTestId('nav-library').click();
    await expect(page.getByTestId('glossary-list')).toContainText('while it was off');
    await expect(page.getByTestId('save-problem')).toBeHidden();
  });

  test('a change that another program was faster than is said after the restart, and can be downloaded', async ({ page }) => {
    await start();
    await library(page);
    await word(page, 'on the disk');
    await expect.poll(onDisk).toContain('on the disk');
    await stop();
    await word(page, 'too late');
    await expect(page.getByTestId('save-problem')).toContainText('could not be saved');
    writeFileSync(file(), old());
    await start();
    await page.reload();
    const problem = page.getByTestId('save-problem');
    await expect(problem).toContainText('changed somewhere else');
    const download = page.waitForEvent('download');
    await page.getByTestId('unsaved-get').click();
    expect(readFileSync(await (await download).path(), 'utf8')).toContain('too late');
    // Another language draws the page again; the message stays until the person has read it.
    await page.getByTestId('lang-switch').click();
    await expect(problem).toBeVisible();
    await page.getByTestId('unsaved-done').click();
    await expect(problem).toBeHidden();
  });

  test('saved work that is there and cannot be opened is not shown as "nothing", and stays as it is', async ({ page }) => {
    mkdirSync(file());
    await start();
    await page.addInitScript(() => window.top === window && localStorage.setItem('qa-platform:locale', 'en'));
    await page.goto(`${APP}#/library`);
    await expect(page.getByTestId('save-problem')).toContainText('could not be opened');
    await word(page, 'new');
    await expect(page.getByTestId('save-problem')).toContainText('could not be saved');
    expect(statSync(file()).isDirectory()).toBe(true);
  });
});
