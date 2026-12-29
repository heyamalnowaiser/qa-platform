import { describe, expect, it } from 'vitest';
import type { ResolvedLocator, RunResult, TestCase } from '@qa/core';
import { parsePlaywright } from './parse';
import { generatePlaywright } from './playwright';

const test: TestCase = {
  id: 't-sync',
  title: 'Coupon',
  locale: 'en',
  appId: 'app',
  startPath: 'demo/shop/?lang=en#/',
  source: 'x',
  steps: [
    { id: 's1', kind: 'open', source: 'open cart', pageId: 'cart', path: 'demo/shop/?lang=en#/cart' },
    { id: 's2', kind: 'fill', source: 'type', target: { name: 'Coupon code' }, value: 'SAVE10' },
    { id: 's3', kind: 'click', source: 'click', target: { name: 'Apply' } },
    { id: 's4', kind: 'expectValue', source: 'total', label: 'Total', expected: { number: 94.5, unit: 'SAR' } },
    { id: 's5', kind: 'expectHidden', source: 'no error', text: 'Error' },
  ],
};
const code = generatePlaywright(test).code;

describe('parsePlaywright (code back to steps)', () => {
  it('reads untouched code back as the same steps', () => {
    const parsed = parsePlaywright(code, test, code);
    expect(parsed.unchanged).toBe(true);
    expect(parsed.problems).toEqual([]);
    expect(parsed.steps.map((s) => (s.kind === 'keep' ? s.from.id : s.kind))).toEqual(['s1', 's2', 's3', 's4', 's5']);
  });

  it('turns an edited value and a new check into steps and keeps the rest', () => {
    const edited = code.replace(".fill('SAVE10')", ".fill('NOPE')").replace(/\}\);\n$/, "  await expect(page.getByText('Coupon not found')).toBeVisible();\n});\n");
    const parsed = parsePlaywright(edited, test, code);
    expect(parsed.problems).toEqual([]);
    expect(parsed.steps[1]).toEqual({ kind: 'fill', name: 'Coupon code', value: 'NOPE' });
    expect(parsed.steps.at(-1)).toEqual({ kind: 'expectVisible', text: 'Coupon not found' });
    expect(parsed.steps.filter((s) => s.kind === 'keep')).toHaveLength(4);
  });

  it('notices a removed line', () => {
    const edited = code
      .split('\n')
      .filter((line) => !line.includes('expectStaysHidden(page, '))
      .join('\n');
    const parsed = parsePlaywright(edited, test, code);
    expect(parsed.problems).toEqual([]);
    expect(parsed.steps).toHaveLength(4);
  });

  it('reports a line it cannot convert instead of guessing', () => {
    const edited = code.replace(/\}\);\n$/, "  await page.mouse.wheel(0, 400);\n  console.log('hi');\n});\n");
    const parsed = parsePlaywright(edited, test, code);
    expect(parsed.problems.map((p) => p.text)).toEqual(['await page.mouse.wheel(0, 400);', "console.log('hi');"]);
    expect(parsed.problems[0]?.line).toBeGreaterThan(40);
  });

  it('reports code added outside the test, and unescapes quotes', () => {
    const edited = `import fs from 'node:fs';\n${code}`.replace(".fill('SAVE10')", ".fill('it\\'s')");
    const parsed = parsePlaywright(edited, test, code);
    expect(parsed.problems.map((p) => p.text)).toEqual(["import fs from 'node:fs';"]);
    expect(parsed.steps[1]).toMatchObject({ kind: 'fill', value: "it's" });
  });
});

describe('choices, drawn boxes and twins', () => {
  const steps: TestCase['steps'] = [
    { id: 's1', kind: 'fill', source: 'choose', target: { name: 'City' }, value: 'Riyadh' },
    { id: 's2', kind: 'click', source: 'tick', target: { name: 'I agree' } },
    { id: 's3', kind: 'fill', source: 'type', target: { name: 'Email' }, value: 'a' },
  ];
  const locators: ResolvedLocator[] = [
    { strategy: 'role', role: 'combobox', name: 'City', exact: true },
    { strategy: 'label', label: 'I agree', exact: true },
    { strategy: 'label', label: 'Email', exact: true, nth: 1 },
  ];
  const run: RunResult = {
    testId: 't', driver: 'in-page', startedAt: 0, finishedAt: 1,
    attempts: [{ number: 1, outcome: { result: 'passed', reason: 'all-checks-held' }, steps: steps.map((step, index) => ({ stepId: step.id, index, kind: step.kind, status: 'ok', note: { code: 'x', params: {} }, startedAt: 0, durationMs: 1, locator: locators[index]!, evidence: { takenAt: 0, url: '', title: '', visibleText: '' } })) }],
    verdict: { result: 'passed', reason: 'all-checks-held', cause: null, expectations: [], citedAttempt: 1, attempts: 1 },
  };

  it('are written as Playwright does them, and read back when edited', () => {
    const list = { ...test, steps };
    const written = generatePlaywright(list, run).code;
    expect(written).toContain("await page.getByRole('combobox', { name: 'City', exact: true }).selectOption('Riyadh');");
    expect(written).toContain("await page.getByLabel('I agree', { exact: true }).dispatchEvent('click');");
    expect(written).toContain("await page.getByLabel('Email', { exact: true }).nth(1).fill('a');");
    const edited = written.replace("selectOption('Riyadh')", "selectOption('Jeddah')").replace("'I agree'", "'I accept'").replace("fill('a')", "fill('b')");
    const parsed = parsePlaywright(edited, list, written);
    expect(parsed.problems).toEqual([]);
    expect(parsed.steps).toEqual([{ kind: 'fill', name: 'City', value: 'Jeddah' }, { kind: 'click', name: 'I accept' }, { kind: 'fill', name: 'Email', value: 'b' }]);
  });
});
