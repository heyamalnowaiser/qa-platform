import { expect, test, type Page } from '@playwright/test';
import { openLab, say, VERDICT_WAIT, watchErrors } from './helpers';

/** The Trust Score on screen: no number from too little, never without its reasons, and the same in the Library and the Report. */

const noSideScroll = async (page: Page): Promise<void> => expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);

for (const [locale, sentence, notEnough] of [['en', 'Click "Add to cart: Saffron" and check that "Added to cart" is visible', 'Not enough data'], ['ar', 'اضغط "أضف للسلة: زعفران" وتحقق أن "تمت الإضافة للسلة" ظاهر', 'البيانات ما تكفي']] as const) {
  test(`${locale}: a score only after five runs, below the ceiling until it is proven`, async ({ page }) => {
    test.setTimeout(180_000);
    const errors = watchErrors(page);
    await openLab(page, locale);
    await say(page, sentence);
    await expect(page.getByTestId('verdict').last()).toHaveAttribute('data-result', 'passed', VERDICT_WAIT);
    await page.getByTestId('save-test').last().click();
    await page.getByTestId('nav-library').click();
    const trust = page.getByTestId('library-table').getByTestId('trust');
    await expect(trust).toHaveAttribute('data-trust', 'not-enough');
    await expect(trust).toContainText(notEnough);
    await expect(trust).toHaveAttribute('data-score', '');

    for (let n = 2; n <= 6; n++) {
      await page.getByTestId('library-run').first().click();
      await expect(page.getByTestId('verdict')).toHaveCount(n, VERDICT_WAIT);
      await page.getByTestId('nav-library').click();
    }
    await expect(trust).toHaveAttribute('data-trust', 'medium');
    const before = Number(await trust.getAttribute('data-score'));
    expect(before).toBeLessThan(70);
    // The keyboard opens the reasons: four parts, each in words.
    await trust.locator('summary').press('Enter');
    await expect(trust.locator('[data-part]')).toHaveCount(4);
    await noSideScroll(page);

    await page.getByTestId('proof-run').click();
    await expect(page.getByTestId('proof-answer')).toHaveAttribute('data-proof', 'proven', VERDICT_WAIT);
    await expect(trust).toHaveAttribute('data-trust', 'high');
    const score = await trust.getAttribute('data-score');
    await page.getByTestId('nav-report').click();
    await expect(page.getByTestId('report').getByTestId('trust')).toHaveAttribute('data-score', score ?? '');
    await expect(page.getByTestId('report').locator('[data-part]')).toHaveCount(4);
    await noSideScroll(page);
    expect(errors).toEqual([]);
  });

  test(`${locale}: the report leads from the reason to the failed test itself`, async ({ page }) => {
    const errors = watchErrors(page);
    await openLab(page, locale, 'bugs=B1');
    await page.evaluate((lang) => {
      const steps = [{ id: 's1', kind: 'expectVisible', source: '', text: 'nowhere at all' }];
      localStorage.setItem('qa-platform:workspace', JSON.stringify({ version: 2, tests: [{ id: 'a', title: 'A', locale: lang, appId: 'dukkan', type: 'automation', createdAt: 1, test: { id: 'a', title: 'A', locale: lang, appId: 'dukkan', startPath: '', source: '', steps }, lastRun: { at: 5, result: 'failed', cause: 'product-bug', reason: 'check-failed', attempts: 2 }, history: [{ at: 5, result: 'failed', cause: 'product-bug', reason: 'check-failed', attempts: 2 }] }] }));
    }, locale);
    await page.goto('./#/report');
    await page.reload();
    await expect(page.getByTestId('report-release')).toHaveAttribute('data-release', 'no-go');
    await expect(page.getByTestId('report-failed-tests')).toContainText('A');
    // Work from an earlier version opens; its runs do not say which steps ran, so they give no score.
    await expect(page.getByTestId('trust')).toHaveAttribute('data-trust', 'not-enough');
    // The report once named a section that only Home has. A reason now links to its evidence: the link has to arrive at that very row.
    const link = page.getByTestId('report-release').locator('[data-reason="test-failed"] a');
    await expect(link).toHaveAttribute('data-evidence', 'test:a');
    await link.click();
    await expect(page.getByTestId('library-table').locator('tbody tr')).toBeFocused();
    expect(errors).toEqual([]);
  });
}
