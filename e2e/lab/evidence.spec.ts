import { expect, test } from '@playwright/test';
import { openLab, say, VERDICT_WAIT, watchErrors } from './helpers';

const WORDS = {
  en: { say: 'Open the cart and check that "Your cart is empty" is visible', seen: 'Your cart is empty', changed: 'Not run since its steps changed' },
  ar: { say: 'افتح السلة وتأكد إن "سلتك فارغة" ظاهر', seen: 'سلتك فارغة', changed: 'ما اشتغل من بعد ما تغيّرت خطواته' },
} as const;

for (const locale of ['en', 'ar'] as const) {
  test(`a saved test that was edited does not get the pass of the sentence it was made from (${locale})`, async ({ page }) => {
    const errors = watchErrors(page);
    const words = WORDS[locale];
    await openLab(page, locale);
    await say(page, words.say);
    await expect(page.getByTestId('verdict')).toHaveAttribute('data-result', 'passed', VERDICT_WAIT);
    await page.getByTestId('save-test').click();
    await expect(page.getByTestId('saved')).toBeVisible();

    // The saved test now asks for something the page does not show: it fails, and that is its result.
    await page.getByTestId('tab-code').click();
    const code = page.getByTestId('generated-code');
    await code.fill((await code.inputValue()).replaceAll(words.seen, 'Nobody shows 999'));
    await page.getByTestId('code-check').click();
    await page.getByTestId('proposal-apply').click();
    await expect(page.getByTestId('verdict').last()).toHaveAttribute('data-result', 'failed', VERDICT_WAIT);

    // The first sentence again: it passes, and says nothing about the edited test.
    await say(page, words.say);
    await expect(page.getByTestId('verdict')).toHaveCount(3, VERDICT_WAIT);
    await expect(page.getByTestId('verdict').last()).toHaveAttribute('data-result', 'passed', VERDICT_WAIT);
    await expect(page.getByTestId('verdict').last().getByTestId('other-steps')).toBeVisible();
    await page.getByTestId('nav-library').click();
    const row = page.locator('tr[data-test]');
    await expect(row).toHaveCount(1);
    await expect(row.locator('[data-result]').first()).toHaveAttribute('data-result', 'failed');
    expect(errors).toEqual([]);
  });

  test(`a pass from before the steps changed is not shown as one (${locale})`, async ({ page }) => {
    const words = WORDS[locale];
    await openLab(page, locale);
    await say(page, words.say);
    await expect(page.getByTestId('verdict')).toHaveAttribute('data-result', 'passed', VERDICT_WAIT);
    await page.getByTestId('save-test').click();
    await expect(page.getByTestId('saved')).toBeVisible();
    // The same work, with one step changed since the run.
    await page.addInitScript((seen) => {
      if (window.top !== window) return;
      for (const key of Object.keys(window.localStorage)) {
        const text = window.localStorage.getItem(key) ?? '';
        if (text.includes('"steps":[')) window.localStorage.setItem(key, text.replaceAll(`"text":"${seen}"`, '"text":"999"'));
      }
    }, words.seen);
    await page.reload();
    await page.getByTestId('nav-library').click();
    await expect(page.locator('tr[data-test] [data-result]').first()).toHaveText(words.changed);
    await page.getByTestId('nav-home').click();
    await expect(page.getByTestId('home-release')).toHaveAttribute('data-release', 'needs-review');
    await expect(page.locator('[data-reason="steps-changed"]')).toBeVisible();
    await expect(page.locator('main')).toContainText(locale === 'en' ? 'have not run since their steps changed' : 'اختبار محفوظ ما اشتغل من بعد');
  });
}
