import { expect, test } from '@playwright/test';
import { ruleProblems } from '../lab/helpers';

/** The pages only the local app has, or shows differently. The others are checked in e2e/lab/a11y.spec.ts. */
for (const [locale, theme] of [['en', 'dark'], ['ar', 'light'], ['en', 'light'], ['ar', 'dark']] as const) {
  test(`the settings, the Lab and the Library keep WCAG 2.2 AA by the automatic rules (${locale}, ${theme})`, async ({ page }) => {
    await page.addInitScript(
      ([l, th]) => {
        if (window.top !== window) return;
        localStorage.setItem('qa-platform:locale', l ?? '');
        localStorage.setItem('qa-platform:theme', th ?? '');
      },
      [locale, theme],
    );
    for (const name of ['settings', '', 'library']) {
      await page.goto(`./#/${name}`);
      await page.reload();
      await expect(page.locator('main h1:visible').first()).toBeVisible();
      await page.waitForLoadState('networkidle');
      expect((await ruleProblems(page)).map((one) => `${name || 'lab'} ${one.id}: ${one.nodes.join(' || ')}`)).toEqual([]);
    }
  });
}
