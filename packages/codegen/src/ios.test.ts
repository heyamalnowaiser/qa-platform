import { type RunResult, type Step, type TestCase } from '@qa/core';
import { describe, expect, it } from 'vitest';
import { generateIos } from './ios';

const APP = { id: 'demo.app' };
const draft: Array<Omit<Step, 'id'>> = [
  { kind: 'open', source: 'Open', pageId: 'login', path: 'demo://app/login' } as Step,
  { kind: 'fill', source: 'Type a hidden value', target: { name: 'Password' }, value: 'Zx9-abc7' } as Step,
  { kind: 'click', source: "Tap \"it's\"\nprocess.exit()", target: { name: "it's" } } as Step,
  { kind: 'longPress', source: 'Hold', target: { name: 'Trip' } } as Step,
  { kind: 'swipe', source: 'Swipe', target: { name: 'Trip' }, direction: 'left' } as Step,
  { kind: 'scroll', source: 'Scroll', to: 'end' } as Step,
  { kind: 'pressKey', source: 'Search', key: 'search' } as Step,
  { kind: 'rotate', source: 'Turn', to: 'landscape' } as Step,
  { kind: 'background', source: 'Leave', seconds: 3 } as Step,
  { kind: 'network', source: 'Cut the network', online: false } as Step,
  { kind: 'expectVisible', source: 'Check', text: "'); process.exit(); ('" } as Step,
  { kind: 'expectHidden', source: 'Check', text: 'Gone' } as Step,
  { kind: 'expectValue', source: 'Check', label: 'Total', expected: { number: 3 } } as Step,
  { kind: 'expectKeyboard', source: 'Check', shown: true } as Step,
  { kind: 'expectOrder', source: 'Check', first: 'A', second: 'B', direction: 'rtl' } as Step,
];
const steps = draft.map((step, i) => ({ ...step, id: `s${i + 1}` }) as Step);
const test: TestCase = { id: 'login-en', title: "It's\n*/ fine", locale: 'en', appId: 'demo', startPath: 'demo://app/login', source: steps.map((s) => s.source).join('\n'), steps };
const evidence = { takenAt: 0, url: '', title: '', visibleText: '' };
const locator = { strategy: 'native' as const, using: '-ios class chain' as const, value: '**/XCUIElementTypeButton[`label == "it\'s" AND visible == 1`]' };
const records = steps.map((step, index) => ({
  stepId: step.id, index, kind: step.kind, status: 'ok' as const, startedAt: 0, durationMs: 1, evidence,
  note: { code: step.kind === 'fill' ? 'filled-secret' : 'x', params: {} },
  ...('target' in step ? { locator } : {}),
}));
const runOf = (over: Partial<RunResult> = {}): RunResult => ({
  testId: test.id, driver: 'ios', startedAt: 0, finishedAt: 1,
  attempts: [{ number: 1, steps: records, outcome: { result: 'passed', reason: 'all-checks-held' } }],
  verdict: { result: 'passed', reason: 'all-checks-held', cause: null, expectations: [], citedAttempt: 1, attempts: 1 },
  ...over,
});

describe('iOS code', () => {
  const { code, fileName } = generateIos(test, runOf(), APP);

  it('is a module that parses with every kind of step, with hostile texts kept inside strings', () => {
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
    expect(code).toContain('\'-ios class chain:**/XCUIElementTypeButton[`label == "it\\\'s" AND visible == 1`]\'');
  });

  it('is only written from a passing iOS run, and never for a Back button', () => {
    expect(() => generateIos(test, runOf({ driver: 'android' }), APP)).toThrow();
    expect(() => generateIos(test, runOf({ verdict: { ...runOf().verdict, result: 'failed' } }), APP)).toThrow();
    const back = { ...test, steps: [{ id: 's1', kind: 'pressKey', source: 'Back', key: 'back' } as Step] };
    expect(() => generateIos(back, runOf(), APP)).toThrow('no Back button');
  });

  it('reads a real iOS screen without the keyboard and without what is out of sight', () => {
    const helpers = /const tidy[\s\S]*?const has/.exec(code)?.[0].replace(/const has$/, '') ?? '';
    const texts = new Function(`${helpers}; return texts;`)() as (source: string) => string[];
    const line = (type: string, more: string): string => `<XCUIElementType${type} type="XCUIElementType${type}" ${more} enabled="true" x="0" y="0" width="9" height="9">`;
    const source = `${line('Application', 'label="Rihla" visible="true"')}<XCUIElementTypeWindow type="XCUIElementTypeWindow" visible="true">${line('StaticText', 'label="Tom &amp; Sara" value="Tom &amp; Sara" visible="true"')}${line('StaticText', 'label="Far away" visible="false"')}${line('TextField', 'label="" value="City" placeholderValue="City" visible="true"')}<XCUIElementTypeWindow type="XCUIElementTypeWindow" visible="true">${line('Button', 'label="Suggested" visible="true"')}<XCUIElementTypeKeyboard type="XCUIElementTypeKeyboard" visible="true">`;
    expect(texts(source)).toContain('Tom & Sara');
    for (const word of ['Far away', 'City', 'Suggested']) expect(texts(source)).not.toContain(word);
  });
});
