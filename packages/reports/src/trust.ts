import { isCheck } from '@qa/core';
import { isCurrent, stepsMark, type Proof } from '@qa/proof';
import { healInUse, type HealRecord, type SavedRun, type SavedTest } from '@qa/workspace';
import { ENOUGH_RUNS } from './stats';

/**
 * The Trust Score: how far the answers of one saved test can be relied on. Only recorded facts go in.
 * It says nothing about the product, and nothing reads it to change a verdict. The rules and the reasons
 * for the weights are in docs/DECISIONS.md; this function is the only place that counts them.
 */
export const TRUST_WEIGHTS = { proof: 35, evidence: 25, steady: 25, repairs: 15 } as const;
export type TrustPart = keyof typeof TRUST_WEIGHTS;
/** The newest runs that count: older ones say little about the test of today. */
export const TRUST_RUNS = 10;
/**
 * The most a test can get, whatever the rest says. Below "medium": it is known to be weak, it uses an element a
 * person called wrong, or most of its runs reached no verdict. Below "high": it was never proven.
 */
export const TRUST_CAPS = { weak: 49, 'wrong-repair': 49, 'no-verdict': 49, unproven: 69 } as const;
export type TrustCap = keyof typeof TRUST_CAPS;
export const HIGH = 80;
export const MEDIUM = 50;

export type ProofFact = 'proven' | 'weak' | 'not-proven' | 'none' | 'old';
export type RepairFact = 'none' | 'right' | 'not-reviewed' | 'wrong';

export interface TrustFacts {
  /** Runs of the test as it is now, the newest TRUST_RUNS of them. */
  runs: number;
  /** Older runs that are not counted: made before the steps changed, or by a version that did not write down which steps ran. */
  uncounted: number;
  /** Runs that ended in passed or failed, and those that ended without a verdict for another reason than two tries that disagreed. */
  decided: number;
  undecided: number;
  /** Runs whose two tries disagreed. */
  disagreed: number;
  /** How often passed and failed took turns. */
  turns: number;
  /** Checks in the newest passing run, and those among them that were true before the press already. */
  checks: number;
  weakChecks: number;
  /** Presses and typing after the last check. */
  unchecked: number;
  proof: ProofFact;
  caught: number;
  tried: number;
  repair: RepairFact;
}

/** The one thing that would raise the score most. */
export type TrustNext = 'run-more' | 'prove' | 'fix-weak' | 'make-provable' | 'more-proof' | 'undo-repair' | 'review-repair' | 'steady' | 'decide' | 'new-check' | 'check-last' | 'nothing';

export interface Trust {
  state: 'scored' | 'not-enough';
  /** Only when scored. */
  score?: number;
  level?: 'high' | 'medium' | 'low';
  /** Only when scored: what each part gave, out of TRUST_WEIGHTS. */
  points?: Record<TrustPart, number>;
  /** Why the score is less than the sum of its parts. */
  capped?: TrustCap;
  facts: TrustFacts;
  next: TrustNext;
  /** Runs that are missing before there is a score. */
  missing: number;
}

const share = (part: number, whole: number): number => (whole === 0 ? 0 : part / whole);
const proofFact = (saved: SavedTest, proof: Proof | undefined): ProofFact => (!proof ? 'none' : isCurrent(proof, saved.test) ? proof.outcome : 'old');

/** The worst repair the test still uses decides: one wrong element is enough to make its answers worthless. */
function repairFact(saved: SavedTest, heals: readonly HealRecord[]): RepairFact {
  const used = heals.filter((heal) => healInUse(heal, saved));
  if (used.length === 0) return 'none';
  return used.some((heal) => heal.review === 'wrong') ? 'wrong' : used.every((heal) => heal.review === 'right') ? 'right' : 'not-reviewed';
}

function factsOf(saved: SavedTest, heals: readonly HealRecord[]): TrustFacts {
  const mark = stepsMark(saved.test);
  const sound = saved.history.filter((run) => Number.isFinite(run?.at) && run.at > 0);
  const mine = sound.filter((run) => run.steps === mark);
  const runs = mine.slice(-TRUST_RUNS);
  const verdict = (run: SavedRun): boolean => run.result === 'passed' || run.result === 'failed';
  const disagreed = runs.filter((run) => run.reason === 'attempts-disagree').length;
  const answers = runs.filter(verdict);
  const passed = runs.filter((run) => run.result === 'passed').at(-1);
  const { steps } = saved.test;
  const lastCheck = steps.findLastIndex((step) => isCheck(step));
  const proof = proofFact(saved, saved.proof);
  const faults = proof === 'none' || proof === 'old' ? [] : (saved.proof?.faults ?? []);
  return {
    runs: runs.length,
    uncounted: sound.length - mine.length,
    decided: answers.length,
    undecided: runs.length - answers.length - disagreed,
    disagreed,
    turns: answers.filter((run, i) => i > 0 && run.result !== answers[i - 1]?.result).length,
    checks: steps.filter((step) => isCheck(step)).length,
    weakChecks: Number.isInteger(passed?.weakChecks) ? Math.min(passed?.weakChecks ?? 0, steps.filter((step) => isCheck(step)).length) : 0,
    unchecked: steps.slice(lastCheck + 1).filter((step) => step.kind === 'click' || step.kind === 'fill').length,
    proof,
    caught: faults.filter((fault) => fault.outcome === 'caught').length,
    tried: faults.length + (proof === 'proven' ? (saved.proof?.left ?? 0) : 0),
    repair: repairFact(saved, heals),
  };
}

function pointsOf(f: TrustFacts): Record<TrustPart, number> {
  const weights = TRUST_WEIGHTS;
  // Evidence: 10 for runs that reached a verdict, 10 for checks that showed something new, 5 when nothing is left unchecked at the end.
  const evidence = f.checks === 0 || f.decided === 0 ? 0 : 10 * share(f.decided, f.runs) + 10 * (1 - share(f.weakChecks, f.checks)) + (f.unchecked === 0 ? 5 : 0);
  // Steady: a run without a verdict gives nothing, and two tries that disagree in one run are unsteadiness for certain, so they take a point back too. Passed and failed taking turns twice is a bug that came and was fixed; more than that is not.
  const steady = weights.steady * Math.max(0, share(f.decided - f.disagreed, f.runs)) - 5 * Math.max(0, f.turns - 2);
  return {
    proof: f.proof === 'proven' ? Math.round(weights.proof * share(f.caught, f.tried)) : 0,
    evidence: Math.round(Math.max(0, evidence)),
    steady: Math.round(Math.max(0, steady)),
    repairs: f.repair === 'none' || f.repair === 'right' ? weights.repairs : f.repair === 'not-reviewed' ? Math.floor(weights.repairs / 2) : 0,
  };
}

function capOf(f: TrustFacts): TrustCap | null {
  if (f.proof === 'weak') return 'weak';
  if (f.repair === 'wrong') return 'wrong-repair';
  if (f.decided * 2 < f.runs) return 'no-verdict';
  return f.proof === 'proven' ? null : 'unproven';
}
const sumOf = (f: TrustFacts): number => Object.values(pointsOf(f)).reduce((sum, n) => sum + n, 0);
const scoreOf = (f: TrustFacts): number => {
  const cap = capOf(f);
  return cap ? Math.min(TRUST_CAPS[cap], sumOf(f)) : sumOf(f);
};

/** Each step a person can take, with the facts as they would be after it. The first of equals wins. When several caps hold at once no single step helps, so the first thing that is wrong is named. */
function nextOf(f: TrustFacts): TrustNext {
  const proven = { proof: 'proven', caught: 1, tried: 1 } as const;
  const ways: Array<[TrustNext, boolean, Partial<TrustFacts>]> = [
    ['fix-weak', f.proof === 'weak', proven],
    ['prove', f.proof === 'none' || f.proof === 'old', proven],
    ['make-provable', f.proof === 'not-proven', proven],
    ['undo-repair', f.repair === 'wrong', { repair: 'none' }],
    ['review-repair', f.repair === 'not-reviewed', { repair: 'right' }],
    ['steady', f.disagreed > 0 || f.turns > 2, { disagreed: 0, turns: 0, decided: f.decided + f.disagreed }],
    ['decide', f.undecided > 0, { undecided: 0, decided: f.decided + f.undecided }],
    ['new-check', f.weakChecks > 0, { weakChecks: 0 }],
    ['check-last', f.unchecked > 0, { unchecked: 0 }],
    ['more-proof', f.proof === 'proven' && f.caught < f.tried, proven],
  ];
  const now = scoreOf(f);
  let best: TrustNext = 'nothing';
  let gain = 0;
  for (const [name, fits, change] of ways) {
    const more = fits ? scoreOf({ ...f, ...change }) - now : 0;
    if (more > gain) [best, gain] = [name, more];
  }
  return best === 'nothing' ? (ways.find(([, fits]) => fits)?.[0] ?? 'nothing') : best;
}

export function trustOf(saved: SavedTest, heals: readonly HealRecord[]): Trust {
  const facts = factsOf(saved, heals);
  const missing = Math.max(0, ENOUGH_RUNS - facts.runs);
  if (missing > 0) return { state: 'not-enough', facts, next: 'run-more', missing };
  const points = pointsOf(facts);
  const score = scoreOf(facts);
  const cap = capOf(facts);
  return { state: 'scored', score, level: score >= HIGH ? 'high' : score >= MEDIUM ? 'medium' : 'low', points, ...(cap && sumOf(facts) > score ? { capped: cap } : {}), facts, next: nextOf(facts), missing: 0 };
}
