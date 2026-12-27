import type { RunResult, TestCase } from '@qa/core';
import { stepsMark } from '@qa/proof';
import type { SavedRun, SavedTest, Workspace } from './workspace';

/** Which pages a test was on, as its passing runs recorded it. The change-aware selection reads nothing else about a website. */

export const PAGES_KEPT = 40;

/** Path and hash route without the query, which holds values and not the page. */
const cleaned = (url: string): string => {
  const hashAt = url.indexOf('#');
  const path = (hashAt === -1 ? url : url.slice(0, hashAt)).split('?')[0] ?? '';
  const hash = hashAt === -1 ? '' : url.slice(hashAt).split('?')[0] ?? '';
  return `${path}${/^#!?\//.test(hash) ? hash : ''}`.slice(0, 500);
};

/** Null when a step left no address, or when there are more pages than are kept: half a list would skip a test wrongly. */
export function visitedPages(run: RunResult): string[] | null {
  const steps = run.attempts.find((one) => one.number === run.verdict.citedAttempt)?.steps ?? [];
  const pages = [...new Set(steps.map((step) => cleaned(step.evidence.url)))];
  return pages.length === 0 || pages.length > PAGES_KEPT || pages.includes('') ? null : pages;
}

export const cleanPages = (value: unknown): string[] | undefined => (Array.isArray(value) && value.length > 0 && value.length <= PAGES_KEPT && value.every((one): one is string => typeof one === 'string' && one !== '' && one.length <= 500) ? value : undefined);

const wordsOf = (test: TestCase): string[] =>
  test.steps.flatMap((step) => {
    if ('target' in step) return [step.target.name];
    if (step.kind === 'expectVisible' || step.kind === 'expectHidden') return [step.text];
    if (step.kind === 'expectValue') return [step.label];
    return [];
  });

/** The pages of the newest passing run with the steps the test has now. */
const pagesOf = (saved: SavedTest): readonly string[] | null => {
  const passed = saved.history.filter((run: SavedRun) => run.result === 'passed' && run.pages && run.steps === stepsMark(saved.test)).at(-1);
  return passed?.pages ?? null;
};

/**
 * The saved tests of an app and its pages, both by the same kind of address: "cart" for "/shop/#/cart" and for "/cart".
 * `routes` are the pages of the profile. Tests without steps cannot be run and are left to the caller.
 */
export function testsAndPages(ws: Workspace, appId: string, routes: readonly string[], basePath: string): { tests: Array<{ id: string; title: string; pages: string[] | null; words: string[] }>; routes: string[] } {
  const saved = ws.tests.filter((one) => one.appId === appId && one.test.steps.length > 0).map((one) => ({ one, pages: pagesOf(one) }));
  // The page that carries the hash routes is their start page, also when it was opened without one.
  const starts = new Set(saved.flatMap(({ pages }) => (pages ?? []).filter((page) => page.includes('#')).map((page) => page.split('#')[0] ?? '')));
  const key = (address: string): string => {
    const clean = cleaned(address);
    const [path = '', hash] = clean.split('#');
    if (hash !== undefined) return hash.replace(/^!?\/+|\/+$/g, '');
    if (starts.has(path) || (basePath !== '' && path.endsWith(`/${basePath}`))) return '';
    return path.replace(/^\/+|\/+$/g, '');
  };
  return { tests: saved.map(({ one, pages }) => ({ id: one.id, title: one.title, pages: pages && [...new Set(pages.map(key))], words: wordsOf(one.test) })), routes: [...new Set(routes.map(key))] };
}
