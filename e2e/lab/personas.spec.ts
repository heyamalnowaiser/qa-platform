import { expect, test, type Page } from '@playwright/test';
import { openLab, say, VERDICT_WAIT, watchErrors } from './helpers';

/** Tester personalities on the public site: a bug an ordinary run does not see, a clean app, and what only the local app can do. */

const SAID = {
  en: { order: 'Log in, add one item, open the cart, click "Checkout" and check that "Order placed" is visible', bug: 'failed twice this way, and passed', local: 'Only in the local app' },
  ar: { order: 'سجل الدخول، أضف منتج واحد، افتح السلة، اضغط "إتمام الطلب" وتحقق أن "تم استلام طلبك" ظاهر', bug: 'فشل مرتين بهذي الطريقة، ونجح', local: 'في التطبيق المحلي بس' },
} as const;
const WAIT = { timeout: 90_000 };
const kept = (page: Page): Promise<string> => page.evaluate(() => {
  const ws = JSON.parse(localStorage.getItem('qa-platform:workspace') ?? '{}') as { tests?: Array<{ history: unknown; lastRun: unknown; test: unknown }>; issues?: unknown };
  return JSON.stringify([ws.tests?.map((one) => [one.history, one.lastRun, one.test]), ws.issues]);
});

for (const locale of ['en', 'ar'] as const) {
  test(`${locale}: the impatient user finds a bug the ordinary run does not see, and the kept runs do not change`, async ({ page }) => {
    test.setTimeout(240_000);
    const errors = watchErrors(page);
    await openLab(page, locale);
    // The seeded problem is put into the saved test's own address, as a user would keep a test of a sick build.
    await say(page, SAID[locale].order);
    await expect(page.getByTestId('verdict')).toHaveAttribute('data-result', 'passed', VERDICT_WAIT);
    await page.getByTestId('save-test').last().click();
    await page.evaluate(() => {
      const ws = JSON.parse(localStorage.getItem('qa-platform:workspace') ?? '{}') as { tests: Array<{ test: { startPath: string; steps: Array<{ kind: string; path?: string }> } }> };
      const sick = (path: string): string => path.replace(/\?/, '?bugs=P1&');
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
    await row.getByTestId('persona-open').press('Enter');
    await expect(page.getByTestId('persona-panel').locator('h2')).toBeFocused();
    // The keyboard and going back need a real browser, and the page says so instead of offering them.
    const keyboard = page.locator('[data-testid="persona-card"][data-persona="keyboard"]');
    await expect(keyboard.getByTestId('persona-local-only')).toContainText(SAID[locale].local);
    await expect(keyboard.getByTestId('persona-start')).toHaveCount(0);
    const card = page.locator('[data-testid="persona-card"][data-persona="impatient"]');
    await expect(card.getByTestId('persona-local-only')).toBeVisible();
    await card.getByTestId('persona-start').click();
    await expect(page.getByTestId('persona-stage')).toBeVisible();
    await expect(page.getByTestId('library-run').first()).toBeDisabled();
    await expect(card.getByTestId('persona-found')).toHaveAttribute('data-state', 'bug', WAIT);
    await expect(card.locator('h3')).toBeFocused();
    const bug = card.locator('[data-testid="persona-moment"][data-outcome="bug"]');
    await expect(bug).toHaveCount(1);
    await expect(bug).toContainText(SAID[locale].bug);
    await expect(bug.getByTestId('persona-evidence').first()).toBeVisible();
    expect(await kept(page)).toBe(before);
    expect(await page.locator('.table-wrap', { has: page.getByTestId('library-table') }).evaluate((box) => box.scrollWidth - box.clientWidth)).toBeLessThanOrEqual(1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
    await page.reload();
    await expect(row.locator('[data-persona="impatient"]')).toHaveAttribute('data-state', 'bug');
    await page.goto('./#/report');
    await expect(page.getByTestId('report-persona')).toContainText(SAID[locale].bug);
    expect(errors).toEqual([]);
  });
}

test('the Quality page shows what each personality found and its false alarms, the local-only one included', async ({ page }) => {
  await openLab(page, 'ar');
  await page.goto('./#/quality');
  const box = page.getByTestId('quality-personas');
  await expect(box.locator('tr[data-persona]')).toHaveCount(3);
  await expect(box.locator('tr[data-persona="keyboard"]')).toContainText('في التطبيق المحلي بس');
  await expect(box.locator('tr[data-clean]')).toHaveCount(5);
});

test('it can be stopped at once, and nothing is kept', async ({ page }) => {
  await openLab(page, 'en');
  await say(page, SAID.en.order);
  await expect(page.getByTestId('verdict')).toHaveCount(1, VERDICT_WAIT);
  await page.getByTestId('save-test').last().click();
  await page.getByTestId('nav-library').click();
  await page.getByTestId('persona-open').click();
  await page.locator('[data-persona="new"]').getByTestId('persona-start').click();
  await page.getByTestId('persona-stop').click();
  await expect(page.getByTestId('persona-status')).toContainText('Stopped');
  await expect(page.locator('tr [data-persona]')).toHaveCount(0);
  await expect(page.getByTestId('library-run')).toBeEnabled();
});
