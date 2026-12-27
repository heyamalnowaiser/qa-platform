import { expect, test } from '@playwright/test';
import { noSideScroll, openLab, say, VERDICT_WAIT, watchErrors } from './helpers';

/** The strictness ledger: a check that goes is written down, holds back a "go", and only a person lets it go. */

const SAY = { en: 'Open the cart page, check that "Your cart is empty" is visible and check that "Order placed" is not visible', ar: 'افتح صفحة السلة وتحقق أن "سلتك فارغة" ظاهر وتحقق أن "تم استلام طلبك" غير ظاهر' } as const;

for (const locale of ['en', 'ar'] as const) {
  test(`${locale}: a check that went is seen, stops a go, and is accepted by a person`, async ({ page }) => {
    const errors = watchErrors(page);
    await openLab(page, locale);
    await say(page, SAY[locale]);
    await expect(page.getByTestId('verdict')).toHaveAttribute('data-result', 'passed', VERDICT_WAIT);
    await page.getByTestId('save-test').last().click();
    // Work of an earlier version has no ledger. It opens, and says that nothing older is known.
    await page.evaluate(() => {
      const ws = JSON.parse(localStorage.getItem('qa-platform:workspace') ?? '{}') as Record<string, unknown>;
      delete ws.ledger;
      localStorage.setItem('qa-platform:workspace', JSON.stringify(ws));
    });
    await page.reload();
    await page.getByTestId('nav-library').click();
    const box = page.getByTestId('strict');
    await expect(box.locator('tbody tr[data-kind="start"]').first()).toBeVisible();
    await expect(page.getByTestId('strict-waiting')).toHaveAttribute('data-waiting', '0');
    // Deleting the test is the plainest way to look at less.
    await page.getByTestId('library-delete').click();
    await expect(page.getByTestId('strict-open')).toHaveAttribute('data-drops', 'removed');
    await expect(page.getByTestId('strict-open')).toContainText(locale === 'en' ? 'Your cart is empty' : 'سلتك فارغة');
    await noSideScroll(page);
    await page.getByTestId('nav-home').click();
    const reason = page.locator('[data-reason="got-weaker"]').first();
    await expect(reason).toBeVisible();
    await reason.locator('a').first().click();
    await expect(page.getByTestId('strict-open')).toBeFocused();
    await page.getByTestId('strict-accept').press('Enter');
    await expect(page.getByTestId('strict-title')).toBeFocused();
    await expect(page.getByTestId('strict-waiting')).toHaveAttribute('data-waiting', '0');
    await page.getByTestId('nav-home').click();
    await expect(page.locator('[data-reason="got-weaker"]')).toHaveCount(0);
    await page.goto('./#/report');
    await expect(page.getByTestId('strict')).toBeVisible();
    await expect(page.getByTestId('strict-accept')).toHaveCount(0);
    expect(errors).toEqual([]);
  });
}
