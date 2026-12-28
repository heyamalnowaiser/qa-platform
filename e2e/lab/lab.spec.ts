import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, test } from '@playwright/test';
import { SAMPLES } from '../../apps/web/src/samples';
import { openLab, say, VERDICT_WAIT, watchErrors } from './helpers';

const GENERATED_DIR = resolve(import.meta.dirname, '..', 'generated');

for (const sample of SAMPLES) {
  const wanted = sample.expect.kind === 'verdict' ? sample.expect.result : sample.expect.kind;
  test(`${sample.locale.toUpperCase()} example "${sample.id}" gives ${wanted}`, async ({ page }, testInfo) => {
    const errors = watchErrors(page);
    await openLab(page, sample.locale);
    await page.locator(`[data-sample="${sample.id}"]`).click();
    // What was understood is always shown before anything runs.
    await expect(page.getByTestId('understanding').or(page.getByTestId('goal')).last()).toBeVisible();

    if (sample.expect.kind === 'goal') {
      // A broad goal is never turned into one guessed test: scenarios are offered, each one click away.
      await expect(page.getByTestId('goal').locator('button[data-scenario]').first()).toBeVisible();
      await expect(page.getByTestId('verdict')).toHaveCount(0);
      await page.getByTestId('goal').locator('button[data-scenario]').first().click();
      await expect(page.getByTestId('verdict')).toBeVisible(VERDICT_WAIT);
      expect(errors).toEqual([]);
      return;
    }

    const verdict = page.getByTestId('verdict');
    if (sample.expect.kind === 'assumption') {
      // The expected result was not stated: the Lab proposes one, labels it, and waits.
      await expect(page.getByTestId('assumption')).toBeVisible();
      await expect(verdict).toHaveCount(0);
      await page.getByTestId('assume-confirm').click();
      await expect(verdict).toBeVisible(VERDICT_WAIT);
      await expect(verdict).toHaveAttribute('data-result', 'passed');
      expect(errors).toEqual([]);
      return;
    }

    await expect(verdict).toBeVisible(VERDICT_WAIT);
    if (sample.expect.kind === 'judgement') {
      // A vague check gets no invented verdict: the app's own words are shown and the user decides.
      await expect(verdict).toHaveAttribute('data-result', 'inconclusive');
      await expect(verdict).toHaveAttribute('data-reason', 'needs-judgement');
      await expect(page.getByTestId('observed-text').first()).toHaveText(sample.locale === 'ar' ? 'خطأ 17' : 'Error 17');
      await page.getByTestId('judge-reject').click();
      await expect(page.getByTestId('issue-recorded').last()).toBeVisible();
      expect(errors).toEqual([]);
      return;
    }

    await expect(verdict).toHaveAttribute('data-result', sample.expect.result);
    // Every verdict must cite recorded steps, and the citation must open real evidence.
    await verdict.locator('.cite').first().click();
    await expect(page.getByTestId('evidence')).toBeVisible();
    await expect(page.getByTestId('snapshot')).toBeVisible();

    if (sample.expect.result === 'failed') {
      await expect(verdict).toHaveAttribute('data-cause', 'product-bug');
      await page.getByTestId('tab-code').click();
      await expect(page.getByTestId('code-unavailable')).toBeVisible();
      // A product bug is recorded as an issue without being asked.
      await page.getByTestId('tab-issues').click();
      await expect(page.getByTestId('issues').locator('[data-issue]')).toHaveCount(1);
    } else {
      await page.getByTestId('see-code').click();
      const code = page.getByTestId('generated-code');
      await expect(code).toHaveValue(/from '@playwright\/test'/);
      if (testInfo.project.name === 'desktop') {
        const file = await code.getAttribute('data-file');
        const text = await code.inputValue();
        expect(file).toMatch(/^[\w-]+\.spec\.ts$/);
        mkdirSync(GENERATED_DIR, { recursive: true });
        writeFileSync(resolve(GENERATED_DIR, file!), text.endsWith('\n') ? text : `${text}\n`, 'utf8');
      }
    }
    expect(errors).toEqual([]);
  });
}

test('a typed test runs live, shows each step and masks the password', async ({ page }) => {
  const errors = watchErrors(page);
  await openLab(page, 'en');
  await expect(page.getByTestId('honest-note')).toContainText('demo apps');
  // The public site is the demo: it says where real websites are tested, and offers nothing that only the local app can do.
  await expect(page.getByTestId('honest-note')).toContainText('local app');
  await expect(page.getByTestId('site-form')).toHaveCount(0);
  await expect(page.getByTestId('nav-settings')).toHaveCount(0);
  await say(page, 'Log in then check that "Welcome, Demo" is visible and check that "Error" is not visible');
  await expect(page.getByTestId('run-button')).toBeDisabled();
  await expect(page.getByTestId('lang-switch')).toBeDisabled();
  await expect(page.getByTestId('verdict')).toHaveAttribute('data-result', 'passed', VERDICT_WAIT);
  await page.getByTestId('tab-steps').click();
  await expect(page.getByTestId('timeline').locator('li[data-status="ok"]')).toHaveCount(6);
  await expect(page.getByTestId('timeline')).not.toContainText('demo1234');
  await expect(page.getByTestId('chat-log')).not.toContainText('demo1234');
  await expect(page.frameLocator('[data-testid="app-frame"]').getByText('Welcome, Demo')).toBeVisible();
  expect(errors).toEqual([]);
});

for (const [locale, sentence] of [
  ['en', (v: string) => `Open the login page, type "${v}" in "Email", type "${v}" in "Password", click "Log in", check that "Welcome, nobody" is visible`],
  ['ar', (v: string) => `افتح صفحة تسجيل الدخول، اكتب "${v}" في "البريد الإلكتروني"، اكتب "${v}" في "كلمة المرور"، اضغط "دخول"، تحقق أن "أهلاً يا أحد" ظاهر`],
] as const) {
  test(`a made-up password the page also shows elsewhere is in no evidence, picture, code or report (${locale})`, async ({ page }) => {
    const madeUp = 'Zx9-made-up!';
    await openLab(page, locale);
    await say(page, sentence(madeUp));
    await expect(page.getByTestId('verdict').last()).toHaveAttribute('data-result', 'failed', VERDICT_WAIT);
    // Every recorded step: its words, and the picture with the ordinary field that shows the same value.
    await page.getByTestId('tab-evidence').click();
    let previous = page.getByTestId('replay-prev');
    for (let step = 0; step < 6; step++) {
      expect(await page.getByTestId('evidence').innerText()).not.toContain(madeUp);
      const picture = await page.getByTestId('snapshot').getAttribute('srcdoc');
      expect(picture).toBeTruthy();
      expect(picture).not.toContain(madeUp);
      if (process.env.QA_SHOTS) await page.screenshot({ path: `${process.env.QA_SHOTS}/lab-${locale}-${step}.png`, fullPage: true });
      if (await previous.isDisabled()) break;
      await previous.click();
      previous = page.getByTestId('replay-prev');
    }
    await page.getByTestId('tab-code').click();
    await page.getByTestId('failing-code-box').locator('summary').click();
    const code = await page.getByTestId('failing-code').inputValue();
    expect(code).toContain('process.env.QA_SECRET_S3');
    expect(code).not.toContain(madeUp);
    await page.getByTestId('tab-issues').click();
    await expect(page.getByTestId('issues').locator('li.issue')).toHaveCount(1);
    expect(await page.getByTestId('issues').textContent()).not.toContain(madeUp);
    // Nothing the browser keeps holds it either: the test was not saved, the report was.
    expect(await page.evaluate(() => JSON.stringify(window.localStorage))).not.toContain(madeUp);
    // The report can still be run again, with the value the test itself holds.
    await page.getByTestId('issues').locator('summary').first().click();
    await page.getByTestId('issue-rerun').click();
    await expect(page.getByTestId('verdict')).toHaveCount(2, VERDICT_WAIT);
    await expect(page.getByTestId('verdict').last()).toHaveAttribute('data-result', 'failed', VERDICT_WAIT);
  });
}

test('one unclear word gets one short question and the rest is kept', async ({ page }) => {
  const errors = watchErrors(page);
  await openLab(page, 'en');
  await say(page, 'Log in, press the sparkly thing and check that "Your cart is empty" is visible');
  const question = page.getByTestId('question');
  await expect(question).toBeVisible();
  // Nothing runs on a guess, and the understood parts are still shown.
  await expect(page.getByTestId('verdict')).toHaveCount(0);
  await expect(page.getByTestId('understanding').last()).toContainText('Your cart is empty');
  // Answering in plain words fixes only that part. (The answer is a click the app visibly reacts to:
  // a check after a click that changes nothing is inconclusive by design, see the "silent-click" parity case.)
  await say(page, 'click Cart');
  await expect(page.getByTestId('verdict')).toHaveAttribute('data-result', 'passed', VERDICT_WAIT);
  expect(errors).toEqual([]);
});

test('the total itself is checked, not a number that happens to be on the page', async ({ page }) => {
  await openLab(page, 'en');
  // 45 SAR is on the page as a price, but the total of two items is 105 SAR.
  await say(page, 'add two items and make sure the total is 45 SAR');
  const verdict = page.getByTestId('verdict');
  await expect(verdict).toHaveAttribute('data-result', 'failed', VERDICT_WAIT);
  await expect(verdict).toHaveAttribute('data-cause', 'product-bug');
  await expect(verdict).toContainText('105');
});

test('a test without a check is inconclusive, never passed', async ({ page }) => {
  await openLab(page, 'en');
  await page.getByTestId('test-input').fill('Open the cart');
  await page.getByTestId('test-input').press('Control+Enter');
  await expect(page.getByTestId('verdict')).toHaveAttribute('data-result', 'inconclusive', VERDICT_WAIT);
});

test('a renamed button is repaired only as a proposal, and the checks stay the same', async ({ page }) => {
  const errors = watchErrors(page);
  // ?ui=H3 renames the login button to "Sign in" in the demo shop; nothing else changes.
  await openLab(page, 'en', 'bugs=none&ui=H3');
  await expect(page.getByTestId('variant-note')).toBeVisible();
  await say(page, 'Log in and check that "Welcome, Demo" is visible');
  const verdict = page.getByTestId('verdict');
  await expect(verdict).toHaveAttribute('data-result', 'blocked', VERDICT_WAIT);
  await expect(verdict).toHaveAttribute('data-cause', 'test-problem');
  const heal = page.getByTestId('heal');
  await expect(heal).toBeVisible(VERDICT_WAIT);
  await expect(heal).toContainText('Sign in');
  await expect(page.getByTestId('heal-checks')).toBeVisible();
  await page.getByTestId('heal-accept').click();
  await expect(page.getByTestId('verdict').last()).toHaveAttribute('data-result', 'passed', VERDICT_WAIT);
  expect(errors).toEqual([]);
});

test('when the wanted control is gone nothing is pressed in its place, and the closest names are shown', async ({ page }) => {
  const errors = watchErrors(page);
  await openLab(page, 'en');
  await say(page, 'Log in and check that "Welcome, Demo" is visible');
  await expect(page.getByTestId('verdict')).toHaveAttribute('data-result', 'passed', VERDICT_WAIT);
  // The test now asks for a control this login form does not have; its one button does something else.
  await page.getByTestId('tab-code').click();
  const code = page.getByTestId('generated-code');
  await code.fill((await code.inputValue()).replace("name: 'Log in'", "name: 'Delete account'"));
  await page.getByTestId('code-check').click();
  await page.getByTestId('proposal-apply').click();
  await expect(page.getByTestId('verdict').last()).toHaveAttribute('data-result', 'blocked', VERDICT_WAIT);
  await expect(page.getByTestId('heal')).toContainText('nothing was pressed in its place', VERDICT_WAIT);
  await expect(page.getByTestId('heal-candidates')).toContainText('Log in');
  await expect(page.getByTestId('heal-accept')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('plain language and code stay in sync in both directions', async ({ page }) => {
  const errors = watchErrors(page);
  await openLab(page, 'en');
  await say(page, 'Open the cart and check that "Your cart is empty" is visible');
  await expect(page.getByTestId('verdict')).toHaveAttribute('data-result', 'passed', VERDICT_WAIT);

  // Code to plain language: an edit is shown as a difference first, never applied silently.
  await page.getByTestId('tab-code').click();
  const code = page.getByTestId('generated-code');
  const original = await code.inputValue();
  await code.fill(original.replace("expectSeen(page, 'Your cart is empty')", "expectSeen(page, 'Your cart')"));
  await page.getByTestId('code-check').click();
  const proposal = page.getByTestId('proposal');
  await expect(proposal.getByTestId('diff')).toContainText('Check that "Your cart" is visible');
  await proposal.getByTestId('proposal-apply').click();
  await expect(page.getByTestId('verdict').last()).toHaveAttribute('data-result', 'passed', VERDICT_WAIT);

  // A line that cannot be converted is reported, and the user's code is not overwritten.
  await page.getByTestId('tab-code').click();
  const edited = `${(await code.inputValue()).replace(/\}\);\s*$/, '')}  await page.mouse.wheel(0, 200);\n});\n`;
  await code.fill(edited);
  await page.getByTestId('code-check').click();
  await expect(page.getByTestId('cannot-convert')).toContainText('page.mouse.wheel');
  await expect(code).toHaveValue(edited);

  // Plain language to code.
  await page.getByTestId('tab-steps').click();
  await page.getByTestId('plan-open').click();
  const plan = page.getByTestId('plan-edit');
  await plan.fill(`${await plan.inputValue()}\nCheck that "Order placed" is not visible`);
  await page.getByTestId('plan-check').click();
  await expect(page.getByTestId('proposal').getByTestId('diff')).toContainText("expectStaysHidden(page, 'Order placed', { first: true");
  expect(errors).toEqual([]);
});

test('explore, suggested scenarios, the library, the glossary and Home work together', async ({ page }) => {
  test.setTimeout(240_000);
  const errors = watchErrors(page);
  await openLab(page, 'en');

  // Home is honest when nothing was run yet.
  await page.getByTestId('nav-home').click();
  await expect(page.getByTestId('home-release')).toHaveAttribute('data-release', 'needs-review');
  await expect(page.locator('[data-reason="nothing-saved"]')).toBeVisible();

  // Scenarios: suggested with a type and a reason; accept one, reject one, run one.
  await page.getByTestId('nav-lab').click();
  await page.getByTestId('qa-suggest').click();
  const scenarios = page.getByTestId('scenarios').locator('[data-scenario]');
  await expect(scenarios.first()).toBeVisible();
  expect(await scenarios.count()).toBeGreaterThan(10);
  for (const type of ['automation', 'manual', 'first-manual']) await expect(page.getByTestId('scenarios').locator(`[data-type="${type}"]`).first()).toBeVisible();
  const automated = page.getByTestId('scenarios').locator('[data-scenario][data-type="automation"]');
  await automated.nth(1).getByTestId('scenario-reject').click();
  await automated.first().getByTestId('scenario-accept').click();
  await automated.first().getByTestId('scenario-run').click();
  await expect(page.getByTestId('verdict')).toBeVisible(VERDICT_WAIT);
  // Accepting a scenario already saved it to the library; its run is recorded there.
  await expect(page.getByTestId('saved')).toBeVisible();

  // A failing example is saved too, so Home has something broken to show.
  await page.locator('[data-sample="en-expired-coupon"]').click();
  await expect(page.getByTestId('verdict').last()).toHaveAttribute('data-result', 'failed', VERDICT_WAIT);
  await page.getByTestId('save-test').last().click();

  await page.getByTestId('nav-home').click();
  await expect(page.getByTestId('home-release')).toHaveAttribute('data-release', 'no-go');
  await expect(page.getByTestId('home-broken')).toContainText('This coupon has expired');

  // Library: the saved tests are listed, survive a reload, export, reset and import.
  await page.getByTestId('nav-library').click();
  const rows = page.getByTestId('library-table').locator('tbody tr');
  await expect(rows).toHaveCount(2);
  await page.reload();
  await expect(rows).toHaveCount(2);
  const download = page.waitForEvent('download');
  await page.getByTestId('library-export').click();
  const file = await (await download).path();
  await page.getByTestId('library-reset').click();
  await page.getByTestId('library-reset-yes').click();
  await expect(page.getByTestId('library-empty')).toBeVisible();
  await page.getByTestId('library-import').setInputFiles(file);
  await expect(rows).toHaveCount(2);

  // Glossary: the project's own word for a button is used from then on.
  await page.getByTestId('glossary-term').fill('the green one');
  await page.getByTestId('glossary-kind').selectOption('button');
  await page.getByTestId('glossary-value').fill('Checkout');
  await page.getByTestId('glossary-add').click();
  await expect(page.getByTestId('glossary-list')).toContainText('the green one');
  await page.getByTestId('nav-lab').click();
  await say(page, 'Add one item, open the cart, press the green one and check that "Please log in to checkout" is visible');
  await expect(page.getByTestId('verdict')).toHaveAttribute('data-result', 'passed', VERDICT_WAIT);

  // Replay: step back and forward through the recorded evidence.
  await page.getByTestId('tab-evidence').click();
  await expect(page.getByTestId('replay-position')).toBeVisible();
  const before = await page.getByTestId('replay-position').textContent();
  await page.getByTestId('replay-prev').click();
  await expect(page.getByTestId('replay-position')).not.toHaveText(before ?? '');

  // Explore: walks the real app and reports what it found; it can be stopped.
  await page.getByTestId('qa-explore').click();
  await page.getByTestId('explore-quick').click();
  await expect(page.getByTestId('explore-progress')).toBeVisible();
  await expect(page.getByTestId('explore-done')).toBeVisible({ timeout: 200_000 });
  expect(errors).toEqual([]);
});

test('a finding from exploring shows its steps, what the screen showed and where it comes from', async ({ page }) => {
  // Exploring alone takes about 55 seconds here, so the default minute left no room on a slower computer.
  test.setTimeout(240_000);
  const errors = watchErrors(page);
  // The clinic with one seeded bug: only the first appointment is counted in the fees.
  await openLab(page, 'en', 'app=mawid&bugs=B3');
  await page.getByTestId('qa-explore').click();
  await page.getByTestId('explore-quick').click();
  await expect(page.getByTestId('explore-done')).toBeVisible({ timeout: 200_000 });
  await page.getByTestId('tab-issues').click();
  const finding = page.locator('[data-issue="finding"]').first();
  await expect(finding).toContainText('do not add up');
  await expect(finding.getByTestId('issue-evidence')).toContainText('Fees');
  await expect(finding.locator('[data-basis="general"]')).toBeVisible();
  await expect(finding.locator('ol li').first()).toBeAttached();
  expect(errors).toEqual([]);
});

test('the second demo app is tested by the same engine, in Arabic', async ({ page }) => {
  const errors = watchErrors(page);
  await openLab(page, 'ar', 'app=mawid');
  await say(page, 'سجل دخول واحجز موعدين وتأكد إن المبلغ المطلوب 350 ريال');
  await expect(page.getByTestId('verdict')).toHaveAttribute('data-result', 'passed', VERDICT_WAIT);
  await expect(page.frameLocator('[data-testid="app-frame"]').getByText('350 ريال').first()).toBeVisible();
  expect(errors).toEqual([]);
});

test('language, theme and pages work with the keyboard and without errors', async ({ page }, info) => {
  const errors = watchErrors(page);
  await openLab(page, 'en');
  await page.getByTestId('lang-switch').click();
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  await expect(page.getByTestId('run-button')).toHaveText('اختبر هذا');
  await page.getByTestId('theme-switch').click();
  const theme = await page.locator('html').getAttribute('data-theme');
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', theme!);
  await expect(page.locator('html')).toHaveAttribute('lang', 'en'); // the init script pins the saved choice

  await page.getByTestId('tab-steps').focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByTestId('tab-code')).toBeFocused();
  await expect(page.getByTestId('tab-code')).toHaveAttribute('aria-selected', 'true');

  await page.getByTestId('nav-later').click();
  await expect(page.getByRole('heading', { level: 1, name: 'Coming later' })).toBeVisible();
  await expect(page.locator('#lab')).toBeHidden();
  await page.getByTestId('nav-quality').click();
  await expect(page.getByTestId('quality-table').locator('tbody tr').first()).toBeVisible();
  // The first-try scores of the new sentences are published as they are, missed target included.
  await expect(page.getByTestId('quality-fresh').locator('tbody tr')).toHaveCount(4);
  await expect(page.locator('[data-measure="fresh-handled"] [data-met="false"]')).toBeVisible();
  await expect(page.getByTestId('quality-disclaimer')).toBeVisible();
  // Every target of the spec stands in one table, first on the page, with what was missed shown as missed.
  await expect(page.getByTestId('quality-final-table').locator('tbody tr')).toHaveCount(14);
  await expect(page.getByTestId('quality-final-table').locator('[data-met="false"]').first()).toBeVisible();
  // The held-out exam: the page shows exactly what the stored runs say, side by side, missed targets included.
  for (const [run, file] of [['1', 'held-out'], ['2', 'held-out-run-2'], ['3', 'held-out-run-3']] as const) {
    const held = (await (await page.request.get(`./quality/${file}.json`)).json()) as { measures: Array<{ id: string; met?: boolean }> };
    await expect(page.getByTestId('quality-held-table').locator(`tbody [data-run="${run}"]`)).toHaveCount(held.measures.length);
    await expect(page.getByTestId('quality-held-table').locator(`[data-run="${run}"] [data-met="false"]`)).toHaveCount(held.measures.filter((m) => m.met === false).length);
  }
  // The later scores repeat the same cases: the page says so.
  await expect(page.getByTestId('quality-held-repeat')).toBeVisible();
  await expect(page.getByTestId('quality-held-moved').locator('tbody tr')).toHaveCount(4);
  for (const each of await page.getByTestId('quality-held-table').locator('details summary').all()) await each.click();
  // The local engine's comparison with the Lab, and the real-site runs, are published from real files.
  await expect(page.getByTestId('quality-engine').locator('tbody tr')).toHaveCount(3);
  await expect(page.getByTestId('quality-engine-missed')).toBeVisible();
  await expect(page.getByTestId('quality-sites').locator('tbody tr')).toHaveCount(3);
  // The real-site proof uses checks that did not already hold before the press: none is marked weak.
  await expect(page.getByTestId('quality-check-new')).toHaveCount(3);
  await expect(page.getByTestId('quality-weak')).toHaveCount(0);
  // The login test on the practice page, in Arabic and in English: the password was found nowhere it must not be.
  await expect(page.getByTestId('quality-login').locator('tbody tr')).toHaveCount(2);
  await expect(page.locator('[data-testid="quality-password"][data-found="false"]')).toHaveCount(2);
  // Every possible problem on the three sites was reviewed, and the gaps found after the first report are listed.
  await expect(page.getByTestId('quality-findings').locator('tbody tr')).toHaveCount(3);
  await expect(page.getByTestId('quality-gaps').locator('li')).toHaveCount(3);
  // Each site's findings open in place; their long code-like names wrap instead of widening the page.
  for (const each of await page.getByTestId('quality-findings').locator('details summary').all()) await each.click();
  await expect(page.getByTestId('quality-findings').locator('details[open] li')).toHaveCount(17);
  // Wide tables scroll inside their own box; the page itself never scrolls sideways, at any width.
  const sideways = (): Promise<number> => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(await sideways()).toBeLessThanOrEqual(1);
  // The phone project is 412 px wide; a small phone is 375 px, and a long address in a finding must wrap there too.
  if (info.project.name === 'phone') {
    await page.setViewportSize({ width: 375, height: 812 });
    expect(await sideways()).toBeLessThanOrEqual(1);
  }
  await page.getByTestId('nav-runs').click();
  await expect(page.getByRole('heading', { level: 1, name: 'Cloud runs' })).toBeVisible();
  const expectedCommit = process.env.QA_EXPECT_COMMIT;
  if (expectedCommit) {
    await expect(page.getByTestId('cloud-commit')).toHaveText(expectedCommit.slice(0, 7));
    await expect(page.getByTestId('cloud-date')).not.toBeEmpty();
  } else {
    await expect(page.getByTestId('cloud-empty').or(page.getByTestId('cloud-totals'))).toBeVisible();
  }
  await page.getByTestId('nav-lab').click();
  await expect(page.locator('#lab')).toBeVisible();
  expect(errors).toEqual([]);
});

test('the demo apps work on their own in Arabic', async ({ page }) => {
  await page.goto('demo/shop/?lang=ar#/cart');
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  await expect(page.getByText('سلتك فارغة')).toBeVisible();
  await page.goto('demo/clinic/?lang=ar#/mine');
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  await expect(page.getByText('ما عندك مواعيد')).toBeVisible();
});
