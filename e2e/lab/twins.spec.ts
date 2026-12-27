import { expect, test, type Page } from '@playwright/test';
import { noSideScroll, openLab, say, VERDICT_WAIT, watchErrors } from './helpers';

/** Twin runs on the public site: a difference the ordinary run does not see, a healthy app, and stopping. */

const SAID = {
  en: { cart: 'Add one item, open the cart, check that "Qty" is visible', kind: 'Not translated, Arabic', same: 'No difference seen' },
  ar: { cart: 'أضف منتج واحد، افتح السلة، وتحقق أن "الإجمالي" ظاهر', kind: 'مو مترجم، العربي', same: 'ما شفنا فرق' },
} as const;
const WAIT = { timeout: 120_000 };
const kept = (page: Page): Promise<string> => page.evaluate(() => {
  const ws = JSON.parse(localStorage.getItem('qa-platform:workspace') ?? '{}') as { tests?: Array<{ history: unknown; lastRun: unknown; test: unknown }>; issues?: unknown };
  return JSON.stringify([ws.tests?.map((one) => [one.history, one.lastRun, one.test]), ws.issues]);
});
/** Puts the switch of a seeded difference into the saved test's own address. */
const change = (page: Page, bugs: string): Promise<void> => page.evaluate((value) => {
  const ws = JSON.parse(localStorage.getItem('qa-platform:workspace') ?? '{}') as { tests: Array<{ test: { startPath: string; steps: Array<{ kind: string; path?: string }> } }> };
  const sick = (path: string): string => path.replace(/\?/, `?bugs=${value}&`);
  for (const one of ws.tests) {
    one.test.startPath = sick(one.test.startPath);
    for (const step of one.test.steps) if (step.kind === 'open' && step.path) step.path = sick(step.path);
  }
  localStorage.setItem('qa-platform:workspace', JSON.stringify(ws));
}, bugs);

for (const locale of ['en', 'ar'] as const) {
  test(`${locale}: a heading nobody translated is seen beside the other language, and the kept runs do not change`, async ({ page }) => {
    test.setTimeout(300_000);
    const errors = watchErrors(page);
    await openLab(page, locale);
    await say(page, SAID[locale].cart);
    await expect(page.getByTestId('verdict')).toHaveAttribute('data-result', 'passed', VERDICT_WAIT);
    await page.getByTestId('save-test').last().click();
    await change(page, 'T2');
    await page.reload();
    await page.getByTestId('nav-library').click();
    const before = await kept(page);
    const row = page.getByTestId('library-table').locator('tbody tr');
    await row.getByTestId('twins-open').press('Enter');
    await expect(page.getByTestId('twins-panel').locator('h2')).toBeFocused();
    await noSideScroll(page);
    await page.getByTestId('twins-start').press('Enter');
    await expect(page.getByTestId('library-run').first()).toBeDisabled();
    const found = page.getByTestId('twins-found');
    await expect(found).toHaveAttribute('data-state', 'differs', WAIT);
    const line = found.locator('[data-testid="twin-line"][data-kind="untranslated"][data-in="ar"]');
    await expect(line.first()).toContainText(SAID[locale].kind);
    await expect(line.filter({ hasText: 'Qty' })).not.toHaveCount(0);
    // Nothing else is wrong on this page, and nothing else is said.
    await expect(found.locator('[data-testid="twin-line"]:not([data-kind="untranslated"])')).toHaveCount(0);
    expect(await kept(page)).toBe(before);
    await page.reload();
    await expect(row.locator('[data-twins]')).toHaveAttribute('data-twins', 'differs');
    expect(await page.locator('.table-wrap', { has: page.getByTestId('library-table') }).evaluate((box) => box.scrollWidth - box.clientWidth)).toBeLessThanOrEqual(1);
    await noSideScroll(page);
    await page.goto('./#/report');
    await expect(page.getByTestId('report-twins')).toContainText('Qty');
    await noSideScroll(page);
    await page.getByTestId('nav-home').click();
    await expect(page.locator('[data-reason="twin-differs"]').first()).toBeVisible();
    expect(errors).toEqual([]);
  });
}

test('a healthy app shows no difference, a run can be stopped at once, and the Quality page shows the numbers', async ({ page }) => {
  test.setTimeout(300_000);
  const errors = watchErrors(page);
  await openLab(page, 'en');
  await say(page, SAID.en.cart);
  await expect(page.getByTestId('verdict')).toHaveCount(1, VERDICT_WAIT);
  await page.getByTestId('save-test').last().click();
  await change(page, 'none');
  await page.reload();
  await page.getByTestId('nav-library').click();
  await page.getByTestId('twins-open').click();
  await page.getByTestId('twins-start').click();
  await page.getByTestId('twins-stop').click();
  await expect(page.getByTestId('twins-status')).toContainText('Stopped');
  await expect(page.locator('tr [data-twins]')).toHaveCount(0);
  await page.getByTestId('twins-start').click();
  await expect(page.getByTestId('twins-found')).toHaveAttribute('data-state', 'same', WAIT);
  await expect(page.locator('tr [data-twins]')).toContainText(SAID.en.same);
  await page.goto('./#/quality');
  await expect(page.getByTestId('twins-before')).toBeVisible();
  await expect(page.getByTestId('twins-now')).toBeVisible();
  await noSideScroll(page);
  expect(errors).toEqual([]);
});
