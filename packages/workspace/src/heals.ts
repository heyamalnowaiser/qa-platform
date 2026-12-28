import type { TestCase } from '@qa/core';
/**
 * The repairs healing proposed in the user's own work, and what became of each. The engine cannot know
 * whether a repair was right: that is known only when a person says so. Accepting one is not saying so,
 * and neither is rejecting one: somebody may reject a right repair because the new name is itself the bug.
 */
export type HealDecision = 'waiting' | 'accepted' | 'rejected';
export type HealReview = 'right' | 'wrong';

export interface HealRecord {
  id: string;
  at: number;
  testId: string;
  title: string;
  appId: string;
  stepId: string;
  kind: 'click' | 'fill';
  /** The name in the test, and the name that was used in its place. */
  from: string;
  to: string;
  decision: HealDecision;
  /** Only ever set by a person. Without it the repair is "not reviewed". */
  review?: HealReview;
  reviewedAt?: number;
}
/** Does the test still use this repair? */
export const healInUse = (heal: HealRecord, saved: { id: string; test: TestCase }): boolean => heal.testId === saved.id && heal.decision === 'accepted' && saved.test.steps.some((step) => step.id === heal.stepId && step.kind === heal.kind && step.target.name === heal.to);
export type ProposedHeal = Pick<HealRecord, 'stepId' | 'kind' | 'from' | 'to'>;

/** Repairs kept: enough for years of ordinary use, small enough for a browser's storage. */
export const HEALS_KEPT = 300;

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const short = (v: unknown, max: number): v is string => typeof v === 'string' && v.length > 0 && v.length <= max;

export function parseHeals(v: unknown): HealRecord[] {
  if (!Array.isArray(v)) return [];
  const out: HealRecord[] = [];
  for (const one of v as unknown[]) {
    if (!isObject(one) || !short(one.id, 80) || !short(one.testId, 80) || !short(one.appId, 80) || !short(one.stepId, 20) || !short(one.from, 2000) || !short(one.to, 2000) || typeof one.title !== 'string') continue;
    const record: HealRecord = { id: one.id, at: typeof one.at === 'number' ? one.at : 0, testId: one.testId, title: one.title.slice(0, 2000), appId: one.appId, stepId: one.stepId, kind: one.kind === 'fill' ? 'fill' : 'click', from: one.from, to: one.to, decision: one.decision === 'accepted' || one.decision === 'rejected' ? one.decision : 'waiting' };
    if (one.review === 'right' || one.review === 'wrong') {
      record.review = one.review;
      record.reviewedAt = typeof one.reviewedAt === 'number' ? one.reviewedAt : 0;
    }
    out.push(record);
  }
  return out;
}

/** The list cut to its size, oldest first. A repair a test still uses stays until a person called it right: it speaks against a release. */
export function keepHeals(heals: readonly HealRecord[], tests: ReadonlyArray<{ id: string; test: TestCase }>, most = HEALS_KEPT): HealRecord[] {
  const open = (one: HealRecord): boolean => one.review !== 'right' && tests.some((saved) => healInUse(one, saved));
  let over = heals.length - most;
  return over <= 0 ? [...heals] : heals.filter((one) => over <= 0 || open(one) || over-- <= 0);
}

export interface HealStats {
  proposed: number;
  accepted: number;
  rejected: number;
  waiting: number;
  /** What a person said about them. The rest was never reviewed, whatever was decided. */
  right: number;
  wrong: number;
  notReviewed: number;
}

export function healStats(heals: readonly HealRecord[]): HealStats {
  const count = (test: (one: HealRecord) => boolean): number => heals.filter(test).length;
  return {
    proposed: heals.length,
    accepted: count((one) => one.decision === 'accepted'),
    rejected: count((one) => one.decision === 'rejected'),
    waiting: count((one) => one.decision === 'waiting'),
    right: count((one) => one.review === 'right'),
    wrong: count((one) => one.review === 'wrong'),
    notReviewed: count((one) => one.review === undefined),
  };
}
