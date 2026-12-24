import { type RunResult, type Step, type TestCase } from '@qa/core';
import { describe, expect, it } from 'vitest';
import { generateAndroid } from './android';

const APP = { id: 'demo.app', activity: '.Main' };
const steps: Step[] = [
  { id: 's1', kind: 'open', source: 'Open', pageId: 'login', path: 'demo://app/login' },
  { id: 's2', kind: 'fill', source: 'Type a hidden value', target: { name: 'Password' }, value: 'Zx9-abc7' },
  { id: 's3', kind: 'click', source: "Tap \"it's\"\nprocess.exit()", target: { name: "it's" } },
  { id: 's4', kind: 'expectVisible', source: 'Check', text: "'); process.exit(); ('" },
];
const test: TestCase = { id: 'login-en', title: "It's\n*/ fine", locale: 'en', appId: 'demo', startPath: 'demo://app/login', source: steps.map((s) => s.source).join('\n'), steps };
const evidence = { takenAt: 0, url: '', title: '', visibleText: '' };
const records = steps.map((step, index) => ({
  stepId: step.id, index, kind: step.kind, status: 'ok' as const, startedAt: 0, durationMs: 1, evidence,
  note: { code: step.kind === 'fill' ? 'filled-secret' : 'x', params: {} },
  ...(step.kind === 'fill' ? { locator: { strategy: 'native' as const, using: 'xpath' as const, value: '//android.widget.EditText[@hint="Password"]' } } : {}),
  ...(step.kind === 'click' ? { locator: { strategy: 'native' as const, using: '-android uiautomator' as const, value: 'new UiSelector().text("it\'s")' } } : {}),
}));
const runOf = (over: Partial<RunResult> = {}): RunResult => ({
  testId: test.id, driver: 'android', startedAt: 0, finishedAt: 1,
  attempts: [{ number: 1, steps: records, outcome: { result: 'passed', reason: 'all-checks-held' } }],
  verdict: { result: 'passed', reason: 'all-checks-held', cause: null, expectations: [], citedAttempt: 1, attempts: 1 },
  ...over,
});

describe('Android code', () => {
  const { code, fileName } = generateAndroid(test, runOf(), APP);

  it('is a module that parses, with hostile texts kept inside strings', () => {
    expect(fileName).toBe('login-en.test.mjs');
    const body = code.replace(/^import .*$/gm, '');
    expect(() => new Function(`return async () => {${body}}`)).not.toThrow();
    expect(body.replace(/'(?:[^'\\\n]|\\.)*'/g, "''").replace(/\/\/.*$/gm, '')).not.toContain('process.exit');
  });

  it('never writes a secret down, not even one the driver only recognised while running', () => {
    expect(code).not.toContain('Zx9-abc7');
    expect(code).toContain('process.env.QA_SECRET_S2');
  });

  it('uses the locators the run recorded', () => {
    expect(code).toContain(`'//android.widget.EditText[@hint="Password"]'`);
    expect(code).toContain(`'android=new UiSelector().text("it\\'s")'`);
  });

  it('is only written from a passing Android run', () => {
    expect(() => generateAndroid(test, runOf({ driver: 'in-page' }), APP)).toThrow();
    expect(() => generateAndroid(test, runOf({ verdict: { ...runOf().verdict, result: 'failed' } }), APP)).toThrow();
  });
});
