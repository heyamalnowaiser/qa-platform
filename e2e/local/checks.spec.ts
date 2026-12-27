import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import type { CheckKind, CheckResult } from '@qa/checks';
import { serveCheckPages, setLook } from '../fixtures/check-pages';
import { watchErrors } from '../lab/helpers';

/** Every page check in the local app, against a page that is fine and a page with a fault put there on purpose. */

let site: Awaited<ReturnType<typeof serveCheckPages>>;
test.beforeAll(async () => {
  site = await serveCheckPages();
});
test.afterAll(() => site.close());

async function ask(request: APIRequestContext, page: Page): Promise<(path: string, kinds: CheckKind[], more?: Record<string, unknown>) => Promise<CheckResult[]>> {
  await page.goto('./');
  const token = await page.locator('meta[name="qa-local"]').getAttribute('content');
  const headers = { 'X-QA-Token': token ?? '', Origin: new URL(page.url()).origin };
  const made = await request.post('./api/projects', { headers, data: { url: site.origin } });
  const { project } = (await made.json()) as { project: { id: string } };
  return async (path, kinds, more = {}) => {
    const answer = await request.post(`./api/projects/${project.id}/check`, { headers, data: { kinds, path, size: 'desktop', locale: 'en', ...more }, timeout: 90_000 });
    expect(answer.ok(), await answer.text()).toBe(true);
    return (await answer.text()).trim().split('\n').map((line) => JSON.parse(line) as { type: string; check?: CheckResult }).flatMap((event) => event.check ?? []);
  };
}
const codes = (check: CheckResult | undefined): string[] => [...new Set(check?.problems.map((problem) => problem.code))].sort();

test('each check passes a good page and names the fault of a bad one', async ({ page, request }, info) => {
  test.skip(info.project.name !== 'desktop', 'the engine has its own browser');
  const check = await ask(request, page);
  const good = await check('good', ['ui', 'accessibility', 'console']);
  expect(good.map((one) => [one.kind, one.result, one.problems])).toEqual([['ui', 'passed', []], ['accessibility', 'passed', []], ['console', 'passed', []]]);

  const [ui] = await check('bad-ui', ['ui']);
  expect(ui?.result).toBe('failed');
  expect(codes(ui)).toEqual(['ui-broken-image', 'ui-clipped', 'ui-covered', 'ui-raw-text', 'ui-sideways']);
  expect(ui?.problems.find((problem) => problem.code === 'ui-covered')?.params.name).toBe('Pay now');

  const [a11y] = await check('bad-a11y', ['accessibility']);
  expect(a11y?.result).toBe('failed');
  expect(a11y?.problems.map((problem) => problem.params.rule).sort()).toEqual(['button-name', 'color-contrast', 'html-has-lang', 'image-alt', 'label']);

  const [log] = await check('bad-console', ['console']);
  expect(log?.result).toBe('failed');
  const said = JSON.stringify(log?.problems);
  for (const text of ['stock list is broken', 'price is not a number', 'missing.js']) expect(said).toContain(text);

  const [fine] = await check('good-links', ['links']);
  expect([fine?.result, fine?.looked[0]?.params.n]).toEqual(['passed', '3']);
  expect(fine?.limits.map((limit) => limit.code)).toEqual(['limit-links-foreign']);
  const [links] = await check('bad-links', ['links']);
  expect(links?.result).toBe('failed');
  expect(links?.problems.map((problem) => [problem.code, problem.params.name])).toEqual([['link-gone', 'Offers'], ['link-gone', 'Prices'], ['link-error', 'Stock']]);
  // The link that signs out was not followed, and nothing but reads reached the site.
  expect(site.asked.some((one) => one.includes('logout'))).toBe(false);
  expect(site.asked.filter((one) => !/^(?:GET|HEAD) /.test(one))).toEqual([]);
});

test('Arabic: a good page passes, a broken one fails, an English one is not judged', async ({ page, request }, info) => {
  test.skip(info.project.name !== 'desktop', 'the engine has its own browser');
  const check = await ask(request, page);
  expect((await check('good-ar', ['arabic']))[0]).toMatchObject({ result: 'passed' });
  const [bad] = await check('bad-ar', ['arabic']);
  expect([bad?.result, codes(bad)]).toEqual(['failed', ['ar-broken', 'ar-page-direction', 'ar-spaced']]);
  const [mixed] = await check('mixed-ar', ['arabic']);
  expect([mixed?.result, codes(mixed)]).toEqual(['failed', ['ar-block-direction', 'ar-digits']]);
  expect((await check('good', ['arabic']))[0]).toMatchObject({ result: 'inconclusive', why: { code: 'why-not-arabic' } });
});

test('speed is measured over five loads, and a page that shows nothing for seconds is called slow', async ({ page, request }, info) => {
  test.skip(info.project.name !== 'desktop', 'the engine has its own browser');
  const check = await ask(request, page);
  const [fast] = await check('good', ['speed']);
  expect(fast?.result).toBe('passed');
  expect(fast?.looked.find((note) => note.code === 'speed-first')?.params.n).toBe('5');
  const [slow] = await check('slow', ['speed']);
  expect(slow?.result).toBe('failed');
  expect(codes(slow)).toEqual(['speed-biggest-poor', 'speed-first-poor']);
});

test('visual change: first picture, same, changed, restless', async ({ page, request }, info) => {
  test.skip(info.project.name !== 'desktop', 'the engine has its own browser');
  const check = await ask(request, page);
  setLook('plain');
  const [first] = await check('changing', ['visual']);
  expect(first).toMatchObject({ result: 'inconclusive', why: { code: 'why-no-picture' } });
  const before = first?.pictureIds?.now ?? '';
  expect((await check('changing', ['visual'], { before }))[0]).toMatchObject({ result: 'passed' });
  setLook('red');
  const [changed] = await check('changing', ['visual'], { before });
  expect(changed).toMatchObject({ result: 'failed', why: { code: 'why-visual' }, problems: [{ code: 'visual-changed' }] });
  expect(changed?.pictureIds?.diff).toBeTruthy();
  expect((await check('restless', ['visual'], { before }))[0]).toMatchObject({ result: 'inconclusive', why: { code: 'why-moving' } });
});

test('API: status and fields are compared, a token is masked, and another site is never asked', async ({ page, request }, info) => {
  test.skip(info.project.name !== 'desktop', 'the engine has its own browser');
  const check = await ask(request, page);
  expect((await check('api/tea', ['api'], { api: { status: 200, contains: 'شاي', field: 'items.0.price', equals: '12' } }))[0]).toMatchObject({ result: 'passed' });
  const [wrong] = await check('api/tea', ['api'], { api: { status: 201, field: 'items.0.price', equals: '13' } });
  expect(codes(wrong)).toEqual(['api-field', 'api-status']);
  const [token] = await check('api/tea', ['api'], { api: { field: 'token', equals: 'x' } });
  expect(token?.result).toBe('failed');
  expect(JSON.stringify(token)).not.toContain('made-up-77');
  expect((await check('away', ['api']))[0]).toMatchObject({ result: 'blocked', why: { code: 'why-left' } });
  // A page that is not there is not judged as if it were the page.
  expect((await check('nowhere', ['ui']))[0]).toMatchObject({ result: 'blocked', why: { code: 'why-page-status' } });
  expect((await check('away', ['ui']))[0]).toMatchObject({ result: 'blocked', why: { code: 'why-left' } });
});

test('on the page: check, accept a picture, see the change, file a bug, and find it in the report', async ({ page }, info) => {
  const errors = watchErrors(page);
  setLook('plain');
  await page.addInitScript(() => window.localStorage.setItem('qa-platform:locale', 'ar'));
  await page.goto('./');
  // A path of its own per window size, so the two runs do not share a project.
  await page.getByTestId('site-address').fill(`${site.origin}changing?from=${info.project.name}`);
  await page.getByTestId('site-explore').click();
  await expect(page.getByTestId('site-done')).toBeVisible({ timeout: 60_000 });
  await page.goto('./#/checks');
  for (const kind of ['accessibility', 'console', 'links', 'arabic']) await page.getByTestId(`check-kind-${kind}`).uncheck();
  await page.getByTestId('check-kind-visual').check();
  const run = async (): Promise<void> => {
    await page.getByTestId('check-run').click();
    await expect(page.getByTestId('checks-status')).toContainText('خلصنا', { timeout: 60_000 });
  };
  await run();
  const visual = page.locator('[data-check="visual"]');
  await expect(visual).toHaveAttribute('data-result', 'inconclusive');
  await expect(visual.getByTestId('manual-picture')).toBeVisible();
  await visual.getByTestId('picture-accept').click();
  await expect(visual.getByTestId('picture-accepted')).toBeVisible();
  setLook('red');
  await run();
  await expect(visual).toHaveAttribute('data-result', 'failed');
  await expect(visual.locator('[data-shot="ckDiff"] img')).toBeVisible();
  await visual.getByTestId('check-file').click();
  await page.goto('./#/report');
  await expect(page.getByTestId('report-bugs')).toContainText('تغيّر الشكل');
  await expect(page.getByTestId('report-checks')).toContainText('شكل الصفحة');
  await expect(page.getByTestId('report-release')).toHaveAttribute('data-release', 'no-go');
  // The accepted picture is still there after a reload.
  await page.goto('./#/checks');
  await page.reload();
  await visual.locator('[data-shot="ckBefore"] summary').click();
  await expect(visual.locator('[data-shot="ckBefore"] img')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
  expect(errors).toEqual([]);
});
