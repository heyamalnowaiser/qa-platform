import { describe, expect, it } from 'vitest';
import { CONFIRM_MS, HIDDEN_POLL_MS, HIDDEN_SETTLE_MS, QUIET_MS, SETTLE_CAP_MS, type RunResult, type StepRecord, type TestCase } from '@qa/core';
import { parsePlaywright } from './parse';
import { generatePlaywright, locatorCode, quoteJs } from './playwright';

const test: TestCase = {
  id: 't-abc',
  title: "Login isn't broken",
  locale: 'en',
  appId: 'app',
  startPath: 'demo/shop/?lang=en#/',
  source: 'Open the login page, type "x" in "Email", click "Log in", check that "Welcome" is visible',
  steps: [
    { id: 's1', kind: 'open', source: 'Open the login page', pageId: 'login', path: 'demo/shop/?lang=en#/login' },
    { id: 's2', kind: 'fill', source: 'type "x" in "Email"', target: { name: 'Email' }, value: "o'k" },
    { id: 's3', kind: 'click', source: 'click "Log in"', target: { name: 'Log in' } },
    { id: 's4', kind: 'expectVisible', source: 'check that "Welcome" is visible', text: 'Welcome' },
    { id: 's5', kind: 'expectHidden', source: 'check that "Error" is not visible', text: 'Error' },
  ],
};

const record = (stepId: string, index: number, extra: Partial<StepRecord> = {}): StepRecord => ({
  stepId, index, kind: 'click', status: 'ok', note: { code: 'x', params: {} }, startedAt: 0, durationMs: 1,
  evidence: { takenAt: 0, url: '', title: '', visibleText: '' }, ...extra,
});

const passingRun: RunResult = {
  testId: 't-abc', driver: 'in-page', startedAt: 0, finishedAt: 1,
  attempts: [{
    number: 1,
    outcome: { result: 'passed', reason: 'all-checks-held' },
    steps: [
      record('s1', 0),
      record('s2', 1, { locator: { strategy: 'label', label: 'Email', exact: true } }),
      record('s3', 2, { locator: { strategy: 'role', role: 'button', name: 'Log in', exact: true, nth: 1 } }),
      record('s4', 3),
      record('s5', 4),
    ],
  }],
  verdict: { result: 'passed', reason: 'all-checks-held', cause: null, expectations: [], citedAttempt: 1, attempts: 1 },
};

describe('generatePlaywright', () => {
  it('uses the locators recorded by a passing run', () => {
    const { code, fromPassingRun, fileName } = generatePlaywright(test, passingRun);
    expect(fromPassingRun).toBe(true);
    expect(fileName).toBe('t-abc.spec.ts');
    expect(code).toContain("import { expect, test, type Page } from '@playwright/test';");
    expect(code).toContain("test('Login isn\\'t broken', async ({ page }) => {");
    expect(code).toContain("await page.goto('demo/shop/?lang=en#/');");
    expect(code).toContain("await page.goto('demo/shop/?lang=en#/login');");
    expect(code).toContain("await page.getByLabel('Email', { exact: true }).fill('o\\'k');");
    expect(code).toContain("await page.getByRole('button', { name: 'Log in', exact: true }).nth(1).click();\n  await settle(page);");
    expect(code).toContain("await expect(page.getByText('Welcome').filter({ visible: true }).first()).toBeVisible();\n  await confirmed(page);");
    expect(code).toContain("await expectStaysHidden(page, 'Error');\n  await confirmed(page);");
  });

  it('never passes a check on a screen the app did not change: same rule as the Lab', () => {
    const { code } = generatePlaywright(test, passingRun);
    // The page is watched from before the first address is opened, so no click is missed.
    expect(code.indexOf('await watchClicks(page);')).toBeLessThan(code.indexOf("await page.goto('demo/shop/?lang=en#/');"));
    expect(code).toContain('const silent = new WeakSet<Page>();');
    expect(code).toContain("test.skip(silent.has(page), 'Inconclusive:");
    // A test with no click has nothing to confirm and carries none of this.
    const noClick: TestCase = { ...test, steps: [{ id: 's1', kind: 'expectVisible', source: 'see', text: 'Welcome' }] };
    const plain = generatePlaywright(noClick).code;
    expect(plain).not.toContain('confirmed(');
    expect(plain).not.toContain('watchClicks');
  });

  it('waits the same way the Lab does: shared numbers, never a second copy', () => {
    const { code } = generatePlaywright(test, passingRun);
    // "Not visible" keeps watching for the shared settle time, so a late message is caught.
    expect(code).toContain(`const deadline = Date.now() + ${HIDDEN_SETTLE_MS};`);
    expect(code).toContain(`await page.waitForTimeout(${HIDDEN_POLL_MS});`);
    // After a click the script waits for the app to react, with the Lab's numbers.
    expect(code).toContain(`[${CONFIRM_MS}, ${QUIET_MS}, ${SETTLE_CAP_MS}] as const`);
    expect(code).not.toContain('toHaveCount(0)');
  });

  it('checks a labelled value on the element that holds the label, not anywhere on the page', () => {
    const valueTest: TestCase = { ...test, steps: [{ id: 's1', kind: 'expectValue', source: 'total is 105', label: 'Total', expected: { number: 105, unit: 'SAR' } }, { id: 's2', kind: 'observe', source: 'look' }] };
    const { code, stepLines } = generatePlaywright(valueTest);
    expect(code).toContain("page.getByText('Total', { exact: true }).filter({ visible: true }).first().locator('xpath=..')");
    expect(code).toContain('.toHaveText(new RegExp(');
    expect(code).toContain('checks nothing');
    expect(stepLines.map((l) => l.stepId)).toEqual(['s1']);
  });

  it('marks code as a best guess when there is no passing run', () => {
    const { code, fromPassingRun } = generatePlaywright(test);
    expect(fromPassingRun).toBe(false);
    expect(code).toContain('No passing run yet');
  });

  it('cannot be broken out of by text from a page or a user', () => {
    expect(quoteJs("a'b\\c\nd")).toBe("'a\\'b\\\\c\\nd'");
    const evil = generatePlaywright({ ...test, title: "x'); process.exit(1); ('", source: 'line one\nrequire("fs")' });
    expect(evil.code).toContain("test('x\\'); process.exit(1); (\\'', async");
    expect(evil.code).toContain('//   require("fs")');
    expect(locatorCode({ strategy: 'placeholder', text: 'Search', exact: true })).toBe("page.getByPlaceholder('Search', { exact: true })");
  });
});

describe('a secret value in exported code', () => {
  const secretTest: TestCase = {
    ...test,
    steps: [
      { id: 's1', kind: 'fill', source: 'type "......" in "Password"', target: { name: 'Password' }, value: '', secret: 'ask' },
      { id: 's2', kind: 'fill', source: 'type "......" in "PIN"', target: { name: 'PIN' }, value: 'not-a-real-password', secret: 'dummy' },
      { id: 's3', kind: 'click', source: 'click "Log in"', target: { name: 'Log in' } },
    ],
  };

  it('never writes a value that is asked for at each run: the code reads it from the environment', () => {
    const { code, stepLines } = generatePlaywright(secretTest);
    expect(code).toContain("await page.getByLabel('Password').fill(process.env.QA_SECRET_S1 ?? '');");
    expect(code).toContain('// This value is never saved with the test. Set QA_SECRET_S1 when you run this file.');
    expect(stepLines[0]).toEqual({ stepId: 's1', line: "await page.getByLabel('Password').fill(process.env.QA_SECRET_S1 ?? '');" });
  });

  it('says so when a value is made up', () => {
    const { code } = generatePlaywright(secretTest);
    expect(code).toContain('// A made-up value, not a real password.');
    expect(code).toContain("await page.getByLabel('PIN').fill('not-a-real-password');");
  });

  it('an unchanged secret line is read back as the same step, still without a value', () => {
    const { code } = generatePlaywright(secretTest);
    const parsed = parsePlaywright(code, secretTest, code);
    expect(parsed.problems).toEqual([]);
    expect(parsed.unchanged).toBe(true);
  });
});
