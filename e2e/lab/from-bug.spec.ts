import { expect, test, type Page } from '@playwright/test';
import { openLab, VERDICT_WAIT, watchErrors } from './helpers';

/** A pasted bug report on screen: every line answered for, a test that fails while the bug is there, and a pass that is never sold as success. */

const noSideScroll = async (page: Page): Promise<void> => expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);

const REPORTS = {
  en: 'Expired coupon shows Error 17\n\nSteps:\n1. Add "Arabic coffee" to the cart\n2. Open the cart\n3. Type "OLD2020" in "Coupon code"\n4. Click "Apply"\n5. Make it nicer\n\nExpected: "This coupon has expired" appears\nActual: "Error 17" appears',
  ar: 'كوبون منتهي يطلع خطأ 17\n\nالخطوات:\n1. اضغط "أضف للسلة: قهوة عربية"\n2. افتح السلة\n3. اكتب "OLD2020" في "كود الخصم"\n4. اضغط "تطبيق"\n5. خله أحلى\n\nالمتوقع: يظهر "انتهت صلاحية هذا الكوبون"\nالفعلي: يظهر "خطأ 17"',
} as const;

async function paste(page: Page, text: string): Promise<void> {
  await page.getByTestId('mode-bug').click();
  await page.getByTestId('bug-report').fill(text);
  await page.getByTestId('bug-read').click();
}
async function settle(page: Page): Promise<void> {
  // The line nobody can test is left out by the person, never by the machine.
  const odd = page.locator('.bug-line[data-ask="words"]');
  await expect(odd).toHaveCount(1);
  await expect(page.getByTestId('bug-make')).toBeDisabled();
  await odd.getByTestId('bug-role').selectOption('leave-out');
  while ((await page.getByTestId('bug-ok').count()) > 0) await page.getByTestId('bug-ok').first().click();
  await expect(page.getByTestId('bug-make')).toBeEnabled();
}

for (const locale of ['en', 'ar'] as const) {
  test(`${locale}: reproduced while the bug is there, fixed after, one issue only`, async ({ page }) => {
    test.setTimeout(180_000);
    const errors = watchErrors(page);
    await openLab(page, locale, 'bugs=B1');
    await paste(page, REPORTS[locale]);
    await settle(page);
    await noSideScroll(page);
    await page.getByTestId('bug-make').click();
    const verdict = page.getByTestId('verdict');
    await expect(verdict.last()).toHaveAttribute('data-bug', 'reproduced', VERDICT_WAIT);
    await expect(verdict.last()).toHaveAttribute('data-result', 'failed');
    await page.locator('#tab-issues').click();
    await expect(page.getByTestId('issue-guard')).toHaveAttribute('data-bug', 'reproduced');
    await expect(page.getByTestId('issue-to-test')).toHaveCount(0);

    // The same saved test, on the shop with the bug fixed.
    await page.getByTestId('bug-try-fixed').click();
    await expect(page.getByTestId('from-bug')).toBeVisible();
    await page.getByTestId('library-run').first().click();
    await expect(verdict.last()).toHaveAttribute('data-bug', 'fixed', VERDICT_WAIT);
    await page.getByTestId('nav-report').click();
    await expect(page.getByTestId('report-from-bugs').locator('tr[data-bug]')).toHaveAttribute('data-bug', 'fixed');
    await noSideScroll(page);
    expect(errors).toEqual([]);
  });

  test(`${locale}: a pass while the bug was never seen is "did not reproduce"`, async ({ page }) => {
    const errors = watchErrors(page);
    await openLab(page, locale, 'bugs=none');
    await paste(page, REPORTS[locale]);
    await settle(page);
    await page.getByTestId('bug-make').click();
    const verdict = page.getByTestId('verdict').last();
    await expect(verdict).toHaveAttribute('data-bug', 'not-reproduced', VERDICT_WAIT);
    await expect(verdict.locator('.stamp')).toHaveClass(/inconclusive/);
    await page.getByTestId('nav-library').click();
    await expect(page.getByTestId('library-table').locator('[data-bug]')).toHaveAttribute('data-bug', 'not-reproduced');
    expect(errors).toEqual([]);
  });
}

test('no expected result: it asks, and the keyboard is enough to answer', async ({ page }) => {
  const errors = watchErrors(page);
  await openLab(page, 'en', 'bugs=B1');
  await paste(page, 'Steps:\n1. Click "Cart"\nActual: the page is empty');
  await expect(page.getByTestId('bug-no-expected')).toBeVisible();
  await expect(page.getByTestId('bug-make')).toBeDisabled();
  await page.getByTestId('bug-expected').fill('"Your cart is empty" appears');
  await page.getByTestId('bug-expected').press('Enter');
  await expect(page.getByTestId('bug-no-expected')).toHaveCount(0);
  await expect(page.getByTestId('bug-make')).toBeEnabled();
  await page.getByTestId('bug-make').press('Enter');
  await expect(page.getByTestId('verdict').last()).toHaveAttribute('data-bug', 'not-reproduced', VERDICT_WAIT);
  expect(errors).toEqual([]);
});

test('a password in the report is on no screen, in no storage and in no file', async ({ page }) => {
  test.setTimeout(120_000);
  const errors = watchErrors(page);
  await openLab(page, 'en', 'bugs=none');
  await paste(page, 'Login fails\nSteps:\n1. Open the login page\n2. Type "demo@shop.test" in "Email"\n3. Type "Qx7-secret-Zed" in "Password"\n4. Click "Log in"\nExpected: "Welcome" appears\nActual: "Wrong email or password" appears');
  await expect(page.getByTestId('bug-hidden')).toBeVisible();
  const everywhere = (): Promise<string> => page.evaluate(() => [document.documentElement.outerHTML, ...[...document.querySelectorAll<HTMLInputElement>('input, textarea')].map((one) => one.value), JSON.stringify({ ...localStorage }), JSON.stringify({ ...sessionStorage })].join('\n'));
  expect(await everywhere()).not.toContain('Qx7-secret-Zed');
  while ((await page.getByTestId('bug-ok').count()) > 0) await page.getByTestId('bug-ok').first().click();
  await page.getByTestId('bug-make').click();
  // The demo account has another password, so the report's own failure shows.
  await expect(page.getByTestId('verdict').last()).toHaveAttribute('data-bug', 'reproduced', VERDICT_WAIT);
  expect(await everywhere()).not.toContain('Qx7-secret-Zed');
  await page.getByTestId('nav-library').click();
  expect(await everywhere()).not.toContain('Qx7-secret-Zed');
  expect(errors).toEqual([]);
});
