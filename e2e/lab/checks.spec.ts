import { expect, test, type Page } from '@playwright/test';
import { openLab, watchErrors } from './helpers';

/** The page checks and the report on the public site, against the demo apps. */

const DONE = { timeout: 60_000 };
const noSideScroll = async (page: Page): Promise<void> => {
  await page.evaluate(() => document.querySelectorAll('details').forEach((one) => (one.open = true)));
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
};
async function checkAll(page: Page): Promise<void> {
  await page.getByTestId('check-kind-speed').check();
  await page.getByTestId('check-run').click();
  await expect(page.locator('[data-check="speed"]')).toBeVisible(DONE);
  await expect(page.getByTestId('check-run')).toBeEnabled(DONE);
}

test('six checks run on the Arabic demo app, and the page says where each one works', async ({ page }) => {
  const errors = watchErrors(page);
  await openLab(page, 'ar');
  await page.getByTestId('nav-checks').click();
  await expect(page.getByTestId('checks-empty')).toBeVisible();
  await checkAll(page);
  await expect(page.locator('[data-check]')).toHaveCount(6);
  for (const kind of ['accessibility', 'console', 'links', 'arabic', 'ui']) await expect(page.locator(`[data-check="${kind}"]`), kind).toHaveAttribute('data-result', 'passed');
  await page.getByTestId('check-places').locator('summary').click();
  await expect(page.locator('tr[data-kind="visual"] td').nth(0)).toHaveText('لا');
  await expect(page.locator('tr[data-kind="visual"] td').nth(1)).toHaveText('يشتغل');
  for (const cell of await page.locator('tr[data-kind] td:nth-child(4)').all()) await expect(cell).toHaveText('لا');
  await expect(page.getByTestId('check-kind-visual')).toHaveCount(0);
  await noSideScroll(page);
  expect(errors).toEqual([]);
});

test('a page with faults put in it fails, becomes a bug report, and shows in the report', async ({ page }) => {
  // The demo page is swapped for one with faults. The checks must see them by themselves.
  await page.route('**/demo/shop/*', (route) =>
    route.fulfill({
      contentType: 'text/html; charset=utf-8',
      body: '<!doctype html><html lang="ar"><head><meta charset="utf-8"><title>x</title></head><body><div id="app"></div><script type="module">document.getElementById("app").innerHTML = \'<h1>متجر الشاي العربي الأصيل</h1><p style="letter-spacing:3px">عندنا أنواع كثيرة من الشاي والقهوة</p><p>undefined</p><button></button><div style="width:3000px">عرض</div><a href="/qa-platform/nowhere.html">عروض</a>\'; throw new Error("cart is broken");</script></body></html>',
    }),
  );
  // The preview server answers every address with the first page; the real host says 404.
  await page.route('**/nowhere.html', (route) => route.fulfill({ status: 404, body: 'no' }));
  await openLab(page, 'en');
  await page.goto('./#/checks');
  await page.getByTestId('check-run').click();
  await expect(page.locator('[data-check="arabic"]')).toBeVisible(DONE);
  for (const [kind, code] of [['ui', 'ui-sideways'], ['ui', 'ui-raw-text'], ['accessibility', 'a11y-rule'], ['console', 'console-error'], ['links', 'link-gone'], ['arabic', 'ar-page-direction'], ['arabic', 'ar-spaced']] as const) {
    const card = page.locator(`[data-check="${kind}"]`);
    await expect(card, kind).toHaveAttribute('data-result', 'failed');
    await expect(card.locator(`[data-code="${code}"]`).first(), code).toBeVisible();
  }
  await expect(page.locator('[data-check="console"]')).toContainText('cart is broken');
  await page.locator('[data-check="console"]').getByTestId('check-file').click();
  await expect(page.getByTestId('checks-status')).toHaveText('Added to the issues.');
  await page.goto('./#/report');
  await expect(page.getByTestId('report-bugs')).toContainText('Hidden errors: The page logged an error');
  await expect(page.getByTestId('report-release')).toHaveAttribute('data-release', 'no');
  await page.goto('./#/');
  await page.getByTestId('tab-issues').click();
  await expect(page.locator('[data-issue="page-check"]')).toContainText('cart is broken');
});

test('the report: honest when empty, counted when there are runs, printable, and without a password', async ({ page }) => {
  const errors = watchErrors(page);
  await openLab(page, 'ar');
  await page.goto('./#/report');
  for (const id of ['report-no-bugs', 'report-no-features', 'report-no-runs', 'report-no-checks']) await expect(page.getByTestId(id)).toBeVisible();
  await expect(page.getByTestId('report-release')).toHaveAttribute('data-release', 'no-evidence');
  // On paper the sentence keeps the name of the page it points to.
  await page.emulateMedia({ media: 'print' });
  await expect(page.getByTestId('report-no-features').locator('a')).toBeVisible();
  await page.emulateMedia({ media: 'screen' });

  // Work with a password in a title, covered requirements, and runs on two days.
  const now = Date.now();
  const run = (days: number, result: string) => ({ at: now - days * 86_400_000, result, reason: result === 'passed' ? 'all-checks-held' : 'check-failed', cause: null, attempts: 1 });
  const step = [{ id: 's1', kind: 'expectVisible', source: 'x', text: 'x' }];
  const history = [run(2, 'passed'), run(2, 'passed'), run(1, 'failed'), run(1, 'passed'), run(0, 'passed')];
  const work = {
    version: 2, glossary: [], issues: [], scenarios: {}, sessions: [], cases: [],
    features: [{ id: 'f1', appId: 'dukkan', name: 'السلة', requirements: [{ id: 'r1', ref: 'REQ-1', text: 'المجموع صحيح' }, { id: 'r2', ref: '', text: 'الكوبون المنتهي مرفوض' }] }],
    tests: [{ id: 't1', title: 'Type "demo1234" in "Password"', locale: 'en', appId: 'dukkan', type: 'automation', createdAt: 1, featureId: 'f1', requirementIds: ['r1'], history, lastRun: history.at(-1), test: { id: 't1', title: 'Type "demo1234" in "Password"', locale: 'en', appId: 'dukkan', startPath: 'demo/shop/#/', source: 'x', steps: step } }],
  };
  await page.evaluate((value) => window.localStorage.setItem('qa-platform:workspace', value), JSON.stringify(work));
  await page.reload();
  await expect(page.getByTestId('report-cover-counts')).toContainText('1 من 2');
  await expect(page.getByTestId('report-cover').locator('[data-cover="nothing"]')).toHaveCount(1);
  await expect(page.getByTestId('report-trend').locator('tbody tr')).toHaveCount(3);
  await expect(page.getByTestId('report-few-runs')).toHaveCount(0);
  await expect(page.locator('[data-steady="changes"]')).toContainText('2');
  expect(await page.getByTestId('report').innerText()).not.toContain('demo1234');
  await noSideScroll(page);

  await page.emulateMedia({ media: 'print' });
  await expect(page.getByTestId('report-print')).toBeHidden();
  await expect(page.locator('nav')).toBeHidden();
  await expect(page.getByTestId('report-cover')).toBeVisible();
  expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe('rgb(255, 255, 255)');
  expect(errors).toEqual([]);
});
