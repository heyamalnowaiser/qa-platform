import { isCheck, type RunResult, type Step, type TestCase } from '@qa/core';
import { AT_START, type Fault } from './model';

/** More places than this are not tried in one go: every fault costs one or two runs of the whole test. */
export const MAX_FAULTS = 8;

export interface Plan {
  faults: Fault[];
  /** Presses and typing after the last check. */
  unchecked: string[];
  left: number;
}

const isTouch = (step: Step): boolean => step.kind === 'click' || step.kind === 'fill';

/** The address the test stood at right after a step of the clean run, as the driver recorded it. */
function addressAfter(run: RunResult, index: number): string | null {
  const cited = run.attempts.find((a) => a.number === run.verdict.citedAttempt) ?? run.attempts[0];
  return cited?.steps.find((record) => record.index === index)?.evidence.url ?? null;
}

/**
 * Where a fault fits, worked out from the test and from the clean run just before.
 *
 * Checks that stand together are asked together, about what was done since the checks before them:
 *  - the last press or typing: the app does not do it;
 *  - a page opened after that (or without any): the page before it stays, when that is really another
 *    page; otherwise the page shows only an error.
 * Without a clean run (null) the places are the same; only the kind of a fault on a page may still change.
 * Only the last press is taken: breaking an earlier one mostly stops the test before any check is asked.
 */
export function planFaults(test: TestCase, clean: RunResult | null): Plan {
  const faults: Fault[] = [];
  let since: Array<{ step: Step; index: number }> = [];
  let looked = false;
  for (let i = 0; i < test.steps.length; i++) {
    const step = test.steps[i];
    if (!step) continue;
    if (!isCheck(step)) {
      since.push({ step, index: i });
      continue;
    }
    const checks: string[] = [];
    let end = i;
    for (; end < test.steps.length; end++) {
      const next = test.steps[end];
      if (!next || !isCheck(next)) break;
      checks.push(next.id);
    }
    const touch = since.findLastIndex((s) => isTouch(s.step));
    const open = since.findLastIndex((s) => s.step.kind === 'open');
    const touched = since[touch];
    if (touched) faults.push({ kind: 'ignored', stepId: touched.step.id, checks });
    const opened = since[open];
    if (opened && open > touch) faults.push({ kind: staysElsewhere(test, clean, opened.index) ? 'stayed' : 'error-page', stepId: opened.step.id, checks });
    // The test looks at the page it starts on, without a step that opens it.
    else if (!looked && !opened && !touched) faults.push({ kind: 'error-page', stepId: AT_START, checks });
    looked = true;
    since = [];
    i = end - 1;
  }
  const unchecked = since.filter((s) => isTouch(s.step)).map((s) => s.step.id);
  return { faults: faults.slice(0, MAX_FAULTS), unchecked, left: Math.max(0, faults.length - MAX_FAULTS) };
}

/** Is the page before this "open" another one? If the test already stood there, leaving it there is no fault at all. */
function staysElsewhere(test: TestCase, clean: RunResult | null, index: number): boolean {
  const step = test.steps[index];
  if (step?.kind !== 'open') return false;
  if (index === 0) return step.path !== test.startPath;
  if (!clean) return false;
  const before = addressAfter(clean, index - 1);
  const after = addressAfter(clean, index);
  return !!before && !!after && before !== after;
}

/** How often the test runs at most: once as it is, then once or twice for each fault (a run that does not pass is tried again). */
export const runsAtMost = (test: TestCase): number => 1 + 2 * planFaults(test, null).faults.length;
