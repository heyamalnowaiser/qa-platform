import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { openLab, watchErrors } from './helpers';

/** Saved work is never lost without a word: what cannot be read is kept, what does not fit is said, and two windows do not undo each other. */

const KEY = 'qa-platform:workspace';
const old = (name: string): string => readFileSync(new URL(`../../apps/web/src/testing/old-work/${name}.json`, import.meta.url), 'utf8');
const put = (page: Page, value: string): Promise<void> => page.evaluate(([key, text]) => localStorage.setItem(key ?? '', text ?? ''), [KEY, value]);
const kept = (page: Page): Promise<string> => page.evaluate((key) => localStorage.getItem(key) ?? '', KEY);
const library = async (page: Page): Promise<void> => {
  await page.goto('./#/library');
  await page.reload();
  await expect(page.getByTestId('library-export')).toBeVisible();
};
const word = async (page: Page, term: string, means: string): Promise<void> => {
  await page.getByTestId('glossary-term').fill(term);
  await page.getByTestId('glossary-value').fill(means);
  await page.getByTestId('glossary-add').click();
};
const rows = (page: Page) => page.getByTestId('library-table').locator('tbody tr');

for (const [locale, stage] of [['en', 'stage-2'], ['ar', 'stage-9']] as const) {
  test(`work saved by ${stage} opens whole (${locale})`, async ({ page }) => {
    const errors = watchErrors(page);
    await openLab(page, locale);
    await put(page, old(stage));
    await library(page);
    await expect(page.getByTestId('unread-work')).toBeHidden();
    // Three of the four tests belong to the shop, which is the app that is open.
    await expect(rows(page)).toHaveCount(3);
    await page.goto('./#/home');
    await expect(page.locator('main h1:visible')).toBeVisible();
    expect(errors).toEqual([]);
  });
}

test('work nobody can read is put aside, offered as a file, and new work is still saved', async ({ page }) => {
  await openLab(page, 'en');
  const broken = old('stage-9').slice(0, 5000);
  await put(page, broken);
  await library(page);
  await expect(page.getByTestId('unread-work')).toContainText('could not be read');
  await word(page, 'the basket', 'Cart');
  await expect(page.getByTestId('glossary-list')).toContainText('the basket');
  await library(page);
  await expect(page.getByTestId('glossary-list')).toContainText('the basket');
  const wait = page.waitForEvent('download');
  await page.getByTestId('unread-get').click();
  expect(readFileSync(await (await wait).path(), 'utf8')).toBe(broken);
  await page.getByTestId('unread-done').click();
  await expect(page.getByTestId('unread-work')).toBeHidden();
  await library(page);
  await expect(page.getByTestId('unread-work')).toBeHidden();
  await expect(page.getByTestId('glossary-list')).toContainText('the basket');
});

test('a full browser says so, and what was saved before stays as it was', async ({ page }) => {
  await openLab(page, 'en');
  // Written as the browser writes it, so that one more word really does not fit.
  await put(page, JSON.stringify(JSON.parse(old('stage-9'))));
  await library(page);
  const before = await kept(page);
  await page.evaluate(() => {
    for (let size = 1 << 22; size > 0; size >>= 1) {
      for (let i = 0; ; i++) {
        try {
          localStorage.setItem(`fill-${size}-${i}`, 'x'.repeat(size));
        } catch {
          break;
        }
      }
    }
  });
  await word(page, 'the basket '.repeat(20), 'Cart');
  await expect(page.getByTestId('save-problem')).toBeVisible();
  await expect(page.getByTestId('save-problem')).toContainText('no room left');
  expect(await kept(page)).toBe(before);
});

test('two windows do not write over each other', async ({ page, context }) => {
  await openLab(page, 'en');
  await library(page);
  const other = await context.newPage();
  await openLab(other, 'en');
  await library(other);
  await word(page, 'first', 'Cart');
  // The other window heard of it before it saves something of its own.
  await expect.poll(() => kept(other)).toContain('first');
  await word(other, 'second', 'Cart');
  await expect(other.getByTestId('glossary-list')).toContainText('first');
  await library(page);
  await expect(page.getByTestId('glossary-list')).toContainText('first');
  await expect(page.getByTestId('glossary-list')).toContainText('second');
});

for (const locale of ['en', 'ar'] as const) {
  test(`an import asks before it replaces work, and a broken file changes nothing (${locale})`, async ({ page }) => {
    await openLab(page, locale);
    await library(page);
    const file = async (text: string): Promise<void> => page.getByTestId('library-import').setInputFiles({ name: 'work.json', mimeType: 'application/json', buffer: Buffer.from(text) });

    // Nothing here yet: nothing to ask.
    const exported = old('stage-9');
    await file(exported);
    await expect(rows(page)).toHaveCount(3);
    await expect(page.getByTestId('import-ask')).toBeHidden();

    for (const bad of ['', '{"tests":', '[]', '{"hello":1}', '{"tests":"none"}', exported.slice(0, 4000)]) {
      await file(bad);
      await expect(page.getByTestId('library-status')).toHaveText(locale === 'ar' ? /.+/ : /cannot|could not|not/i);
      await expect(rows(page)).toHaveCount(3);
    }

    const work = JSON.parse(exported) as { tests: unknown[] };
    work.tests = [work.tests[0], { id: 'broken' }];
    await file(JSON.stringify(work));
    const ask = page.getByTestId('import-ask');
    await expect(ask).toBeVisible();
    await expect(ask).toContainText('1');
    await expect(page.getByTestId('import-no')).toBeFocused();
    await page.getByTestId('import-no').click();
    await expect(ask).toBeHidden();
    await expect(rows(page)).toHaveCount(3);
    await file(JSON.stringify(work));
    await page.getByTestId('import-yes').click();
    await expect(rows(page)).toHaveCount(1);
  });
}
