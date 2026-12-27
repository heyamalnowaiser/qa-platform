import { HELD_CODES, runTest, type Locale, type RunResult, type TestCase } from '@qa/core';
import { stepsMark } from '@qa/proof';
import { languageOf } from './compare';
import { FirstRun, SecondRun, WAIT, type Site, type Waiting } from './driver';
import type { Difference, NoTwin, TwinReport } from './model';

export type TwinEvent = { type: 'first' } | { type: 'twin'; n: number; of: number };

export interface TwinOptions {
  onEvent?: (event: TwinEvent) => void;
  stopped?: () => boolean;
  now?: () => number;
  timing?: Partial<Waiting>;
}

const isHeldCode = (code: string): boolean => (HELD_CODES as readonly string[]).includes(code);
const verdictOf = (run: RunResult): { result: RunResult['verdict']['result']; reason: RunResult['verdict']['reason'] } => ({ result: run.verdict.result, reason: run.verdict.reason });
const keyOf = (one: Difference): string => [one.kind, one.in, one.text, one.other ?? ''].join('\u0001');
const once = (list: readonly Difference[]): Difference[] => [...new Map([...list].reverse().map((one) => [keyOf(one), one])).values()].reverse();
/** Each test is done in both languages twice at most. */
const RUNS = 4;

/**
 * Does a saved test in its own language, then the same steps in the other one, and keeps only what differs. A
 * difference is said only when both rounds saw it: a clock, an offer that changes or a slow picture is none.
 * None of these runs is a run of the test. Returns null when it was stopped.
 */
export async function tryTwins(test: TestCase, site: Site, options: TwinOptions = {}): Promise<TwinReport | null> {
  const [from, to]: [Locale, Locale] = test.locale === 'ar' ? ['ar', 'en'] : ['en', 'ar'];
  const stopped = (): boolean => options.stopped?.() ?? false;
  const wait: Waiting = { ...WAIT, ...options.timing };
  const typed = test.steps.flatMap((step) => (step.kind === 'fill' ? [step.value] : []));
  const report: TwinReport = { at: 0, steps: stepsMark(test), engine: site.kind === 'playwright' ? 'playwright' : 'in-page', from, to, differences: [], unsure: 0, open: [], screens: 0, texts: 0 };
  const end = (rest: Partial<TwinReport> = {}): TwinReport => ({ ...report, at: (options.now ?? Date.now)(), ...rest });
  if (test.steps.length === 0) return end({ why: 'no-steps' });

  const round = async (n: number): Promise<TwinReport | null> => {
    options.onEvent?.(n === 0 ? { type: 'first' } : { type: 'twin', n: n + 1, of: RUNS });
    const first = new FirstRun(site, from, to, wait);
    const run = await runTest(test, first);
    if (stopped()) return null;
    const none = (why: NoTwin): TwinReport => end({ why, first: verdictOf(run) });
    if (isHeldCode(run.verdict.reason) || site.heldBack?.()) return none('held');
    if (run.verdict.result !== 'passed') return none('not-passing');
    const start = first.addresses.get(test.startPath);
    if (!start) return none('no-address');
    // Is it really the other language? An address that is ignored would compare a page with itself.
    options.onEvent?.({ type: 'twin', n: n + 2, of: RUNS });
    await site.reset(start);
    const page = await site.twin();
    if (languageOf(page) !== to && !page.lang.toLowerCase().startsWith(to)) return none('same-language');
    const second = new SecondRun(site, first, from, to, typed, wait);
    const twin = await runTest(test, second);
    if (stopped()) return null;
    if (isHeldCode(twin.verdict.reason) || site.heldBack?.()) return none('held');
    const differences = once(second.differences);
    if (twin.verdict.result !== 'passed' && !second.stuck) differences.unshift({ kind: 'verdict', in: to, text: '', ...(twin.verdict.failedStepId ? { stepId: twin.verdict.failedStepId } : {}) });
    const done = new Set(twin.attempts.at(-1)?.steps.map((step) => step.stepId));
    const open = [...second.open, ...test.steps.filter((step) => !done.has(step.id)).map((step) => ({ stepId: step.id, why: 'never-reached' as const }))];
    return end({ first: verdictOf(run), twin: verdictOf(twin), differences, open, screens: second.screens, texts: second.texts });
  };

  const one = await round(0);
  if (!one || one.why || one.differences.length === 0) return one;
  const two = await round(2);
  if (!two) return null;
  if (two.why) return two;
  const again = new Set(two.differences.map(keyOf));
  const before = new Set(one.differences.map(keyOf));
  const both = one.differences.filter((each) => again.has(keyOf(each)));
  return { ...two, differences: both, unsure: one.differences.length - both.length + two.differences.filter((each) => !before.has(keyOf(each))).length };
}
