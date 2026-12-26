import { isCheck, runTest, type Driver, type RunResult, type TestCase } from '@qa/core';
import { FaultDriver, type FaultSite } from './driver';
import { judgeFault } from './judge';
import { stepsMark, sumUp, type Fault, type FaultResult, type Proof } from './model';
import { planFaults } from './plan';

export type ProveEvent = { type: 'first' } | { type: 'fault'; fault: Fault; n: number; of: number } | { type: 'result'; result: FaultResult };

export interface ProveOptions {
  onEvent?: (event: ProveEvent) => void;
  /** Asked between runs. A proof that was stopped is not kept: half of it could look better than the whole. */
  stopped?: () => boolean;
  now?: () => number;
}

/**
 * Runs the test once as it is, then once for each fault. The only thing that comes back is the
 * proof: none of these runs is an ordinary run of the test, so none belongs in its history.
 * Returns null when it was stopped.
 */
export async function proveTest(test: TestCase, driver: Driver & FaultSite, options: ProveOptions = {}): Promise<Proof | null> {
  const now = options.now ?? Date.now;
  const stopped = (): boolean => options.stopped?.() ?? false;
  const proof = (rest: Omit<Proof, 'at' | 'steps'>): Proof => ({ at: now(), steps: stepsMark(test), ...rest });
  if (!test.steps.some(isCheck)) return proof({ outcome: 'not-proven', why: 'no-checks', faults: [], unchecked: [], left: 0 });

  options.onEvent?.({ type: 'first' });
  const clean: RunResult = await runTest(test, driver);
  if (stopped()) return null;
  if (clean.verdict.result !== 'passed') {
    const { result, reason, failedStepId } = clean.verdict;
    return proof({ outcome: 'not-proven', why: 'not-passing', first: { result, reason, ...(failedStepId ? { stepId: failedStepId } : {}) }, faults: [], unchecked: [], left: 0 });
  }

  const plan = planFaults(test, clean);
  const faults: FaultResult[] = [];
  for (const [i, fault] of plan.faults.entries()) {
    options.onEvent?.({ type: 'fault', fault, n: i + 1, of: plan.faults.length });
    const broken = new FaultDriver(driver, fault);
    const run = await runTest(test, broken);
    if (stopped()) return null;
    const result = judgeFault(fault, run, broken.placed);
    faults.push(result);
    options.onEvent?.({ type: 'result', result });
  }
  const outcome = sumUp(faults);
  return proof({ outcome, ...(outcome === 'not-proven' ? { why: faults.length === 0 ? ('no-fault' as const) : ('all-unclear' as const) } : {}), faults, unchecked: plan.unchecked, left: plan.left });
}
