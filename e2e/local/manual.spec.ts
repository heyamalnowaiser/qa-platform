import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { watchErrors } from '../lab/helpers';

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');

test('in the local app a manual session and its picture are kept on this computer', async ({ page }, info) => {
  const errors = watchErrors(page);
  await page.addInitScript(() => {
    if (window.top === window) window.localStorage.setItem('qa-platform:locale', 'ar');
  });
  await page.goto('./#/manual');
  const title = `حالة ${info.project.name}`;
  await page.getByTestId('manual-new-case').click();
  await page.getByTestId('case-title').fill(title);
  await page.getByTestId('case-action').fill('افتحي الموقع');
  await page.getByTestId('case-save').click();
  await page.getByRole('button', { name: `ابدئي: ${title}` }).click();
  await page.getByTestId('result-blocked').click();
  await page.getByTestId('session-note').fill('ما فتح');
  await page.getByTestId('session-picture').setInputFiles({ name: 'a.png', mimeType: 'image/png', buffer: PNG });
  await expect(page.getByTestId('manual-picture')).toHaveAttribute('src', /^data:image\/jpeg/);
  await page.getByTestId('session-pause').click();
  // Nothing of it is in the browser: a fresh page reads it all from the disk.
  expect(await page.evaluate(() => JSON.stringify({ ...localStorage }))).not.toContain('ما فتح');
  await expect(async () => {
    await page.reload();
    await page.getByRole('button', { name: `كمّلي: ${title}` }).first().click({ timeout: 2000 });
  }).toPass({ timeout: 20_000 });
  await expect(page.getByTestId('session-note')).toHaveValue('ما فتح');
  await expect(page.getByTestId('manual-picture')).toBeVisible();
  await page.getByTestId('session-finish').click();
  await page.getByTestId('export-box').locator('summary').click();
  const [file] = await Promise.all([page.waitForEvent('download'), page.getByTestId('export-file').click()]);
  expect(readFileSync(await file.path()).subarray(0, 2).toString()).toBe('PK');
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  expect(errors).toEqual([]);
});
