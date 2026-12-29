import { expect, test, type Page } from '@playwright/test';
import { openLab, say, VERDICT_WAIT, watchErrors } from './helpers';

/** Work that is going on: it is never lost, never left hanging, always said, and can be stopped. */

const SAID = {
  en: { pass: 'Click "Add to cart: Saffron" and check that "Added to cart" is visible', slow: 'Open the cart and check that "Free gold" is visible', busy: 'is running now', stopped: 'Stopped.' },
  ar: { pass: 'اضغط "أضف للسلة: زعفران" وتحقق أن "تمت الإضافة للسلة" ظاهر', slow: 'افتح السلة وتحقق أن "ذهب مجاني" ظاهر', busy: 'شغّال الحين', stopped: 'توقّف.' },
} as const;

interface Work {
  tests?: Array<{ id: string; locale: string; history?: unknown[] }>;
  checks?: Array<{ kind: string; result: string }>;
}
const kept = (page: Page): Promise<Work> => page.evaluate(() => JSON.parse(localStorage.getItem('qa-platform:workspace') ?? '{}') as never);
const checksKept = async (page: Page): Promise<string[]> => ((await kept(page)).checks ?? []).map((one) => `${one.kind}:${one.result}`).sort();
const ALL_SIX = ['accessibility:passed', 'arabic:passed', 'console:passed', 'links:passed', 'speed:passed', 'ui:passed'];

/** Two saved tests, one that passes and one that takes a while and fails. */
async function saveTwo(page: Page, locale: 'en' | 'ar'): Promise<void> {
  for (const [i, text] of [SAID[locale].pass, SAID[locale].slow].entries()) {
    await say(page, text);
    await expect(page.getByTestId('verdict')).toHaveCount(i + 1, VERDICT_WAIT);
    await page.getByTestId('save-test').last().click();
  }
}

for (const locale of ['en', 'ar'] as const) {
  const words = SAID[locale];

  test(`${locale}: page checks go on to the end when their page is left at once, and every one is kept`, async ({ page }) => {
    const errors = watchErrors(page);
    await openLab(page, locale);
    await page.getByTestId('nav-checks').click();
    // The speed check is asked for too: it needs the page to be drawn.
    await page.getByTestId('check-kind-speed').check();
    await page.getByTestId('check-run').click();
    await page.getByTestId('nav-home').click();
    // Nothing of the checks can be reached or seen from here.
    await expect(page.getByTestId('home-first')).toBeVisible();
    expect(await page.evaluate(() => {
      const left = document.querySelector('[data-testid="check-stage"]')?.closest<HTMLElement>('.page');
      return left ? [left.inert, Number(getComputedStyle(left).opacity) < 0.01, document.elementFromPoint(40, 40)?.closest('.page') === left] : null;
    })).toEqual([true, true, false]);
    await page.getByTestId('nav-lab').click();
    await expect.poll(() => checksKept(page), { timeout: 45_000 }).toHaveLength(6);
    await page.getByTestId('nav-checks').click();
    await expect(page.getByTestId('check-run')).toBeEnabled();
    await expect(page.locator('[data-check]')).toHaveCount(6);
    // What was seen unseen is the same as what is seen on the screen.
    if (locale === 'ar') expect(await checksKept(page)).toEqual(ALL_SIX);
    // And nothing is left locked.
    await page.getByTestId('nav-lab').click();
    await say(page, words.pass);
    await expect(page.getByTestId('verdict')).toHaveAttribute('data-result', 'passed', VERDICT_WAIT);
    expect(errors).toEqual([]);
  });

  test(`${locale}: coming back to checks that are still going shows them, and Stop ends them at once`, async ({ page }) => {
    await openLab(page, locale);
    await page.getByTestId('nav-checks').click();
    await page.getByTestId('check-kind-speed').check();
    await page.getByTestId('check-run').click();
    await page.getByTestId('nav-home').click();
    await page.getByTestId('nav-checks').click();
    await expect(page.getByTestId('check-run')).toBeDisabled();
    await expect(page.getByTestId('check-stage')).toBeVisible();
    await page.getByTestId('check-stop').click();
    await expect(page.getByTestId('check-run')).toBeEnabled({ timeout: 1500 });
    expect((await checksKept(page)).length).toBeLessThan(6);
    // The next one is not disturbed by the one that was stopped.
    await page.getByTestId('check-run').click();
    await expect(page.getByTestId('check-run')).toBeEnabled(VERDICT_WAIT);
    await expect(page.locator('[data-check]')).toHaveCount(6);
  });

  test(`${locale}: opened from a link, the Library and the checks show the result without a reload`, async ({ page }) => {
    test.setTimeout(150_000);
    await openLab(page, locale);
    await say(page, words.pass);
    await expect(page.getByTestId('verdict')).toBeVisible(VERDICT_WAIT);
    await page.getByTestId('save-test').click();
    const id = (await kept(page)).tests?.[0]?.id ?? '';
    // The address a link on Home or in the report leads to.
    await page.goto(`./#/library?at=${encodeURIComponent(`test:${id}`)}`);
    await expect(page.locator(`[data-ref="test:${id}"]`)).toBeFocused();

    await page.getByTestId('proof-run').click();
    await expect(page.getByTestId('proof-answer')).toHaveAttribute('data-proof', 'proven', VERDICT_WAIT);
    await expect(page.getByTestId('proof-answer').locator('h2')).toBeFocused();
    await expect(page.getByTestId('library-run')).toBeEnabled();

    await page.getByTestId('persona-open').click();
    await page.locator('[data-testid="persona-card"][data-persona="new"]').getByTestId('persona-start').click();
    await expect(page.locator('[data-testid="persona-card"][data-persona="new"]').getByTestId('persona-found')).toBeVisible(VERDICT_WAIT);

    for (const trial of ['failures', 'twins']) {
      await page.getByTestId(`${trial}-open`).click();
      await page.getByTestId(`${trial}-start`).click();
      await expect(page.getByTestId(`${trial}-stop`)).toBeVisible();
      await expect(page.getByTestId(`${trial}-panel`), trial).toBeVisible(VERDICT_WAIT);
      await expect(page.getByTestId('library-run')).toBeEnabled();
    }

    await page.goto('./#/checks?at=check%3Anone');
    await page.getByTestId('check-run').click();
    await expect(page.getByTestId('check-run')).toBeEnabled(VERDICT_WAIT);
    await expect(page.locator('[data-check]')).toHaveCount(5);
  });

  test(`${locale}: a second start says that a test is running, from every page, and the first one is not harmed`, async ({ page }) => {
    test.setTimeout(150_000);
    const errors = watchErrors(page);
    await openLab(page, locale);
    await saveTwo(page, locale);
    const slow = (await kept(page)).tests?.length;
    expect(slow).toBe(2);
    const note = page.getByTestId('busy-note');
    const said = async (press: () => Promise<void>): Promise<void> => {
      await press();
      await expect(note).toContainText(words.busy);
      await expect(note).toBeInViewport();
      // A screen reader is told: the place it is written in was there before and is a live one.
      await expect(note).toHaveAttribute('role', 'status');
    };
    await page.getByTestId('nav-library').click();
    await page.getByTestId('library-run').nth(1).click();
    await expect(page.getByTestId('lab-stop')).toBeVisible();
    await expect(note).toBeEmpty();
    await page.getByTestId('test-input').fill(words.pass);
    await said(() => page.getByTestId('test-input').press('Control+Enter'));
    await page.getByTestId('nav-library').click();
    await said(() => page.getByTestId('library-run').first().click());
    await expect(page).toHaveURL(/#\/library$/);
    await said(() => page.getByTestId('proof-run').first().click());
    await page.getByTestId('nav-home').click();
    await said(() => page.getByTestId('home-run-all').click());
    await page.getByTestId('nav-checks').click();
    await said(() => page.getByTestId('check-run').click());
    await page.getByTestId('nav-lab').click();
    await expect(page.getByTestId('verdict')).toHaveCount(3, VERDICT_WAIT);
    // It is over, so nothing says that it is still running.
    await expect(note).toBeEmpty();
    // What was written is still there, and starts now.
    await page.getByTestId('run-button').click();
    await expect(page.getByTestId('verdict')).toHaveCount(4, VERDICT_WAIT);
    expect(errors).toEqual([]);
  });

  test(`${locale}: a run, and a run of all, stop at once and leave no result`, async ({ page }) => {
    test.setTimeout(150_000);
    await openLab(page, locale);
    await saveTwo(page, locale);
    const runs = async (): Promise<number> => ((await kept(page)).tests ?? []).reduce((sum, one) => sum + (one.history?.length ?? 0), 0);
    const before = await runs();
    const stop = page.getByTestId('lab-stop');
    await expect(stop).toBeHidden();
    await say(page, words.slow);
    await expect(stop).toBeInViewport();
    await stop.click();
    await expect(page.getByTestId('run-button')).toBeEnabled({ timeout: 1500 });
    await expect(page.getByTestId('problem')).toContainText(words.stopped);
    await expect(stop).toBeHidden();

    await page.getByTestId('nav-library').click();
    await page.getByTestId('library-run-all').click();
    await expect(stop).toBeVisible();
    await stop.click();
    await expect(page.getByTestId('run-button')).toBeEnabled({ timeout: 1500 });
    // The rest of the list does not start either.
    await page.waitForTimeout(1500);
    await expect(page.getByTestId('run-button')).toBeEnabled();
    await expect(page.getByTestId('problem')).toHaveCount(2);
    await expect(page.getByTestId('verdict')).toHaveCount(2);
    expect(await runs()).toBe(before);
    // The one after it is judged as usual.
    await say(page, words.pass);
    await expect(page.getByTestId('verdict').last()).toHaveAttribute('data-result', 'passed', VERDICT_WAIT);
  });
}
