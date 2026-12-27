import { expect, test, type Page } from '@playwright/test';
import { noSideScroll, openLab, watchErrors } from './helpers';

/** The release advisor on Home and in the Report: not tested first, never a guess about the version, and a link from every reason to its evidence. */

const DAY = 86_400_000;
const step = [{ id: 's1', kind: 'expectVisible', source: 'x', text: 'x' }];
/** The mark of the steps above, as a run keeps it. Read from a real save, because the page works it out itself. */
async function open(page: Page, make: (now: number, mark: string) => Record<string, unknown>): Promise<void> {
  const { stepsMark } = await import('@qa/proof');
  const saved = make(Date.now(), stepsMark({ id: 't1', title: 'T', locale: 'en', appId: 'dukkan', startPath: 'demo/shop/#/', source: 'x', steps: step as never }));
  await page.evaluate((value) => window.localStorage.setItem('qa-platform:workspace', value), JSON.stringify({ version: 2, glossary: [], issues: [], scenarios: {}, sessions: [], cases: [], features: [], ...saved }));
  await page.reload();
}
const saved = (id: string, run: Record<string, unknown> | null): Record<string, unknown> => ({ id, title: `Cart ${id}`, locale: 'en', appId: 'dukkan', type: 'automation', createdAt: 1, history: run ? [run] : [], ...(run ? { lastRun: run } : {}), test: { id, title: `Cart ${id}`, locale: 'en', appId: 'dukkan', startPath: 'demo/shop/#/', source: 'x', steps: step } });
const run = (at: number, result: string, steps: string): Record<string, unknown> => ({ at, result, reason: result === 'passed' ? 'all-checks-held' : 'check-failed', cause: null, attempts: 1, steps });

for (const locale of ['en', 'ar'] as const) {
  test(`release advice (${locale}): needs review until a version is named and tested, then go, and each reason leads to its evidence`, async ({ page }) => {
    const errors = watchErrors(page);
    await openLab(page, locale);
    await page.goto('./#/home');
    const advice = page.getByTestId('home-release');
    await expect(advice).toHaveAttribute('data-release', 'needs-review');
    // The first thing in it is what was not tested, before the answer.
    await expect(advice.locator('h3').first()).toHaveText(locale === 'ar' ? 'اللي ما انختبر' : 'Not tested');
    expect(await advice.evaluate((box) => [...box.querySelectorAll('[data-testid="advice-untested"], [data-testid="advice-answer"]')].map((node) => node.getAttribute('data-testid')))).toEqual(['advice-untested', 'advice-answer']);
    await expect(advice.locator('[data-reason="nothing-saved"]')).toBeVisible();

    await open(page, (now, mark) => ({ tests: [saved('t1', run(now - DAY, 'passed', mark)), saved('t2', null)], issues: [{ id: 'i1', fingerprint: 'f', kind: 'finding', appId: 'dukkan', locale, what: { code: 'finding-raw-text', params: { detail: 'NaN' } }, steps: ['a'], evidence: ['b'], basis: 'general', severity: 'high', testIds: [], count: 1, firstSeen: 1, lastSeen: 2, status: 'open' }] }));
    await expect(advice).toHaveAttribute('data-release', 'no-go');
    await expect(advice.locator('[data-reason="version-unknown"]')).toBeVisible();
    await expect(page.getByTestId('advice-decides')).toBeVisible();
    // By keyboard: the reason leads to the row it speaks of.
    await advice.locator('[data-reason="never-run"] a').press('Enter');
    await expect(page.locator('[data-ref="test:t2"]')).toBeFocused();
    await page.goBack();
    await advice.locator('[data-reason="issue-open"] a').press('Enter');
    await expect(page.locator('[data-ref="issue:i1"]')).toBeFocused();
    await noSideScroll(page);

    await page.goto('./#/report');
    const report = page.getByTestId('report-release');
    await expect(report).toHaveAttribute('data-release', 'no-go');
    await open(page, (now, mark) => ({ tests: [saved('t1', run(now - 1000, 'passed', mark))], versions: { dukkan: [{ name: '2.4', at: now - DAY }] } }));
    await expect(report).toHaveAttribute('data-release', 'go');
    await expect(page.getByTestId('advice-version')).toContainText('2.4');
    // A new version is installed: what ran before it no longer counts.
    await page.getByTestId('version-name').fill('2.5');
    await page.getByTestId('version-name').press('Enter');
    await expect(report).toHaveAttribute('data-release', 'needs-review');
    await expect(report.locator('[data-reason="other-version"]')).toContainText('2.5');
    await page.reload();
    await expect(report.locator('[data-reason="other-version"]')).toContainText('2.5');
    await noSideScroll(page);
    expect(errors).toEqual([]);
  });
}
