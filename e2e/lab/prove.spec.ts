import { expect, test, type Page } from '@playwright/test';
import { openLab, say, VERDICT_WAIT, watchErrors } from './helpers';

/** "Prove it can fail" on the public site: a strong test, a weak one, and one that proves nothing, in both languages. */

const SAID = {
  en: { strong: 'Click "Add to cart: Saffron" and check that "Added to cart" is visible', weak: 'Click "Add to cart: Saffron" and check that "Saffron" is visible', none: 'Open the cart and check that "Free gold" is visible', silent: 'This check noticed nothing', advice: 'appears only after this step', why: 'did not pass just now' },
  ar: { strong: 'اضغط "أضف للسلة: زعفران" وتحقق أن "تمت الإضافة للسلة" ظاهر', weak: 'اضغط "أضف للسلة: زعفران" وتحقق أن "زعفران" ظاهر', none: 'افتح السلة وتحقق أن "ذهب مجاني" ظاهر', silent: 'هذا التحقق ما لاحظ شيء', advice: 'ما يظهر إلا بعد هذي الخطوة', why: 'ما نجح الحين' },
} as const;

const saved = (page: Page): Promise<string> => page.evaluate(() => JSON.stringify((JSON.parse(localStorage.getItem('qa-platform:workspace') ?? '{}') as { tests?: Array<{ history: unknown; lastRun: unknown; test: unknown }>; issues?: unknown }) ?? {}, (key, value: unknown) => (key === 'proof' ? undefined : value)));

for (const locale of ['en', 'ar'] as const) {
  test(`${locale}: strong is proven, weak is called weak with what to add, and the kept runs do not change`, async ({ page }) => {
    test.setTimeout(150_000);
    const errors = watchErrors(page);
    await openLab(page, locale);
    const words = SAID[locale];
    for (const [i, text] of [words.strong, words.weak, words.none].entries()) {
      await say(page, text);
      await expect(page.getByTestId('verdict')).toHaveCount(i + 1, VERDICT_WAIT);
      await page.getByTestId('save-test').last().click();
    }
    await page.getByTestId('nav-library').click();
    const rows = page.getByTestId('library-table').locator('tbody tr');
    await expect(rows).toHaveCount(3);
    const before = await saved(page);

    await rows.nth(0).getByTestId('proof-run').click();
    // While it runs, the page under test is on the screen and nothing else on the page can be pressed.
    await expect(page.getByTestId('proof-stage')).toBeVisible();
    await expect(page.getByTestId('library-run').first()).toBeDisabled();
    const answer = page.getByTestId('proof-answer');
    await expect(answer).toHaveAttribute('data-proof', 'proven', VERDICT_WAIT);
    await expect(answer.locator('h2')).toBeFocused();
    await expect(page.getByTestId('proof-advice')).toHaveCount(0);

    await rows.nth(1).getByTestId('proof-run').click();
    await expect(answer).toHaveAttribute('data-proof', 'weak', VERDICT_WAIT);
    await expect(answer).toContainText(words.silent);
    await expect(page.getByTestId('proof-advice')).toContainText(words.advice);

    await rows.nth(2).getByTestId('proof-run').click();
    await expect(answer).toHaveAttribute('data-proof', 'not-proven', VERDICT_WAIT);
    await expect(answer).toContainText(words.why);
    await expect(page.getByTestId('proof-fault')).toHaveCount(0);

    expect(await saved(page)).toBe(before);
    await page.reload();
    for (const [i, is] of ['proven', 'weak', 'not-proven'].entries()) await expect(rows.nth(i).locator('[data-proof]')).toHaveAttribute('data-proof', is);
    // By keyboard: the answer opens again, takes the focus, and gives it back when it is closed.
    await rows.nth(1).getByTestId('proof-why').press('Enter');
    await expect(answer.locator('h2')).toBeFocused();
    // "Run" is on the screen, not behind the edge of a table that must be pushed sideways.
    expect(await page.locator('.table-wrap', { has: page.getByTestId('library-table') }).evaluate((box) => box.scrollWidth - box.clientWidth)).toBeLessThanOrEqual(1);
    await answer.locator('button').press('Enter');
    await expect(rows.nth(1).getByTestId('proof-why')).toBeFocused();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
    expect(errors).toEqual([]);
  });
}

test('it can be stopped at once, and nothing is kept', async ({ page }) => {
  await openLab(page, 'en');
  await say(page, SAID.en.strong);
  await expect(page.getByTestId('verdict')).toHaveCount(1, VERDICT_WAIT);
  await page.getByTestId('save-test').last().click();
  await page.getByTestId('nav-library').click();
  await page.getByTestId('proof-run').click();
  await page.getByTestId('proof-stop').click();
  await expect(page.getByTestId('proof-status')).toContainText('Stopped');
  await expect(page.locator('tr [data-proof]')).toHaveAttribute('data-proof', 'none');
  await expect(page.getByTestId('library-run')).toBeEnabled();
});

test('the Quality page shows how often its answer was right, with the number of tests, wrong ones included', async ({ page }) => {
  await openLab(page, 'ar');
  await page.goto('./#/quality');
  const rows = page.getByTestId('quality-proof').locator('tbody tr');
  await expect(rows).toHaveCount(3);
  for (const [known, cases] of [['proven', '20'], ['weak', '20'], ['not-proven', '8']] as const) await expect(page.locator(`tr[data-known="${known}"] td`).first()).toHaveText(cases);
});
