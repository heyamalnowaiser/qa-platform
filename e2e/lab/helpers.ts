import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { expect, type Page } from '@playwright/test';

// The evidence snapshot is shown in an iframe with sandbox="" so it can never run code.
// Playwright itself tries to inject its helper into every frame, and Chrome logs that
// one blocked attempt. A normal browser shows no such message (checked by hand in
// Stage 1), so exactly this text, for exactly this frame, is not counted.
const PLAYWRIGHT_SANDBOX_NOISE = "Blocked script execution in 'about:srcdoc' because the document's frame is sandboxed and the 'allow-scripts' permission is not set.";

/** Collects console errors and uncaught exceptions; tests assert there are none. */
export function watchErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error' && message.text() !== PLAYWRIGHT_SANDBOX_NOISE) errors.push(message.text());
  });
  page.on('pageerror', (error) => errors.push(String(error)));
  return errors;
}

export async function openLab(page: Page, locale: 'en' | 'ar', query = ''): Promise<void> {
  // Init scripts run in every frame; the sandboxed evidence frame has no storage, so only the top page is touched.
  await page.addInitScript((value) => {
    if (window.top === window) window.localStorage.setItem('qa-platform:locale', value);
  }, locale);
  await page.goto(query ? `./?${query}` : './');
  await expect(page.locator('html')).toHaveAttribute('lang', locale);
  await expect(page.locator('html')).toHaveAttribute('dir', locale === 'ar' ? 'rtl' : 'ltr');
}

export async function say(page: Page, text: string): Promise<void> {
  await page.getByTestId('test-input').fill(text);
  await page.getByTestId('run-button').click();
}

export const VERDICT_WAIT = { timeout: 60_000 };

/** Nothing on the page is wider than the window, also with every fold open. */
export const noSideScroll = async (page: Page): Promise<void> => {
  await page.evaluate(() => document.querySelectorAll('details').forEach((one) => (one.open = true)));
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
};

const AXE = readFileSync(createRequire(import.meta.url).resolve('axe-core/axe.min.js'), 'utf8');
export interface RuleProblem {
  id: string;
  nodes: string[];
}
/** What the automatic rules of axe-core find on the page as it is now: WCAG 2.0 to 2.2, A and AA, and good practice. */
export const ruleProblems = async (page: Page): Promise<RuleProblem[]> => {
  await page.evaluate(AXE);
  return page.evaluate(async () => {
    const { axe } = window as unknown as { axe: { run: (context: unknown, options: unknown) => Promise<{ violations: Array<{ id: string; nodes: Array<{ target: unknown[]; failureSummary: string }> }> }> } };
    const found = await axe.run({ exclude: ['iframe'] }, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'] }, rules: { 'target-size': { enabled: true } }, iframes: false });
    return found.violations.map((one) => ({ id: one.id, nodes: one.nodes.slice(0, 4).map((node) => `${node.target.join(' ')}: ${node.failureSummary.split('\n').slice(1, 3).join(' ').trim()}`) }));
  });
};
