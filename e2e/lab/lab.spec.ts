import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { SAMPLES } from '../../apps/web/src/samples';

const GENERATED_DIR = resolve(import.meta.dirname, '..', 'generated');

/** Collects console errors and uncaught exceptions; every test asserts there are none. */
// The evidence snapshot is shown in an iframe with sandbox="" so it can never run code.
// Playwright itself tries to inject its helper into every frame, and Chrome logs that
// one blocked attempt. A normal browser shows no such message (checked by hand in
// Stage 1), so exactly this text, for exactly this frame, is not counted.
const PLAYWRIGHT_SANDBOX_NOISE = "Blocked script execution in 'about:srcdoc' because the document's frame is sandboxed and the 'allow-scripts' permission is not set.";

function watchErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error' && message.text() !== PLAYWRIGHT_SANDBOX_NOISE) errors.push(message.text());
  });
  page.on('pageerror', (error) => errors.push(String(error)));
  return errors;
}

async function openLab(page: Page, locale: 'en' | 'ar'): Promise<void> {
  // Init scripts run in every frame; the sandboxed evidence frame has no storage, so only the top page is touched.
  await page.addInitScript((value) => {
    if (window.top === window) window.localStorage.setItem('qa-platform:locale', value);
  }, locale);
  await page.goto('./');
  await expect(page.locator('html')).toHaveAttribute('lang', locale);
  await expect(page.locator('html')).toHaveAttribute('dir', locale === 'ar' ? 'rtl' : 'ltr');
}

for (const sample of SAMPLES) {
  test(`${sample.locale.toUpperCase()} sample "${sample.id}" gives ${sample.expected ?? 'a clear "not understood"'}`, async ({ page }, testInfo) => {
    const errors = watchErrors(page);
    await openLab(page, sample.locale);
    await page.locator(`[data-sample="${sample.id}"]`).click();

    if (sample.expected === null) {
      await expect(page.getByTestId('not-understood')).toBeVisible();
      await expect(page.getByTestId('verdict')).toHaveCount(0);
      await expect(page.getByTestId('test-input')).toHaveValue('');
      expect(errors).toEqual([]);
      return;
    }

    const verdict = page.getByTestId('verdict');
    await expect(verdict).toBeVisible({ timeout: 45_000 });
    await expect(verdict).toHaveAttribute('data-result', sample.expected);

    // Every verdict must cite recorded steps, and the citation must open real evidence.
    await verdict.locator('.cite').first().click();
    await expect(page.getByTestId('evidence')).toBeVisible();
    await expect(page.getByTestId('snapshot')).toBeVisible();

    if (sample.expected === 'failed') {
      await expect(verdict).toHaveAttribute('data-cause', 'product-bug');
      await page.getByTestId('tab-code').click();
      await expect(page.getByTestId('code-unavailable')).toBeVisible();
    } else {
      await page.getByTestId('see-code').click();
      const code = page.getByTestId('generated-code');
      await expect(code).toContainText("from '@playwright/test'");
      if (testInfo.project.name === 'desktop') {
        const file = await code.getAttribute('data-file');
        const text = await code.innerText();
        expect(file).toMatch(/^[\w-]+\.spec\.ts$/);
        mkdirSync(GENERATED_DIR, { recursive: true });
        writeFileSync(resolve(GENERATED_DIR, file!), text.endsWith('\n') ? text : `${text}\n`, 'utf8');
      }
    }
    expect(errors).toEqual([]);
  });
}

test('a typed test runs live, shows each step and masks the password', async ({ page }) => {
  const errors = watchErrors(page);
  await openLab(page, 'en');
  await expect(page.getByTestId('honest-note')).toContainText('demo apps');
  await page.getByTestId('test-input').fill('Log in then check that "Welcome, Demo" is visible and check that "Error" is not visible');
  await page.getByTestId('run-button').click();
  await expect(page.getByTestId('run-button')).toBeDisabled();
  await expect(page.getByTestId('lang-switch')).toBeDisabled();
  await expect(page.getByTestId('verdict')).toHaveAttribute('data-result', 'passed', { timeout: 45_000 });
  await page.getByTestId('tab-steps').click();
  const steps = page.getByTestId('timeline').locator('li');
  await expect(steps).toHaveCount(6);
  await expect(page.getByTestId('timeline').locator('li[data-status="ok"]')).toHaveCount(6);
  await expect(page.getByTestId('timeline')).not.toContainText('demo1234');
  await expect(page.frameLocator('[data-testid="app-frame"]').getByText('Welcome, Demo')).toBeVisible();
  expect(errors).toEqual([]);
});

test('a test without a check is inconclusive, never passed', async ({ page }) => {
  await openLab(page, 'en');
  await page.getByTestId('test-input').fill('Open the cart');
  await page.getByTestId('test-input').press('Control+Enter');
  await expect(page.getByTestId('verdict')).toHaveAttribute('data-result', 'inconclusive', { timeout: 30_000 });
});

test('a missing element blocks the test as a test problem', async ({ page }) => {
  await openLab(page, 'en');
  await page.getByTestId('test-input').fill('Click "Pay with magic" and check that "Paid" is visible');
  await page.getByTestId('run-button').click();
  const verdict = page.getByTestId('verdict');
  await expect(verdict).toHaveAttribute('data-result', 'blocked', { timeout: 45_000 });
  await expect(verdict).toHaveAttribute('data-cause', 'test-problem');
});

test('language, theme and pages work with the keyboard and without errors', async ({ page }) => {
  const errors = watchErrors(page);
  await openLab(page, 'en');
  await page.getByTestId('lang-switch').click();
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  await expect(page.getByTestId('run-button')).toHaveText('اختبر هذا');
  await page.getByTestId('theme-switch').click();
  const theme = await page.locator('html').getAttribute('data-theme');
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', theme!);
  await expect(page.locator('html')).toHaveAttribute('lang', 'en'); // the init script pins the saved choice

  await page.getByTestId('tab-steps').focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByTestId('tab-code')).toBeFocused();
  await expect(page.getByTestId('tab-code')).toHaveAttribute('aria-selected', 'true');

  await page.getByTestId('nav-later').click();
  await expect(page.getByRole('heading', { level: 1, name: 'Coming later' })).toBeVisible();
  await expect(page.locator('#lab')).toBeHidden();
  await page.getByTestId('nav-runs').click();
  await expect(page.getByRole('heading', { level: 1, name: 'Cloud runs' })).toBeVisible();
  const expectedCommit = process.env.QA_EXPECT_COMMIT;
  if (expectedCommit) {
    await expect(page.getByTestId('cloud-commit')).toHaveText(expectedCommit.slice(0, 7));
    await expect(page.getByTestId('cloud-date')).not.toBeEmpty();
  } else {
    await expect(page.getByTestId('cloud-empty').or(page.getByTestId('cloud-totals'))).toBeVisible();
  }
  await page.getByTestId('nav-lab').click();
  await expect(page.locator('#lab')).toBeVisible();
  expect(errors).toEqual([]);
});

test('the demo shop works on its own in Arabic', async ({ page }) => {
  await page.goto('demo/shop/?lang=ar#/cart');
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  await expect(page.getByText('سلتك فارغة')).toBeVisible();
});
