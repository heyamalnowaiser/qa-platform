import type { RunResult } from '@qa/core';
import type { Fault, FaultResult } from './model';

/** What one run under one fault shows. Pure: the run's own verdict decides, never a guess about it. */
export function judgeFault(fault: Fault, run: RunResult, placed: boolean): FaultResult {
  const { verdict } = run;
  const endedAt = verdict.failedStepId;
  const base = { ...fault, ...(endedAt ? { endedAt } : {}) };
  // A fault that did not take hold leaves an ordinary run, whatever came out of it.
  if (!placed) return { ...base, outcome: 'unclear', why: 'not-placed', silent: [] };
  const cited = run.attempts.find((a) => a.number === verdict.citedAttempt);
  const held = fault.checks.filter((id) => cited?.steps.some((record) => record.stepId === id && record.status === 'ok'));
  if (verdict.result === 'passed') return { ...base, outcome: 'missed', silent: held };
  if (verdict.result === 'blocked') return { ...base, outcome: 'unclear', why: 'stopped', silent: held };
  if (verdict.result === 'inconclusive') return { ...base, outcome: 'unclear', why: 'undecided', silent: held };
  if (!endedAt || !fault.checks.includes(endedAt)) return { ...base, outcome: 'unclear', why: 'elsewhere', silent: held };
  return { ...base, outcome: 'caught', silent: held };
}
