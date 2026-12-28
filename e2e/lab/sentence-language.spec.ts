import { expect, test, type Page } from '@playwright/test';
import { openLab, say, VERDICT_WAIT } from './helpers';

/** The language of the sentence decides which side of the demo app is opened, not the language of the interface. */

const SAID = {
  en: 'Click "Add to cart: Saffron" and check that "Added to cart" is visible',
  ar: 'اضغط "أضف للسلة: زعفران" وتحقق أن "تمت الإضافة للسلة" ظاهر',
} as const;
const localesKept = (page: Page): Promise<string[]> => page.evaluate(() => (JSON.parse(localStorage.getItem('qa-platform:workspace') ?? '{}') as { tests?: Array<{ locale: string }> }).tests?.map((one) => one.locale) ?? []);

for (const [ui, written] of [['en', 'ar'], ['ar', 'en']] as const) {
  test(`a sentence in ${written} opens the ${written} demo app although the interface is in ${ui}, and it is saved so`, async ({ page }) => {
    await openLab(page, ui);
    await say(page, SAID[written]);
    await expect(page.getByTestId('verdict')).toHaveAttribute('data-result', 'passed', VERDICT_WAIT);
    await expect(page.getByTestId('sentence-language')).toBeVisible();
    await expect(page.frameLocator('[data-testid="app-frame"]').locator('html')).toHaveAttribute('lang', written);
    await page.getByTestId('save-test').click();
    expect(await localesKept(page)).toEqual([written]);
    // A saved test keeps its language, whatever the interface is in.
    await page.getByTestId('nav-library').click();
    await page.getByTestId('library-run').click();
    await expect(page.getByTestId('verdict')).toHaveCount(2, VERDICT_WAIT);
    await expect(page.getByTestId('verdict').last()).toHaveAttribute('data-result', 'passed');
    // A sentence in the language of the interface needs no such note.
    await say(page, SAID[ui]);
    await expect(page.getByTestId('verdict')).toHaveCount(3, VERDICT_WAIT);
    await expect(page.getByTestId('verdict').last()).toHaveAttribute('data-result', 'passed');
    await expect(page.getByTestId('sentence-language')).toHaveCount(1);
  });

  test(`a question about a sentence in ${written} is answered in ${written} although the interface is in ${ui}`, async ({ page }) => {
    await openLab(page, ui);
    await say(page, written === 'ar' ? 'شيك على الشحن المجاني' : 'Check the free shipping');
    const closest = page.getByTestId('closest').locator('button');
    await expect(closest.first()).toContainText(written === 'ar' ? /[\u0600-\u06FF]/ : /"[A-Za-z]/);
    await closest.first().click();
    await expect(page.getByTestId('verdict')).toHaveCount(1, VERDICT_WAIT);
    await expect(page.frameLocator('[data-testid="app-frame"]').locator('html')).toHaveAttribute('lang', written);
  });
}
