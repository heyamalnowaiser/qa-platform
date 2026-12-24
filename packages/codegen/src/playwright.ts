import { CONFIRM_MS, HIDDEN_POLL_MS, HIDDEN_SETTLE_MS, QUIET_MS, SETTLE_CAP_MS, valuePattern, type ResolvedLocator, type RunResult, type Step, type StepRecord, type TestCase } from '@qa/core';

/** Turns a test (ideally with a passing run) into a Playwright replay script that needs no AI. */

export function quoteJs(text: string): string {
  return `'${text
    .replace(/\\/g, '\\\\')
    .replace(/'/g, "\\'")
    .replace(/\n/g, '\\n')
    .replace(/\r/g, '\\r')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029')}'`;
}

function comment(text: string): string {
  return text.replace(/[\r\n\u2028\u2029]+/g, ' ');
}

export function locatorCode(locator: ResolvedLocator): string {
  switch (locator.strategy) {
    case 'role': {
      const base = `page.getByRole(${quoteJs(locator.role)}, { name: ${quoteJs(locator.name)}, exact: ${locator.exact} })`;
      return locator.nth === undefined ? base : `${base}.nth(${locator.nth})`;
    }
    case 'label':
      return `page.getByLabel(${quoteJs(locator.label)}, { exact: ${locator.exact} })`;
    case 'placeholder':
      return `page.getByPlaceholder(${quoteJs(locator.text)}, { exact: ${locator.exact} })`;
    case 'text':
      return `page.getByText(${quoteJs(locator.text)})`;
    case 'labelled-value':
      return labelHolder(locator.label);
    case 'native':
      throw new Error('This locator belongs to a phone app and has no Playwright form');
  }
}

/** The element that holds a label and its value: the label's parent. The Lab reads the same element. */
function labelHolder(label: string): string {
  return `page.getByText(${quoteJs(label)}, { exact: true }).filter({ visible: true }).first().locator('xpath=..')`;
}

export const HIDDEN_HELPER_NAME = 'expectStaysHidden';

/**
 * "Not visible" means the text stays absent for the whole settle time, so a
 * message that arrives late is still caught. The Lab's in-page driver runs
 * this exact loop with the same two numbers, so both give the same verdict.
 */
export const HIDDEN_HELPER = [
  '// The same rule the QA Platform Lab uses: the text must stay absent for the whole settle time.',
  `async function ${HIDDEN_HELPER_NAME}(page: Page, text: string): Promise<void> {`,
  '  const found = page.getByText(text).filter({ visible: true });',
  `  const deadline = Date.now() + ${HIDDEN_SETTLE_MS};`,
  '  for (;;) {',
  '    expect(await found.count(), `"${text}" should not be visible`).toBe(0);',
  '    if (Date.now() >= deadline) break;',
  `    await page.waitForTimeout(${HIDDEN_POLL_MS});`,
  '  }',
  '}',
];

export const SETTLE_HELPER_NAME = 'settle';
export const SETTLE_LINE = `await ${SETTLE_HELPER_NAME}(page);`;
export const WATCH_HELPER_NAME = 'watchClicks';
export const WATCH_LINE = `await ${WATCH_HELPER_NAME}(page);`;
export const CONFIRM_HELPER_NAME = 'confirmed';
export const CONFIRM_LINE = `await ${CONFIRM_HELPER_NAME}(page);`;

/** Lines the generator adds around steps. They belong to the step next to them and are not steps of their own. */
export const HELPER_LINES: ReadonlySet<string> = new Set([SETTLE_LINE, WATCH_LINE, CONFIRM_LINE]);

/**
 * The same rule the Lab's in-page driver follows (see CONFIRM_MS in @qa/core):
 * the page is watched from just before every click; a click is finished when the
 * page has changed and gone still; a click the page never reacts to is "silent",
 * and a check that holds after a silent click is not a pass but inconclusive.
 */
export const WATCH_HELPER = [
  '// The same rules the QA Platform Lab uses. The page is watched from just before every click,',
  '// so a check can tell the app\'s reaction from the screen as it was before the click.',
  `async function ${WATCH_HELPER_NAME}(page: Page): Promise<void> {`,
  '  await page.addInitScript(() => {',
  '    const state = { at: 0, changes: 0, last: 0 };',
  '    (window as unknown as { __qaWatch: typeof state }).__qaWatch = state;',
  '    new MutationObserver(() => {',
  '      state.changes += 1;',
  '      state.last = Date.now();',
  '    }).observe(document, { childList: true, subtree: true, attributes: true, characterData: true });',
  '    window.addEventListener(',
  "      'click',",
  '      () => {',
  '        state.at = Date.now();',
  '        state.changes = 0;',
  '      },',
  '      true,',
  '    );',
  '  });',
  '}',
  '',
  '// Pages whose last click showed no reaction at all.',
  'const silent = new WeakSet<Page>();',
];

export const SETTLE_HELPER = [
  '// After a click: wait until the page has started changing and has then gone still.',
  `// If it shows no change at all within ${CONFIRM_MS} ms, the click was silent.`,
  `async function ${SETTLE_HELPER_NAME}(page: Page): Promise<void> {`,
  '  let reacted = true;',
  '  try {',
  '    reacted = await page.evaluate(',
  '      ([confirm, quiet, cap]) =>',
  '        new Promise<boolean>((resolve) => {',
  '          const state = (window as unknown as { __qaWatch?: { at: number; changes: number; last: number } }).__qaWatch;',
  '          // A new document since the click: the click loaded a page, and that is a reaction.',
  '          if (!state || state.at === 0) return resolve(true);',
  '          let first = 0;',
  '          const tick = (): void => {',
  '            const now = Date.now();',
  '            if (state.changes > 0) {',
  '              first = first || now;',
  "              const busy = document.querySelector('[aria-busy=\"true\"]') !== null;",
  '              if ((now - state.last >= quiet && !busy) || now - first >= cap) return resolve(true);',
  '            } else if (now - state.at >= confirm) return resolve(false);',
  '            setTimeout(tick, 20);',
  '          };',
  '          tick();',
  '        }),',
  `      [${CONFIRM_MS}, ${QUIET_MS}, ${SETTLE_CAP_MS}] as const,`,
  '    );',
  '  } catch {',
  '    // The click loaded a new page; wait for that page instead.',
  "    await page.waitForLoadState('load');",
  '  }',
  '  if (reacted) silent.delete(page);',
  '  else silent.add(page);',
  '}',
];

export const CONFIRM_HELPER = [
  '// A check that holds after a silent click only describes the screen from before the click.',
  '// That is not a pass: the test stops here as inconclusive (Playwright reports it as skipped).',
  `async function ${CONFIRM_HELPER_NAME}(page: Page): Promise<void> {`,
  "  test.skip(silent.has(page), 'Inconclusive: the check held, but the app showed no reaction to the click before it.');",
  '}',
];

/** Used only when no run recorded how the element was found. */
function fallbackLocator(step: Step): string {
  if (step.kind === 'click') {
    const name = quoteJs(step.target.name);
    return `page.getByRole('button', { name: ${name} }).or(page.getByRole('link', { name: ${name} })).first()`;
  }
  if (step.kind === 'fill') return `page.getByLabel(${quoteJs(step.target.name)})`;
  return 'page';
}

/** The environment variable a never-saved value is read from in exported code. */
export function secretName(step: Step): string {
  return `QA_SECRET_${step.id.replace(/[^a-z0-9]/gi, '_').toUpperCase()}`;
}

function stepCode(step: Step, record: StepRecord | undefined, afterClick: boolean): string {
  // Before the first click there is nothing to confirm.
  const confirm = afterClick ? `\n${CONFIRM_LINE}` : '';
  switch (step.kind) {
    case 'open':
      return `await page.goto(${quoteJs(step.path)});`;
    case 'click':
      return `await ${record?.locator ? locatorCode(record.locator) : fallbackLocator(step)}.click();\n${SETTLE_LINE}`;
    case 'fill':
      // A value that is asked for at each run is never written down: the script reads it from the environment.
      return `await ${record?.locator ? locatorCode(record.locator) : fallbackLocator(step)}.fill(${step.secret === 'ask' ? `process.env.${secretName(step)} ?? ''` : quoteJs(step.value)});`;
    case 'expectVisible':
      return `await expect(page.getByText(${quoteJs(step.text)}).filter({ visible: true }).first()).toBeVisible();${confirm}`;
    case 'expectHidden':
      return `await ${HIDDEN_HELPER_NAME}(page, ${quoteJs(step.text)});${confirm}`;
    case 'expectValue':
      return `await expect(${labelHolder(step.label)}).toHaveText(new RegExp(${quoteJs(valuePattern(step.label, step.expected))}, 'i'));${confirm}`;
    case 'observe':
      return '// (This step only showed a person what the app said; it checks nothing.)';
    default:
      // Never skipped: the script stops here, as the Lab does.
      return `throw new Error(${quoteJs(`Only a phone can do this step: ${step.kind}`)});`;
  }
}

export interface PlaywrightCode {
  fileName: string;
  code: string;
  /** False when some locators are best guesses because no passing run backed them. */
  fromPassingRun: boolean;
  /** Each statement line (trimmed) and the step it was written for. */
  stepLines: Array<{ stepId: string; line: string }>;
}

export function generatePlaywright(test: TestCase, run?: RunResult): PlaywrightCode {
  const passing = run && run.verdict.result === 'passed' ? run.attempts.find((a) => a.number === run.verdict.citedAttempt) : undefined;
  const usesHidden = test.steps.some((step) => step.kind === 'expectHidden');
  const usesClick = test.steps.some((step) => step.kind === 'click');
  const firstClick = test.steps.findIndex((step) => step.kind === 'click');
  const usesConfirm = firstClick >= 0 && test.steps.some((step, i) => i > firstClick && (step.kind === 'expectVisible' || step.kind === 'expectHidden' || step.kind === 'expectValue'));
  const lines: string[] = [
    '// Generated by QA Platform. This script replays the test without AI.',
    passing ? '// Locators come from a passing run of the plain-language test below.' : '// No passing run yet: locators are best guesses and may need a review.',
    '// Plain-language source:',
    ...test.source.split(/\r?\n/).map((line) => `//   ${comment(line)}`),
    '// Set `baseURL` in your Playwright config to the site root; paths below are relative to it.',
    usesHidden || usesClick ? "import { expect, test, type Page } from '@playwright/test';" : "import { expect, test } from '@playwright/test';",
    '',
    ...(usesClick ? [...WATCH_HELPER, '', ...SETTLE_HELPER, ''] : []),
    ...(usesConfirm ? [...CONFIRM_HELPER, ''] : []),
    ...(usesHidden ? [...HIDDEN_HELPER, ''] : []),
    `test(${quoteJs(comment(test.title))}, async ({ page }) => {`,
    ...(usesClick ? [`  ${WATCH_LINE}`] : []),
    `  await page.goto(${quoteJs(test.startPath)});`,
  ];
  let clicked = false;
  let lastSource = '';
  const stepLines: Array<{ stepId: string; line: string }> = [];
  for (const [index, step] of test.steps.entries()) {
    if (index === 0 && step.kind === 'open' && step.path === test.startPath) continue;
    if (step.source !== lastSource) {
      lines.push(`  // ${comment(step.source)}`);
      lastSource = step.source;
    }
    if (step.kind === 'fill' && step.secret === 'ask') lines.push(`  // This value is never saved with the test. Set ${secretName(step)} when you run this file.`);
    if (step.kind === 'fill' && step.secret === 'dummy') lines.push('  // A made-up value, not a real password.');
    const [line = '', ...more] = stepCode(step, passing?.steps.find((r) => r.stepId === step.id), clicked).split('\n');
    if (step.kind === 'click') clicked = true;
    if (step.kind !== 'observe') stepLines.push({ stepId: step.id, line });
    lines.push(...[line, ...more].map((text) => `  ${text}`));
  }
  lines.push('});', '');
  const slug = test.id.replace(/[^a-z0-9-]/gi, '-');
  return { fileName: `${slug}.spec.ts`, code: lines.join('\n'), fromPassingRun: passing !== undefined, stepLines };
}
