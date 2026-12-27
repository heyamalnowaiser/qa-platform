import { expect, test } from '@playwright/test';
import { noSideScroll, openLab, say, VERDICT_WAIT, watchErrors } from './helpers';

/** Must-reach situations: written in two languages, looked for by a real run, shown, and used by the release answer. */

const SAY = { en: 'Open the cart page and check that "Your cart is empty" is visible', ar: 'افتح صفحة السلة وتحقق أن "سلتك فارغة" ظاهر' } as const;
const LINES = {
  en: ['Your cart is empty', '"Order placed" is visible', 'purple elephants'],
  ar: ['سلتك فارغة', '"تم استلام طلبك" ظاهر', 'فيلة بنفسجية'],
} as const;

for (const locale of ['en', 'ar'] as const) {
  test(`${locale}: each situation is reached, never reached or cannot be checked`, async ({ page }) => {
    const errors = watchErrors(page);
    await openLab(page, locale);
    // Work of an earlier version has no situations and still opens.
    await page.getByTestId('nav-library').click();
    await expect(page.getByTestId('situations')).toBeVisible();
    await page.getByTestId('situation-text').fill(LINES[locale].join('\n'));
    await page.getByTestId('situation-text').press('Tab');
    await page.keyboard.press('Enter');
    const rows = page.getByTestId('situation');
    await expect(rows).toHaveCount(3);
    await expect(page.getByTestId('situation-text')).toBeFocused();
    expect(await rows.evaluateAll((all) => all.map((one) => one.getAttribute('data-state')))).toEqual(['no-run', 'no-run', 'unread']);
    await noSideScroll(page);
    await page.getByTestId('nav-lab').click();
    await say(page, SAY[locale]);
    await expect(page.getByTestId('verdict')).toHaveAttribute('data-result', 'passed', VERDICT_WAIT);
    await page.getByTestId('save-test').last().click();
    await page.getByTestId('nav-library').click();
    await expect(rows).toHaveCount(3);
    expect(await rows.evaluateAll((all) => all.map((one) => one.getAttribute('data-state')))).toEqual(['reached', 'never', 'unread']);
    await page.getByTestId('nav-home').click();
    const reason = page.locator('[data-reason="situation-never"]').first();
    await expect(reason).toBeVisible();
    await reason.locator('a').first().click();
    await expect(rows.nth(1)).toBeFocused();
    await page.goto('./#/report');
    await expect(page.getByTestId('report-situations').getByTestId('situation')).toHaveCount(3);
    await expect(page.getByTestId('situation-remove')).toHaveCount(0);
    await noSideScroll(page);
    await page.getByTestId('nav-library').click();
    for (let left = 2; left >= 0; left--) {
      await page.getByTestId('situation-remove').first().click();
      await expect(rows).toHaveCount(left);
    }
    await page.getByTestId('nav-home').click();
    await expect(page.locator('[data-reason^="situation-"]')).toHaveCount(0);
    expect(errors).toEqual([]);
  });
}
