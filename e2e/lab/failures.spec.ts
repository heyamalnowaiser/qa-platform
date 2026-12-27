import { expect, test, type Page } from '@playwright/test';
import { openLab, say, VERDICT_WAIT, watchErrors } from './helpers';

/** The failure simulation on the public site: a problem an ordinary run does not see, kept beside the test, and stopped at once. */

const SAID = {
  en: { order: 'Log in, add one item, open the cart, click "Checkout" and check that "Order placed" is visible', bad: 'but the server had refused' },
  ar: { order: 'سجل الدخول، أضف منتج واحد، افتح السلة، اضغط "إتمام الطلب" وتحقق أن "تم استلام طلبك" ظاهر', bad: 'والسيرفر كان رافض' },
} as const;
const kept = (page: Page): Promise<string> => page.evaluate(() => {
  const ws = JSON.parse(localStorage.getItem('qa-platform:workspace') ?? '{}') as { tests?: Array<{ history: unknown; lastRun: unknown; test: unknown }>; issues?: unknown };
  return JSON.stringify([ws.tests?.map((one) => [one.history, one.lastRun, one.test]), ws.issues]);
});

for (const locale of ['en', 'ar'] as const) {
  test(`${locale}: an order the server refused is confirmed, and only the failure simulation sees it`, async ({ page }) => {
    test.setTimeout(300_000);
    const errors = watchErrors(page);
    await openLab(page, locale);
    await say(page, SAID[locale].order);
    await expect(page.getByTestId('verdict')).toHaveAttribute('data-result', 'passed', VERDICT_WAIT);
    await page.getByTestId('save-test').last().click();
    await page.evaluate(() => {
      const ws = JSON.parse(localStorage.getItem('qa-platform:workspace') ?? '{}') as { tests: Array<{ test: { startPath: string; steps: Array<{ kind: string; path?: string }> } }> };
      const sick = (path: string): string => path.replace(/\?/, '?bugs=F1&');
      for (const one of ws.tests) {
        one.test.startPath = sick(one.test.startPath);
        for (const step of one.test.steps) if (step.kind === 'open' && step.path) step.path = sick(step.path);
      }
      localStorage.setItem('qa-platform:workspace', JSON.stringify(ws));
    });
    await page.reload();
    await page.getByTestId('nav-library').click();
    const before = await kept(page);
    const row = page.getByTestId('library-table').locator('tbody tr');
    await row.getByTestId('failures-open').press('Enter');
    await expect(page.getByTestId('failures-panel').locator('h2')).toBeFocused();
    await page.getByTestId('failures-start').press('Enter');
    await expect(page.getByTestId('failures-stage')).toBeVisible();
    await expect(page.getByTestId('library-run').first()).toBeDisabled();
    const found = page.getByTestId('failures-found');
    await expect(found).toHaveAttribute('data-state', 'bad', { timeout: 200_000 });
    await expect(page.getByTestId('failures-panel').locator('h2')).toBeFocused();
    await expect(found.locator('[data-outcome="bad"]')).toHaveCount(1);
    await expect(found.locator('[data-kind="api"][data-outcome="bad"]')).toContainText(SAID[locale].bad);
    for (const kind of ['slow', 'offline', 'session', 'double']) await expect(found.locator(`[data-kind="${kind}"]`).first()).toBeVisible();
    expect(await kept(page)).toBe(before);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
    await page.reload();
    await expect(row.locator('[data-failures]')).toHaveAttribute('data-failures', 'bad');
    // The table itself fits as well: a column for every new kind of try once made it wider than its box.
    expect(await page.locator('.table-wrap', { has: page.getByTestId('library-table') }).evaluate((box) => box.scrollWidth - box.clientWidth)).toBeLessThanOrEqual(1);
    await page.goto('./#/report');
    await expect(page.getByTestId('report-failures')).toContainText(SAID[locale].bad);
    expect(errors).toEqual([]);
  });
}

test('it can be stopped at once, nothing is kept, and the Quality page shows the first try beside today', async ({ page }) => {
  await openLab(page, 'en');
  await say(page, SAID.en.order);
  await expect(page.getByTestId('verdict')).toHaveCount(1, VERDICT_WAIT);
  await page.getByTestId('save-test').last().click();
  await page.getByTestId('nav-library').click();
  await page.getByTestId('failures-open').click();
  await page.getByTestId('failures-start').click();
  await page.getByTestId('failures-stop').click();
  await expect(page.getByTestId('failures-status')).toContainText('Stopped');
  await expect(page.locator('tr [data-failures]')).toHaveCount(0);
  await expect(page.getByTestId('library-run')).toBeEnabled();
  await page.goto('./#/quality');
  const box = page.getByTestId('quality-failures');
  await expect(box.locator('tr[data-clean]')).toHaveCount(10);
  await expect(box.locator('table').first()).toContainText('First try');
});
