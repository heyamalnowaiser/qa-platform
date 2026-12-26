import { expect, test } from '@playwright/test';
import { openLab, say, VERDICT_WAIT, watchErrors } from './helpers';

/** Repairs of the user's own tests: accepted is not "right", and only a person can say "wrong". */
for (const [locale, sentence, oldName, newName] of [['en', 'Log in and check that "Welcome, Demo" is visible', 'Log in', 'Sign in'], ['ar', 'سجل الدخول وتحقق أن "أهلاً بك، ديمو" ظاهر', 'دخول', 'تسجيل']] as const) {
  test(`${locale}: an accepted repair is "not reviewed" until a person speaks, and a wrong one can be undone`, async ({ page }) => {
    const errors = watchErrors(page);
    await openLab(page, locale, 'bugs=none&ui=H3');
    await say(page, sentence);
    await page.getByTestId('heal-accept').click(VERDICT_WAIT);
    await expect(page.getByTestId('verdict').last()).toHaveAttribute('data-result', 'passed', VERDICT_WAIT);
    await expect(page.locator('.heal-review')).toHaveAttribute('data-review', 'none');
    await page.getByTestId('save-test').last().click();
    await page.getByTestId('nav-report').click();
    await expect(page.getByTestId('heal-summary')).toContainText(locale === 'en' ? 'Nobody has reviewed' : 'ما أحد راجع');
    await page.getByTestId('nav-library').click();
    const box = page.getByTestId('heal-box');
    await expect(box.locator('tbody tr')).toHaveCount(1);
    await expect(box.locator('tbody')).toContainText(oldName);
    await expect(box.locator('tbody')).toContainText(newName);
    await box.getByTestId('heal-wrong').press('Enter');
    await expect(box.locator('.heal-review')).toHaveAttribute('data-review', 'wrong');
    await expect(page.getByTestId('heal-summary')).toContainText(locale === 'en' ? 'wrong 1' : 'غلط 1');
    await box.getByTestId('heal-undo').click();
    await expect(box.getByTestId('heal-undo')).toHaveCount(0);
    await page.reload();
    await expect(box.locator('.heal-review')).toHaveAttribute('data-review', 'wrong');
    expect(await page.evaluate(() => (JSON.parse(localStorage.getItem('qa-platform:workspace') ?? '{}') as { tests: Array<{ test: { steps: Array<{ target?: { name: string } }> } }> }).tests[0]?.test.steps.map((step) => step.target?.name))).toContain(oldName);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
    expect(errors).toEqual([]);
  });
}

test('the Quality page never shows heal success without the false repairs beside it', async ({ page }) => {
  const errors = watchErrors(page);
  await openLab(page, 'ar');
  await page.goto('./#/quality');
  await expect(page.locator('tr[data-measure="harmless-healed"]').getByTestId('false-heals-beside')).toContainText('الإصلاحات الغلط');
  await expect(page.locator('tr[data-held="harmless-healed"]').getByTestId('held-false-heals')).toContainText('4');
  // The first try stays on the page with its false repair, whatever was fixed afterwards.
  await expect(page.locator('tr[data-set="safety-first"] [data-false]')).toHaveAttribute('data-false', '1');
  await expect(page.getByTestId('quality-heals-hidden')).toBeVisible();
  await expect(page.getByTestId('quality-heals-accepted')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
  expect(errors).toEqual([]);
});
