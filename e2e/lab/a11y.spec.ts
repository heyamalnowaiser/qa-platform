import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { noSideScroll, openLab, ruleProblems, VERDICT_WAIT, watchErrors } from './helpers';

/**
 * WCAG 2.2 AA on every page, in both languages and both themes, at the width of the project (phone and desktop):
 * the automatic rules of axe-core, and what only a keyboard shows. A screen reader still needs a person.
 */
/** Work with a bit of everything, as Stage 9 saved it. */
const WORK = readFileSync(new URL('../../apps/web/src/testing/old-work/stage-9.json', import.meta.url), 'utf8');
const PAGES = ['home', '', 'manual', 'checks', 'library', 'report', 'quality', 'runs', 'android', 'ios', 'later'];

/** "Cloud runs" is filled when the site is published. Without this it was only looked at while empty, and a fault showed first on the live site. */
const RUNS = {
  generatedAt: '2026-12-27T23:12:00.024Z',
  commit: '29b71321aa1d76587b86e7d4b15a1cfb389e9787',
  commitUrl: 'https://github.com/heyamalnowaiser/qa-platform/commit/29b71321aa1d76587b86e7d4b15a1cfb389e9787',
  runUrl: 'https://github.com/heyamalnowaiser/qa-platform/actions/runs/52177772868',
  suites: ['lab', 'generated'].map((id) => ({ id, tests: ['passed', 'failed', 'flaky', 'skipped'].map((status, i) => ({ title: `[phone] ${id}: a test that ${status}`, status, durationMs: 1200, ...(i === 0 ? { screenshot: 'evidence/shot-001.png' } : {}) })) })),
  totals: { passed: 2, failed: 2, other: 4, total: 8 },
};

/** Goes through the page with Tab only. Every stop has a name, shows where the focus is and is not hidden behind something. */
const walk = async (page: Page, most: number): Promise<{ stops: number; bad: string[] }> => {
  await page.evaluate(() => {
    window.scrollTo(0, 0);
    (document.activeElement as HTMLElement | null)?.blur();
  });
  const bad: string[] = [];
  let stops = 0;
  let first = '';
  for (; stops < most; stops++) {
    await page.keyboard.press('Tab');
    const at = await page.evaluate(() => {
      const el = document.activeElement as HTMLElement | null;
      if (!el || el === document.body) return null;
      const box = el.getBoundingClientRect();
      const style = getComputedStyle(el);
      // A visually hidden file input shows its focus on its label.
      const label = el instanceof HTMLInputElement && box.width <= 2 ? el.labels?.[0] : undefined;
      const shown = label ? getComputedStyle(label) : style;
      const seen = label ? label.getBoundingClientRect() : box;
      const ring = (shown.outlineStyle !== 'none' && parseFloat(shown.outlineWidth) >= 1) || shown.boxShadow !== 'none';
      const over = document.elementFromPoint(Math.min(Math.max(seen.left + seen.width / 2, 1), innerWidth - 1), Math.min(Math.max(seen.top + Math.min(seen.height / 2, 20), 1), innerHeight - 1));
      const covered = !!over && !el.contains(over) && !over.contains(el) && !label?.contains(over) && el.tagName !== 'IFRAME';
      return { id: `${el.tagName.toLowerCase()}${el.id ? `#${el.id}` : ''}[${el.dataset.testid ?? ''}] "${(el.textContent ?? '').trim().slice(0, 30)}" ${Math.round(scrollY + box.top)}`, // A film shows the ring on its own buttons, a frame on what is inside it.
        ring: ring || el.tagName === 'IFRAME' || el.tagName === 'VIDEO', covered, tiny: seen.width < 1 };
    });
    if (at === null || at.id === first) break;
    first ||= at.id;
    if (!at.ring) bad.push(`no focus ring: ${at.id}`);
    if (at.covered || at.tiny) bad.push(`hidden while focused: ${at.id}`);
  }
  return { stops, bad };
};

for (const locale of ['en', 'ar'] as const) {
  for (const theme of ['light', 'dark'] as const) {
    test(`every page keeps WCAG 2.2 AA by the automatic rules (${locale}, ${theme})`, async ({ page }) => {
      test.setTimeout(240_000);
      await page.addInitScript(
        ([l, th, work]) => {
          if (window.top !== window || localStorage.getItem('qa-platform:workspace')) return;
          localStorage.setItem('qa-platform:locale', l ?? '');
          localStorage.setItem('qa-platform:theme', th ?? '');
          localStorage.setItem('qa-platform:workspace', work ?? '');
        },
        [locale, theme, WORK],
      );
      if (!process.env.QA_BASE_URL) await page.route('**/cloud/results.json', (route) => route.fulfill({ json: RUNS }));
      const wrong: string[] = [];
      for (const name of PAGES) {
        await page.goto(`./#/${name}`);
        await page.reload();
        await expect(page.locator('html')).toHaveAttribute('lang', locale);
        await expect(page.locator('main h1:visible').first()).toBeVisible();
        await page.waitForLoadState('networkidle');
        if (name === 'runs') await expect(page.getByTestId('cloud-totals')).toBeVisible();
        for (const one of await ruleProblems(page)) wrong.push(`${name || 'lab'} ${one.id}: ${one.nodes.join(' || ')}`);
        await noSideScroll(page);
        for (const one of await ruleProblems(page)) wrong.push(`${name || 'lab'} (all open) ${one.id}: ${one.nodes.join(' || ')}`);
        if (theme === 'light') for (const one of (await walk(page, 120)).bad) wrong.push(`${name || 'lab'} ${one}`);
      }
      expect([...new Set(wrong)]).toEqual([]);
    });
  }
}

/** Tab, and nothing else, until the wanted control has the focus. */
const tabTo = async (page: Page, testId: string, most = 150): Promise<void> => {
  for (let i = 0; i < most; i++) {
    if (await page.evaluate((id) => (document.activeElement as HTMLElement | null)?.dataset.testid === id, testId)) return;
    await page.keyboard.press('Tab');
  }
  throw new Error(`"${testId}" cannot be reached with Tab`);
};
const focused = (page: Page): Promise<string> => page.evaluate(() => (document.activeElement as HTMLElement | null)?.dataset.testid ?? document.activeElement?.id ?? '');
const shows = async (page: Page, name: string): Promise<void> => {
  expect((await ruleProblems(page)).map((one) => `${name} ${one.id}: ${one.nodes.join(' || ')}`)).toEqual([]);
};

for (const locale of ['en', 'ar'] as const) {
  test(`the main tasks are done with the keyboard alone (${locale})`, async ({ page }) => {
    test.setTimeout(150_000);
    const errors = watchErrors(page);
    await openLab(page, locale);

    // "Skip to content" stays on the page it is on.
    await page.goto('./#/library');
    await page.reload();
    await page.keyboard.press('Tab');
    await expect(page.locator('.skip')).toBeFocused();
    await page.keyboard.press('Enter');
    expect(await focused(page)).toBe('main');
    await expect(page.getByTestId('library-export')).toBeVisible();

    // Every page has a title of its own, and opening one puts the keyboard at its start.
    const titles = new Set<string>();
    for (const route of ['home', 'manual', 'checks', 'library', 'report', 'quality', 'lab']) {
      await page.getByTestId(`nav-${route}`).focus();
      await page.keyboard.press('Enter');
      await expect(page.getByTestId(`nav-${route}`)).toHaveAttribute('aria-current', 'page');
      await expect.poll(() => focused(page)).toBe('main');
      titles.add(await page.title());
    }
    expect(titles.size).toBe(7);

    // Write a test, run it, read the answer, save it.
    await tabTo(page, 'test-input');
    await page.keyboard.type(locale === 'ar' ? 'أضف منتجين، افتح السلة وتأكد أن المجموع 105 ريال' : 'Add two items, open the cart and check the total is 105 SAR');
    await tabTo(page, 'run-button');
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('verdict').last()).toHaveAttribute('data-result', 'passed', VERDICT_WAIT);
    await expect(page.getByTestId('live-status')).not.toBeEmpty();
    await shows(page, 'lab after a run');
    await tabTo(page, 'save-test');
    await page.keyboard.press('Enter');

    // Run it again from the Library, and delete it: the keyboard is never thrown back to the top.
    await page.goto('./#/library');
    await tabTo(page, 'library-run');
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('lang-switch')).toBeDisabled();
    await expect(page.getByTestId('lang-switch')).toBeEnabled(VERDICT_WAIT);
    await expect(page.getByTestId('verdict').last()).toHaveAttribute('data-result', 'passed', VERDICT_WAIT);
    await page.goto('./#/library');
    await tabTo(page, 'glossary-term');
    await page.keyboard.type('basket');
    await tabTo(page, 'glossary-value');
    await page.keyboard.type(locale === 'ar' ? 'السلة' : 'Cart');
    await tabTo(page, 'glossary-add');
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('glossary-list')).toContainText('basket');
    expect(await focused(page)).toBe('glossary-add');
    await tabTo(page, 'library-delete');
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('library-empty')).toBeVisible();
    expect(await focused(page)).toBe('main');

    // A test by hand, from the case to the finished session.
    await page.goto('./#/manual');
    await tabTo(page, 'manual-new-case');
    await page.keyboard.press('Enter');
    await tabTo(page, 'case-title');
    await page.keyboard.type('Cart');
    await tabTo(page, 'case-action');
    await page.keyboard.type('Open the cart');
    await shows(page, 'manual editor');
    await tabTo(page, 'case-save');
    await page.keyboard.press('Enter');
    await tabTo(page, 'manual-start');
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('manual-session')).toBeVisible();
    await shows(page, 'manual session');
    await tabTo(page, 'result-passed');
    await page.keyboard.press('Enter');
    await tabTo(page, 'session-finish');
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('manual-past')).toHaveCount(1);

    // Changing the language draws everything again; the keyboard stays on the button.
    await page.getByTestId('lang-switch').focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('html')).toHaveAttribute('lang', locale === 'ar' ? 'en' : 'ar');
    expect(await focused(page)).toBe('lang-switch');
    expect(errors).toEqual([]);
  });
}

test('nothing is cut off or needs sideways scrolling at 400% zoom, also with wider letter and line spacing', async ({ page }) => {
  // 1280 pixels at 400% are 320; the spacing is the one WCAG 1.4.12 names.
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 320, height: 640 });
  for (const locale of ['ar', 'en'] as const) {
    await openLab(page, locale);
    await page.evaluate(([work, l]) => {
      localStorage.setItem('qa-platform:workspace', work ?? '');
      localStorage.setItem('qa-platform:locale', l ?? '');
    }, [WORK, locale]);
    for (const name of PAGES) {
      await page.goto(`./#/${name}`);
      await page.reload();
      await expect(page.locator('main h1:visible').first()).toBeVisible();
      await page.waitForLoadState('networkidle');
      await noSideScroll(page);
      await page.addStyleTag({ content: '* { line-height: 1.5 !important; letter-spacing: 0.12em !important; word-spacing: 0.16em !important; } p { margin-bottom: 2em !important; }' });
      const cut = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('button, .button, .pill, .tag, nav a')].filter((one) => one.checkVisibility({ visibilityProperty: true }) && one.scrollWidth > one.clientWidth + 1 && getComputedStyle(one).overflowX !== 'visible').map((one) => one.textContent?.slice(0, 40)));
      expect(cut, `${name} ${locale}`).toEqual([]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), `${name} ${locale}`).toBeLessThanOrEqual(1);
    }
  }
});
