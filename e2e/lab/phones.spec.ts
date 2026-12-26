import { expect, test } from '@playwright/test';
import { openLab, watchErrors } from './helpers';

interface Published {
  commit: string;
  measures: Record<string, { met: number; of: number }>;
  rounds: unknown[];
  unexpected: unknown[];
  tests: Array<{ key: string; locale: string; purpose: string; videoLeftOut?: boolean }>;
}

/** What each page must say it does not show, and how its own tool names a part of the screen. */
const PHONES = { android: { limits: 6, part: 'FrameLayout' }, ios: { limits: 7, part: 'StaticText' } } as const;

for (const phone of ['android', 'ios'] as const) for (const locale of ['en', 'ar'] as const) {
  test(`the ${phone} page shows the recorded runs exactly as they are stored (${locale})`, async ({ page }) => {
    const errors = watchErrors(page);
    await openLab(page, locale);
    const data = (await (await page.request.get(`./${phone}/results.json`)).json()) as Published;
    await page.getByTestId(`nav-${phone}`).click();
    // Said before anything else: this is a recording from an emulator or simulator, apart from the web results.
    await expect(page.getByTestId(`${phone}-recorded`)).toBeVisible();
    await expect(page.getByTestId(`${phone}-commit`)).toHaveText(data.commit.slice(0, 7));
    await expect(page.getByTestId(`${phone}-date`)).not.toBeEmpty();
    for (const [name, share] of Object.entries(data.measures)) {
      const row = page.getByTestId(`${phone}-measures`).locator(`[data-measure="${name}"]`);
      await expect(row.locator('.pill')).toContainText(new RegExp(`^${share.met}\\D+${share.of}$`));
      await expect(row.locator('.pill')).toHaveClass(share.met === share.of ? /passed/ : /failed/);
    }
    await expect(page.getByTestId(`${phone}-rounds`).locator('tbody tr')).toHaveCount(data.rounds.length);
    if (data.unexpected.length > 0) await expect(page.getByTestId(`${phone}-unexpected`).locator(':scope > li')).toHaveCount(data.unexpected.length);
    else await expect(page.getByTestId(`${phone}-unexpected`)).toBeVisible();
    await expect(page.locator('[data-run]')).toHaveCount(data.tests.length);
    await expect(page.getByTestId(`${phone}-limits`).locator('li')).toHaveCount(PHONES[phone].limits);

    // Two recordings open in place: one with a film, and one that typed a password and says why it has none.
    for (const wanted of [data.tests.find((one) => one.locale === locale && one.purpose === 'bug' && !one.videoLeftOut), data.tests.find((one) => one.locale === locale && one.purpose === 'correct' && one.videoLeftOut)]) {
      if (!wanted) throw new Error('The published results lack a recording this page must show');
      const item = page.locator(`[data-run="${wanted.key}"]`);
      await item.locator('summary').first().click();
      const evidence = item.getByTestId(`${phone}-evidence`);
      await expect(evidence).toBeVisible();
      const picture = evidence.locator('img').first();
      await picture.scrollIntoViewIfNeeded();
      await expect.poll(() => picture.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(100);
      if (wanted.videoLeftOut) {
        await expect(evidence.getByTestId(`${phone}-no-video`)).toBeVisible();
        await expect(evidence).not.toContainText('demo1234');
      } else {
        // The test browser has no licence to play this format, so the film itself is fetched and looked at.
        const film = await page.request.get(new URL((await evidence.locator('video').getAttribute('src')) ?? '', page.url()).href);
        expect(film.headers()['content-type']).toContain('video/mp4');
        const body = await film.body();
        expect(body.subarray(4, 8).toString()).toBe('ftyp');
        expect(body.length).toBeGreaterThan(5000);
      }
      for (const summary of await evidence.locator('details > summary').all()) await summary.click();
      await expect(evidence.getByTestId(`${phone}-structure`).first()).toContainText(PHONES[phone].part);
    }
    const sideways = (): Promise<number> => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(await sideways()).toBeLessThanOrEqual(1);
    await page.setViewportSize({ width: 375, height: 812 });
    expect(await sideways()).toBeLessThanOrEqual(1);
    expect(errors).toEqual([]);
  });
}
