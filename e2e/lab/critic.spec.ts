import { expect, test, type Page } from '@playwright/test';
import { openLab, watchErrors } from './helpers';

/** "Check the requirements" on the By hand page: exact words, one question, and no change without the person. */

const noSideScroll = async (page: Page): Promise<void> => expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
const TEXT = {
  en: '1. The results page loads quickly.\n2. The session expires after 15 minutes.\n3. The session expires after 30 minutes.\n4. The page title is "Results".',
  ar: '1. تفتح صفحة النتائج بسرعة.\n2. تنتهي الجلسة بعد 15 دقيقة.\n3. تنتهي الجلسة بعد 30 دقيقة.\n4. عنوان الصفحة هو "النتائج".',
} as const;
const GOOD = { en: 'The results page loads within 2 seconds.', ar: 'تفتح صفحة النتائج خلال ثانيتين.' } as const;
const NONE = { en: 'does not mean that the requirements are good', ar: 'ما يعني إن المتطلبات كويسة' } as const;

async function openCritic(page: Page, locale: 'en' | 'ar'): Promise<void> {
  await openLab(page, locale);
  await page.getByTestId('nav-manual').click();
  await page.getByTestId('critic').locator('summary').first().click();
}

for (const locale of ['en', 'ar'] as const) {
  test(`${locale}: pasted lines, a wording that waits for a value, and an empty answer that promises nothing`, async ({ page }) => {
    const errors = watchErrors(page);
    await openCritic(page, locale);
    await page.getByTestId('critic-run').click();
    await expect(page.getByTestId('critic-empty')).toBeVisible();
    await page.getByTestId('critic-text').fill(TEXT[locale]);
    await page.getByTestId('critic-run').click();
    await expect(page.getByTestId('critic-counts')).toBeFocused();
    const findings = page.getByTestId('critic-finding');
    await expect(findings).toHaveCount(2);
    const conflict = page.locator('[data-kind="conflict"]');
    await expect(conflict.locator('mark')).toHaveText(locale === 'en' ? ['15 minutes', '30 minutes'] : ['15 دقيقة', '30 دقيقة']);
    await noSideScroll(page);

    // The proposed wording has an open place, and an open place cannot be accepted.
    const vague = page.locator('[data-rule="vague-quality"], [data-rule="vague-time"]');
    const wording = vague.getByTestId('critic-wording');
    await expect(wording).toHaveValue(/___/);
    await expect(vague.getByTestId('critic-accept')).toBeDisabled();
    await expect(page.getByTestId('critic-text')).toHaveValue(TEXT[locale]);
    await wording.fill(GOOD[locale]);
    await vague.getByTestId('critic-accept').click();
    await expect(page.getByTestId('critic-text')).toHaveValue(TEXT[locale].replace(/^1\. .*$/m, `1. ${GOOD[locale]}`));
    await expect(findings).toHaveCount(1);

    // Another language keeps the text; other words take the old answer away.
    await page.getByTestId('critic-text').fill(TEXT[locale].split('\n')[3] ?? '');
    await expect(findings).toHaveCount(0);
    await expect(page.getByTestId('critic-counts')).toHaveCount(0);
    await page.getByTestId('critic-run').click();
    await expect(page.getByTestId('critic-counts')).toContainText(NONE[locale]);
    await expect(page.getByTestId('critic-limits')).toHaveAttribute('open', '');
    expect(errors).toEqual([]);
  });
}

test('kept requirements: read across features, changed only when accepted, by keyboard, and shown in the report', async ({ page }) => {
  const errors = watchErrors(page);
  await openLab(page, 'en');
  await page.getByTestId('nav-manual').click();
  await page.getByTestId('features').locator('summary').first().click();
  for (const [name, lines] of [['Session', 'REQ-1: The session expires after 15 minutes.'], ['Safety', 'REQ-2: The session expires after 30 minutes.\nREQ-3: The page title is "Account".']] as const) {
    const form = page.getByTestId('feature-new');
    await form.getByTestId('feature-name').fill(name);
    await form.getByTestId('requirement-lines').fill(lines);
    await form.getByTestId('feature-save').click();
  }
  await page.getByTestId('critic').locator('summary').first().click();
  await page.getByTestId('critic-source-kept').check();
  await page.getByTestId('critic-run').focus();
  await page.keyboard.press('Enter');
  const finding = page.getByTestId('critic-finding');
  await expect(finding).toHaveCount(1);
  await expect(finding).toContainText('Session \u00B7 REQ-1');
  await expect(finding).toContainText('Safety \u00B7 REQ-2');
  await page.getByTestId('nav-report').click();
  await expect(page.getByTestId('report-critic')).toHaveAttribute('data-findings', '1');
  await expect(page.getByTestId('report-critic-list')).toContainText('"15 minutes" / "30 minutes"');
  await noSideScroll(page);

  await page.getByTestId('nav-manual').click();
  await expect(finding).toHaveCount(1);
  await finding.locator('.critic-edit summary').focus();
  await page.keyboard.press('Enter');
  const second = finding.getByTestId('critic-wording').nth(1);
  await second.fill('The session expires after 15 minutes, also on a phone.');
  await second.press('Tab');
  await page.keyboard.press('Enter');
  await expect(finding).toHaveCount(0);
  await expect(page.getByTestId('critic-counts')).toBeFocused();
  // The number of the requirement and the others stay, and the form below shows the new words.
  await expect(page.getByTestId('requirement-text')).toHaveCount(3);
  const values = await page.getByTestId('requirement-text').evaluateAll((all) => all.map((one) => (one as HTMLInputElement).value));
  expect(values).toEqual(['REQ-1: The session expires after 15 minutes.', 'REQ-2: The session expires after 15 minutes, also on a phone.', 'REQ-3: The page title is "Account".']);
  await page.reload();
  await page.getByTestId('nav-report').click();
  await expect(page.getByTestId('report-critic')).toHaveAttribute('data-findings', '0');
  await page.getByTestId('nav-quality').click();
  await expect(page.getByTestId('quality-critic').locator('tr[data-row]')).not.toHaveCount(0);
  await noSideScroll(page);
  expect(errors).toEqual([]);
});
