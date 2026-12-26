import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { expect, test } from '@playwright/test';
import { watchErrors } from '../lab/helpers';

/** A repair on the user's own website: kept on disk with the project, "not reviewed" until a person speaks, and undone when it was wrong. */

const WAIT = { timeout: 90_000 };
const NAMES = { en: ['Log in', 'Sign in', 'Welcome back'], ar: ['دخول', 'تسجيل الدخول', 'أهلاً بعودتك'] } as const;

let server: Server;
let origin = '';
const renamed = new Set<string>();
test.beforeAll(async () => {
  server = createServer((req, res) => {
    const [, locale = 'en', mark = ''] = (req.url ?? '').split('/');
    const [before, after, hello] = NAMES[locale === 'ar' ? 'ar' : 'en'];
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(`<!doctype html><html lang="${locale}" dir="${locale === 'ar' ? 'rtl' : 'ltr'}"><link rel="icon" href="data:,"><title>Club</title><body><h1>Club</h1><button onclick="out.textContent='${hello}'">${renamed.has(`${locale}/${mark}`) ? after : before}</button><p id="out"></p></body></html>`);
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  origin = `127.0.0.1:${(server.address() as AddressInfo).port}`;
});
test.afterAll(() => new Promise<void>((done) => server.close(() => done())));

for (const locale of ['en', 'ar'] as const) {
  test(`local app (${locale}): a repair is listed as not reviewed, and a wrong one is taken out of the saved test`, async ({ page }, info) => {
    const errors = watchErrors(page);
    const [before, after, hello] = NAMES[locale];
    const mark = `${locale}/${info.project.name}`;
    await page.addInitScript((value) => {
      if (window.top === window) window.localStorage.setItem('qa-platform:locale', value);
    }, locale);
    await page.goto('./');
    await page.getByTestId('site-address').fill(`${origin}/${mark}/`);
    await page.getByTestId('site-explore').click();
    await expect(page.getByTestId('site-done')).toBeVisible(WAIT);
    await page.getByTestId('test-input').fill(locale === 'en' ? `Click "${before}" and check that "${hello}" is visible` : `اضغط "${before}" وتحقق أن "${hello}" ظاهر`);
    await page.getByTestId('run-button').click();
    await expect(page.getByTestId('verdict').last()).toHaveAttribute('data-result', 'passed', WAIT);
    await page.getByTestId('save-test').last().click();
    await page.goto('./#/library');
    // Before any repair was proposed there is nothing to say, and nothing is shown.
    await expect(page.getByTestId('heal-box')).toHaveCount(0);

    renamed.add(mark);
    await page.getByTestId('library-run').first().click();
    await page.getByTestId('heal-accept').click(WAIT);
    await expect(page.getByTestId('verdict').last()).toHaveAttribute('data-result', 'passed', WAIT);
    await page.goto('./#/library');
    await page.reload();
    const box = page.getByTestId('heal-box');
    await expect(box.locator('.heal-review')).toHaveAttribute('data-review', 'none');
    await expect(box.locator('tbody')).toContainText(after);
    await box.getByTestId('heal-wrong').click();
    await box.getByTestId('heal-undo').click();
    await page.reload();
    await expect(box.locator('.heal-review')).toHaveAttribute('data-review', 'wrong');
    await expect(box.getByTestId('heal-undo')).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
    expect(errors).toEqual([]);
  });
}
