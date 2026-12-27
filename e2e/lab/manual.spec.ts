import { readFileSync } from 'node:fs';
import { expect, test, type Download, type Page } from '@playwright/test';
import readXlsxFile from 'read-excel-file/node';
import { openLab, say, VERDICT_WAIT, watchErrors } from './helpers';

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');

/** Everything folded is opened first: what is folded away can be too wide as well. */
async function noSideScroll(page: Page): Promise<void> {
  const over = await page.evaluate(() => {
    const opened = [...document.querySelectorAll('details:not([open])')] as HTMLDetailsElement[];
    for (const d of opened) d.open = true;
    const wide = document.documentElement.scrollWidth - document.documentElement.clientWidth;
    for (const d of opened) d.open = false;
    return wide;
  });
  expect(over).toBeLessThanOrEqual(0);
}

async function writeCase(page: Page, title: string, steps: Array<[string, string]>): Promise<void> {
  await page.getByTestId('manual-new-case').click();
  await page.getByTestId('case-title').fill(title);
  for (const [i, [action, expected]] of steps.entries()) {
    if (i > 0) await page.getByTestId('case-add-step').click();
    await page.getByTestId('case-action').nth(i).fill(action);
    await page.getByTestId('case-expected').nth(i).fill(expected);
  }
}

async function bytes(download: Download): Promise<Buffer> {
  return readFileSync(await download.path());
}

test('a case is written, tested by hand with a pause and a reload, and its bug and files hold up (Arabic)', async ({ page }) => {
  const errors = watchErrors(page);
  await openLab(page, 'ar');
  await page.goto('./#/manual');
  await expect(page.getByTestId('manual-empty')).toBeVisible();
  await noSideScroll(page);

  // A feature with two requirements, one with its own number.
  await page.getByTestId('features').locator('summary').first().click();
  await page.getByTestId('feature-new').getByTestId('feature-name').fill('سلة التسوق');
  await page.getByTestId('feature-new').getByTestId('requirement-lines').fill('REQ-1: المجموع يساوي مجموع المنتجات\nالكمية تتغير من السلة');
  await page.getByTestId('feature-new').getByTestId('feature-save').click();
  await expect(page.getByTestId('feature')).toHaveCount(1);

  // A case with no steps is refused with a reason; then it is completed and saved.
  await writeCase(page, '=مجموع السلة', [['', '']]);
  await page.getByTestId('case-save').click();
  await expect(page.getByTestId('case-problem')).toBeVisible();
  await page.getByTestId('case-action').first().fill('افتحي السلة');
  await page.getByTestId('case-expected').first().fill('تظهر المنتجات');
  await page.getByTestId('case-add-step').click();
  await page.getByTestId('case-action').nth(1).fill('سجلي الدخول بكلمة المرور demo1234');
  await page.getByTestId('case-expected').nth(1).fill('المجموع صحيح');
  await page.getByTestId('cover-feature').selectOption({ label: 'سلة التسوق' });
  await page.getByTestId('cover-requirement').first().check();
  await noSideScroll(page);
  await page.getByTestId('case-save').click();
  await expect(page.getByTestId('manual-case')).toHaveCount(1);
  await expect(page.getByTestId('manual-case')).toContainText('REQ-1');

  // First step passes; then the page is closed in the middle of the second.
  await page.getByTestId('manual-start').click();
  await expect(page.getByTestId('manual-mark')).toBeVisible();
  await page.getByTestId('result-passed').click();
  await page.getByTestId('session-next').click();
  await page.getByTestId('session-note').fill('المجموع 25 بدل 30');
  await noSideScroll(page);
  await page.reload();
  await page.getByTestId('manual-continue').click();
  await expect(page.getByTestId('session-action')).toContainText('سجلي الدخول');
  await expect(page.getByTestId('session-note')).toHaveValue('المجموع 25 بدل 30');

  // It fails, with a picture and a bug.
  await page.getByTestId('result-failed').click();
  await page.getByTestId('session-picture').setInputFiles({ name: 'note.png', mimeType: 'image/png', buffer: Buffer.from('not a picture') });
  await expect(page.getByTestId('picture-problem')).toBeVisible();
  await page.getByTestId('session-picture').setInputFiles({ name: 'shot.png', mimeType: 'image/png', buffer: PNG });
  await expect(page.getByTestId('manual-picture')).toHaveAttribute('src', /^data:image\/jpeg/);
  await page.getByTestId('manual-bug-open').click();
  await page.getByTestId('manual-bug-severity').selectOption('high');
  await page.getByTestId('manual-bug-save').click();
  await expect(page.getByTestId('manual-bug-filed')).toBeVisible();
  await page.getByTestId('session-finish').click();
  await expect(page.getByTestId('manual-case').locator('[data-result="failed"]')).toBeVisible();
  await expect(page.getByTestId('manual-case')).toContainText('يدوي: حكم شخص');

  // The same step fails again: the bug is recognised and counted, not written twice.
  await page.getByTestId('manual-start').click();
  await page.getByTestId('session-next').click();
  await page.getByTestId('result-failed').click();
  await page.getByTestId('manual-bug-open').click();
  await page.getByTestId('manual-bug-same').click();
  await page.getByTestId('session-finish').click();
  await page.getByTestId('session-finish-yes').click();
  await page.goto('./#/');
  await page.getByRole('tab', { name: /المشاكل/ }).click();
  const issue = page.locator('[data-issue="manual"]');
  await expect(issue).toHaveCount(1);
  await expect(issue).toContainText('شفناها 2 مرة');
  await expect(issue.getByTestId('issue-by-hand')).toBeVisible();
  await expect(issue.getByTestId('issue-rerun')).toHaveCount(0);
  await expect(issue.getByTestId('manual-picture')).toBeVisible();
  const [report] = await Promise.all([page.waitForEvent('download'), issue.getByTestId('bug-download').click()]);
  const text = (await bytes(report)).toString('utf8');
  expect(text).toContain('المجموع 25 بدل 30');
  expect(text).toContain('حكم شخص');
  expect(text).not.toContain('demo1234');

  // Excel, read back by another program.
  await page.goto('./#/manual');
  await page.getByTestId('export-box').locator('summary').click();
  const [file] = await Promise.all([page.waitForEvent('download'), page.getByTestId('export-file').click()]);
  expect(file.suggestedFilename()).toMatch(/\.xlsx$/);
  const sheets = await readXlsxFile(await bytes(file));
  expect(sheets).toHaveLength(10);
  const cells = sheets.flatMap((sheet) => sheet.data.flat()).map(String);
  expect(cells).toContain("'=مجموع السلة");
  expect(cells).toContain('المجموع 25 بدل 30');
  expect(cells.join('\n')).not.toContain('demo1234');
  await page.getByTestId('export-format').selectOption('csv-excel');
  await page.getByTestId('export-table').selectOption('sessions');
  const [csv] = await Promise.all([page.waitForEvent('download'), page.getByTestId('export-file').click()]);
  const raw = await bytes(csv);
  expect([...raw.subarray(0, 2)]).toEqual([0xff, 0xfe]);
  expect(raw.toString('utf16le')).toContain('شخص، يدوياً');
  await noSideScroll(page);
  expect(errors).toEqual([]);
});

test('saved work leaves without a password and comes back whole, picture included (English)', async ({ page }) => {
  const errors = watchErrors(page);
  await openLab(page, 'en');
  await say(page, 'Open the login page, type "demo@shop.test" in "Email", type "demo1234" in "Password", click "Log in", check that "Welcome, Demo" is visible');
  await expect(page.getByTestId('verdict').last()).toHaveAttribute('data-result', 'passed', VERDICT_WAIT);
  await page.getByTestId('save-test').last().click();
  await say(page, 'Open the login page, type "demo@shop.test" in "Email", type "my-own-pass-77" in "Password", click "Log in", check that "Wrong email or password" is visible');
  await expect(page.getByTestId('verdict').last()).toHaveAttribute('data-result', 'passed', VERDICT_WAIT);
  await expect(page.getByTestId('verdict')).toHaveCount(2, VERDICT_WAIT);
  await page.getByTestId('save-test').last().click();
  await page.goto('./#/manual');
  await writeCase(page, 'Look at the logo', [['Open the shop', '']]);
  await page.getByTestId('case-save').click();
  await page.getByTestId('manual-start').click();
  await page.getByTestId('result-passed').click();
  await page.getByTestId('session-picture').setInputFiles({ name: 'shot.png', mimeType: 'image/png', buffer: PNG });
  await expect(page.getByTestId('manual-picture')).toBeVisible();
  await page.getByTestId('session-finish').click();

  await page.goto('./#/library');
  const [out] = await Promise.all([page.waitForEvent('download'), page.getByTestId('library-export').click()]);
  const text = (await bytes(out)).toString('utf8');
  expect(text).not.toContain('demo1234');
  expect(text).not.toContain('my-own-pass-77');
  await expect(page.getByTestId('library-status')).toContainText('1 test(s) will ask');

  await page.getByTestId('library-reset').click();
  await page.getByTestId('library-reset-yes').click();
  await expect(page.getByTestId('library-empty')).toBeVisible();
  await page.getByTestId('library-import').setInputFiles({ name: 'work.json', mimeType: 'application/json', buffer: Buffer.from(text) });
  await expect(page.getByTestId('library-run')).toHaveCount(2);
  await page.goto('./#/manual');
  await page.getByTestId('manual-history').locator('summary').first().click();
  await page.getByTestId('manual-past').locator('summary').click();
  await expect(page.getByTestId('manual-picture')).toBeVisible();

  // The demo account works straight away; the other password is asked for, used, and not kept.
  await page.goto('./#/library');
  await page.getByTestId('library-run').first().click();
  await expect(page.getByTestId('verdict')).toHaveCount(3, VERDICT_WAIT);
  await expect(page.getByTestId('verdict').last()).toHaveAttribute('data-result', 'passed', VERDICT_WAIT);
  await page.goto('./#/library');
  await page.getByTestId('library-run').nth(1).click();
  await page.getByTestId('secret-input').fill('my-own-pass-77');
  await page.getByTestId('secret-run').click();
  await expect(page.getByTestId('verdict')).toHaveCount(4, VERDICT_WAIT);
  await expect(page.getByTestId('verdict').last()).toHaveAttribute('data-result', 'passed');
  expect(await page.evaluate(() => JSON.stringify({ ...localStorage }))).not.toContain('my-own-pass-77');
  await expect(page.locator('body')).not.toContainText('my-own-pass-77');
  expect(errors).toEqual([]);
});

test('work saved before manual testing existed still opens (Arabic)', async ({ page }) => {
  const errors = watchErrors(page);
  await page.addInitScript(() => {
    if (window.top === window && !window.localStorage.getItem('qa-platform:workspace')) window.localStorage.setItem('qa-platform:workspace', JSON.stringify({ version: 2, glossary: [], scenarios: {}, issues: [], tests: [{ id: 'old', title: 'الشعار واضح', type: 'manual', createdAt: 1, history: [], test: { id: 'old', title: 'الشعار واضح', locale: 'ar', appId: 'dukkan', startPath: 'demo/shop/?lang=ar#/', source: 'تأكدي أن الشعار واضح', steps: [] } }] }));
  });
  await openLab(page, 'ar');
  await page.goto('./#/library');
  await expect(page.getByTestId('library-table')).toContainText('الشعار واضح');
  await page.goto('./#/manual');
  await page.getByTestId('manual-make').click();
  await expect(page.getByTestId('case-title')).toHaveValue('الشعار واضح');
  await expect(page.getByTestId('case-action')).toHaveValue('تأكدي أن الشعار واضح');
  await page.getByTestId('case-save').click();
  await expect(page.getByTestId('manual-suggested')).toHaveCount(0);
  expect(errors).toEqual([]);
});
