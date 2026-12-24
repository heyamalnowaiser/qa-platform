import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { watchErrors } from '../lab/helpers';

const SHOP = 'localhost:4173/qa-platform/demo/shop/';
const WAIT = { timeout: 90_000 };

async function openLocal(page: Page, locale: 'en' | 'ar'): Promise<void> {
  await page.addInitScript((value) => {
    if (window.top === window) window.localStorage.setItem('qa-platform:locale', value);
  }, locale);
  await page.goto('./');
  await expect(page.locator('html')).toHaveAttribute('lang', locale);
}

/** Each test names its own address, so each gets its own project and its own first exploring. */
async function exploreShop(page: Page, mark: string): Promise<void> {
  await page.getByTestId('site-address').fill(`${SHOP}?t=${mark}`);
  await page.getByTestId('site-explore').click();
  await expect(page.getByTestId('site-done')).toBeVisible(WAIT);
}

async function addStep(page: Page, kind: string, target?: string): Promise<void> {
  await page.getByTestId('builder-kind').selectOption(kind);
  if (target) await page.getByTestId('builder-target').selectOption(target);
  await page.getByTestId('builder-add').click();
}

async function noSideScroll(page: Page): Promise<void> {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(1);
}

test('a website is explored, a test is built without typing, run, saved and replayed', async ({ page }, info) => {
  const errors = watchErrors(page);
  await openLocal(page, 'en');
  await expect(page.getByTestId('honest-note')).toContainText('on your computer');
  await exploreShop(page, `build-${info.project.name}`);

  // What exploring found: real pages, and suggestions whose expected texts are labelled as read from the site.
  await expect(page.getByTestId('site-done')).toContainText('Your cart');
  await expect(page.getByTestId('site-done')).toContainText('no button was pressed');
  await page.getByTestId('site-buttons').locator('summary').click();
  await expect(page.getByTestId('site-buttons')).toContainText('Add to cart: Arabic coffee');
  await page.getByTestId('site-fields').locator('summary').click();
  await expect(page.getByTestId('site-fields')).toContainText('Email');
  await expect(page.getByTestId('site-shot')).toBeVisible();
  await expect(page.getByTestId('scenario-run').first()).toBeVisible();
  await expect(page.getByRole('tabpanel')).toContainText('was read from the app itself');

  // Built from lists only: nothing is typed.
  await page.getByTestId('site-build').click();
  await addStep(page, 'click', 'Cart');
  await addStep(page, 'see', 'Your cart');
  await expect(page.getByTestId('builder-steps').locator('li')).toHaveCount(2);
  await page.getByTestId('builder-run').click();
  const verdict = page.getByTestId('verdict').last();
  await expect(verdict).toHaveAttribute('data-result', 'passed', WAIT);

  // Evidence: every step has a picture taken by the real browser.
  await page.getByRole('tab', { name: 'Steps' }).click();
  await page.getByRole('button', { name: 'View evidence' }).last().click();
  await expect(page.getByTestId('evidence-shot')).toBeVisible();

  // The code is exported with the site root it needs.
  await page.getByRole('tab', { name: 'Code' }).click();
  await expect(page.getByTestId('code-root')).toContainText('http://localhost:4173/');

  // Saved, then replayed from the library.
  await page.getByTestId('save-test').last().click();
  await expect(page.getByTestId('saved').last()).toBeVisible();
  await page.goto('./#/library');
  await page.getByTestId('library-run').first().click();
  await expect(page.getByTestId('verdict')).toHaveCount(2, WAIT);
  await expect(page.getByTestId('verdict').last()).toHaveAttribute('data-result', 'passed', WAIT);

  // The saved work is on disk, not in the browser: a fresh page still has it.
  await page.reload();
  await page.goto('./#/library');
  await expect(page.getByTestId('library-run')).toHaveCount(1);
  await noSideScroll(page);
  expect(errors).toEqual([]);
});

test('a suggested scenario runs as it is and can be accepted', async ({ page }, info) => {
  const errors = watchErrors(page);
  await openLocal(page, 'en');
  await exploreShop(page, `scenario-${info.project.name}`);
  await page.getByTestId('scenario-run').first().click();
  await expect(page.getByTestId('verdict').last()).toHaveAttribute('data-result', 'passed', WAIT);
  await page.getByRole('tab', { name: 'Scenarios' }).click();
  await page.getByTestId('scenario-accept').first().click();
  await page.goto('./#/library');
  await expect(page.getByTestId('library-run')).toHaveCount(1);
  expect(errors).toEqual([]);
});

test('Arabic: a step that would change data waits for approval on screen', async ({ page }, info) => {
  const errors = watchErrors(page);
  await openLocal(page, 'ar');
  await exploreShop(page, `approve-${info.project.name}`);
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');

  // A site on this computer may be changed by default; here the user turns that off, as it is for every real site.
  await page.goto('./#/settings');
  const mine = page.getByTestId('set-site').filter({ hasText: `approve-${info.project.name}` });
  await mine.getByTestId('set-writes').uncheck();
  await page.goto('./#/');

  await page.getByTestId('mode-pick').click();
  await addStep(page, 'click', 'Add to cart: Arabic coffee');
  await addStep(page, 'look');
  await page.getByTestId('builder-run').click();
  const held = page.getByTestId('verdict').last();
  await expect(held).toHaveAttribute('data-reason', 'needs-approval', WAIT);
  await expect(held).toHaveAttribute('data-result', 'blocked');
  await expect(page.getByTestId('approval')).toBeVisible();

  await page.getByTestId('approve-step').click();
  await expect(page.getByTestId('verdict').last()).toHaveAttribute('data-reason', 'needs-judgement', WAIT);
  await expect(page.getByTestId('verdict').last()).toContainText('Added to cart');
  await noSideScroll(page);
  expect(errors).toEqual([]);
});

/** Every file the local app wrote for this test run, read as text: the place a leaked secret would be. */
function everythingOnDisk(): string {
  const read = (dir: string): string =>
    readdirSync(dir, { withFileTypes: true })
      .map((entry) => (entry.isDirectory() ? read(join(dir, entry.name)) : readFileSync(join(dir, entry.name), 'latin1')))
      .join('\n');
  return read(resolve(import.meta.dirname, '..', '.results', 'local-home'));
}

test('a login test is built in the builder alone: the password is never shown, saved or exported, and is asked for again at replay', async ({ page }, info) => {
  const errors = watchErrors(page);
  const secret = `Wrong-Pass-${info.project.name}-7391`;
  await openLocal(page, 'en');
  await exploreShop(page, `login-${info.project.name}`);
  await page.getByTestId('site-build').click();

  await addStep(page, 'open', 'Log in');
  await page.getByTestId('builder-kind').selectOption('fill');
  await page.getByTestId('builder-target').selectOption('Email');
  await page.getByTestId('builder-own').fill('nobody@example.com');
  await page.getByTestId('builder-add').click();

  // The secret field is offered. What is typed shows as dots, and the step says it is never saved.
  await page.getByTestId('builder-target').selectOption('Password');
  await expect(page.getByTestId('builder-own')).toHaveAttribute('type', 'password');
  await expect(page.getByTestId('builder-secret-note')).toBeVisible();
  await expect(page.getByTestId('builder-value')).toContainText('not a real password');
  await page.getByTestId('builder-own').fill(secret);
  await page.getByTestId('builder-add').click();
  await expect(page.getByTestId('builder-secret')).toHaveAttribute('data-secret', 'ask');
  await addStep(page, 'click', 'Log in');

  // The expected text is typed: exploring only read pages, so it never saw a message that follows a press.
  const expectText = async (text: string): Promise<void> => {
    await page.getByTestId('builder-kind').selectOption('see');
    await page.getByTestId('builder-text').fill(text);
    await page.getByTestId('builder-add').click();
  };
  // A wrong expected text first: the same test must fail, not pass.
  await expectText('Welcome back, nobody');
  await page.getByTestId('builder-run').click();
  await expect(page.getByTestId('verdict').last()).toHaveAttribute('data-result', 'failed', WAIT);

  await page.getByTestId('builder-remove').last().click();
  await expectText('Wrong email or password');
  await expect(page.getByTestId('builder-weak')).toHaveCount(0);
  await page.getByTestId('builder-run').click();
  const verdict = page.getByTestId('verdict').last();
  await expect(verdict).toHaveAttribute('data-result', 'passed', WAIT);
  await expect(verdict.getByTestId('weak-check')).toHaveCount(0);

  // Nowhere on the page: not in the chat, the steps, the evidence text or any box.
  const onScreen = async (): Promise<string> => page.evaluate(() => `${document.body.innerText}\n${[...document.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('input, textarea')].map((box) => box.value).join('\n')}`);
  await page.getByRole('tab', { name: 'Steps' }).click();
  expect(await onScreen()).not.toContain(secret);
  await page.getByRole('tab', { name: 'Evidence' }).click();
  expect(await onScreen()).not.toContain(secret);
  // The exported code reads the value from the environment instead of holding it.
  await page.getByRole('tab', { name: 'Code' }).click();
  const code = await onScreen();
  expect(code).toContain('process.env.QA_SECRET_S3');
  expect(code).not.toContain(secret);

  // Saved, and after a fresh page the replay asks for the value again.
  await page.getByTestId('save-test').last().click();
  await expect(page.getByTestId('saved').last()).toBeVisible();
  await page.reload();
  await page.goto('./#/library');
  await page.getByTestId('library-run').first().click();
  await expect(page.getByTestId('secret-ask')).toBeVisible(WAIT);
  await expect(page.getByTestId('verdict')).toHaveCount(0);
  await page.getByTestId('secret-input').fill(secret);
  await page.getByTestId('secret-run').click();
  await expect(page.getByTestId('verdict').last()).toHaveAttribute('data-result', 'passed', WAIT);
  expect(await onScreen()).not.toContain(secret);

  // On disk: the saved test, the runs with their evidence and pictures, the map. None of it holds the value.
  const disk = everythingOnDisk();
  expect(disk).toContain('nobody@example.com');
  expect(disk).not.toContain(secret);
  await noSideScroll(page);
  expect(errors).toEqual([]);
});

test('a password written in a sentence is taken out of the test before it is shown or kept', async ({ page }, info) => {
  const errors = watchErrors(page);
  const secret = `Sentence-Pass-${info.project.name}-5528`;
  await openLocal(page, 'en');
  await exploreShop(page, `sentence-${info.project.name}`);
  await page.getByTestId('test-input').fill(`Open the Log in page, type "nobody@example.com" in "Email", type "${secret}" in "Password", click "Log in", check that "Wrong email or password" is visible`);
  await page.getByTestId('run-button').click();
  await expect(page.getByTestId('verdict').last()).toHaveAttribute('data-result', 'passed', WAIT);
  // Not in the chat (her own sentence is dotted out), not in the steps, not in the code.
  for (const tab of ['Steps', 'Code']) {
    await page.getByRole('tab', { name: tab }).click();
    expect(await page.evaluate(() => `${document.body.innerText}\n${[...document.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('input, textarea')].map((box) => box.value).join('\n')}`)).not.toContain(secret);
  }
  await page.getByTestId('save-test').last().click();
  await expect(page.getByTestId('saved').last()).toBeVisible();
  await page.reload();
  expect(everythingOnDisk()).not.toContain(secret);
  expect(errors).toEqual([]);
});

test('a check that already held before the press is marked weak, in the builder and in the verdict', async ({ page }, info) => {
  const errors = watchErrors(page);
  await openLocal(page, 'en');
  await exploreShop(page, `weak-${info.project.name}`);
  await page.getByTestId('site-build').click();
  await addStep(page, 'click', 'Cart');

  // The lists say which texts were already on the page before the press, and put them last.
  await page.getByTestId('builder-kind').selectOption('see');
  const options = page.getByTestId('builder-target').locator('option');
  await expect(options.first()).not.toHaveAttribute('data-weak', 'true');
  await expect(page.getByTestId('builder-target').locator('option[data-weak="true"]').first()).toContainText('weak');
  await expect(page.getByTestId('builder-target').locator('option[value="Your cart"]')).not.toHaveAttribute('data-weak', 'true');

  // The footer is on every page: checking it after the press proves nothing, and the app says so twice.
  await page.getByTestId('builder-text').fill('Demo app for testing');
  await page.getByTestId('builder-add').click();
  await expect(page.getByTestId('builder-weak')).toHaveCount(1);
  await addStep(page, 'see', 'Your cart');
  await expect(page.getByTestId('builder-weak')).toHaveCount(1);
  await page.getByTestId('builder-run').click();
  const verdict = page.getByTestId('verdict').last();
  await expect(verdict).toHaveAttribute('data-result', 'passed', WAIT);
  await expect(verdict.getByTestId('weak-check')).toHaveCount(1);
  await expect(verdict.locator('li', { has: page.getByTestId('weak-check') })).toContainText('Demo app for testing');
  await noSideScroll(page);
  expect(errors).toEqual([]);
});

test('an unclear sentence offers the closest real choices instead of a dead end', async ({ page }, info) => {
  const errors = watchErrors(page);
  await openLocal(page, 'en');
  await exploreShop(page, `closest-${info.project.name}`);
  await page.getByTestId('test-input').fill('press the basket and check the total');
  await page.getByTestId('run-button').click();
  const closest = page.getByTestId('closest').last();
  await expect(closest.getByRole('button').first()).toBeVisible();
  await closest.getByRole('button').first().click();
  // What was understood is kept as a step; the choice is ready to add as the next one.
  await expect(page.getByTestId('builder')).toBeVisible();
  await expect(page.getByTestId('builder-steps')).toContainText('Cart');
  await expect(page.getByTestId('builder-kind')).toHaveValue('see');
  expect(errors).toEqual([]);
});

test('settings: AI is one honest card with no control, in Arabic and English', async ({ page }) => {
  const errors = watchErrors(page);
  for (const [locale, soon] of [
    ['en', 'Coming later'],
    ['ar', 'قريباً'],
  ] as const) {
    await openLocal(page, locale);
    await page.goto('./#/settings');
    const card = page.getByTestId('set-ai');
    await expect(card).toContainText(soon);
    await expect(card.locator('button, input, a, select')).toHaveCount(0);
    await expect(page.getByTestId('set-folder')).not.toBeEmpty();
    await noSideScroll(page);
  }
  expect(errors).toEqual([]);
});

test('the local app refuses a request without its pass, and one sent by another website', async ({ request }) => {
  const bare = await request.get('./api/state');
  expect(bare.status()).toBe(403);
  const foreign = await request.get('./api/ping', { headers: { Origin: 'https://example.com' } });
  expect(foreign.status()).toBe(403);
  const page = await request.get('./');
  expect(page.headers()['access-control-allow-origin']).toBeUndefined();
});
