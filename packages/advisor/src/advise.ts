import { hasNoLinks } from '@qa/checks';
import type { Result } from '@qa/core';
import { failureState } from '@qa/failures';
import { twinState } from '@qa/twins';
import { stateOf } from '@qa/personas';
import { isCurrent } from '@qa/proof';
import { stateOfSituation } from '@qa/situations';
import { healInUse, judgedAt, lastSessions, latestChecks, openDrops, sessionResult, speaksFor, standingOf, versionAt, versionNow, type SavedTest, type VersionMark, type Workspace } from '@qa/workspace';

/**
 * The release advisor: go, no-go or needs review, read from saved work only. It advises; the person
 * decides. It opens with what was not tested, and every reason names its evidence.
 *
 * "Go" is only said when there is nothing left to say against it. Whatever is missing, old, unclear or from
 * another version is a reason, and one reason is enough.
 */
export type Answer = 'go' | 'no-go' | 'needs-review';

/** Evidence older than this no longer speaks for a release. */
export const FRESH_DAYS = 7;
const DAY = 86_400_000;

export type EvidenceKind = 'test' | 'issue' | 'case' | 'check' | 'heal' | 'requirement' | 'drop' | 'situation';
export interface EvidenceRef {
  kind: EvidenceKind;
  id: string;
  title: string;
  /** When the evidence was recorded, where there is a time. */
  at?: number;
}

/**
 * no-go   stops a release
 * review  a person has to look first, so it is no "go"
 * note    good to know; changes nothing
 */
export type Weight = 'no-go' | 'review' | 'note';

/** Nothing was tested there. They come first. */
export const UNTESTED = ['nothing-saved', 'only-by-hand', 'never-run', 'first-manual', 'case-open', 'requirement-bare', 'situation-never', 'situation-open', 'version-unknown', 'other-version', 'too-old', 'steps-changed', 'no-page-checks', 'no-failures', 'phones'] as const;
/** Something was tested, and this came out. */
export const FOUND = ['test-failed', 'issue-open', 'issue-minor', 'case-bad', 'no-verdict', 'bug-not-reproduced', 'page-check-failed', 'page-check-open', 'repair-waiting', 'repair-not-reviewed', 'repair-wrong', 'failure-bad', 'persona-bug', 'twin-differs', 'got-weaker', 'weak-test'] as const;
export type ReasonCode = (typeof UNTESTED)[number] | (typeof FOUND)[number];

const WEIGHT: Record<ReasonCode, Weight> = {
  'nothing-saved': 'review',
  'only-by-hand': 'review',
  'never-run': 'review',
  'first-manual': 'review',
  'case-open': 'review',
  'requirement-bare': 'review',
  'situation-never': 'review',
  'situation-open': 'review',
  'version-unknown': 'review',
  'other-version': 'review',
  'too-old': 'review',
  'steps-changed': 'review',
  'no-page-checks': 'note',
  'no-failures': 'note',
  phones: 'note',
  'test-failed': 'no-go',
  'issue-open': 'no-go',
  'issue-minor': 'review',
  'case-bad': 'no-go',
  'no-verdict': 'review',
  'bug-not-reproduced': 'review',
  'page-check-failed': 'review',
  'page-check-open': 'review',
  'repair-waiting': 'review',
  'repair-not-reviewed': 'review',
  'repair-wrong': 'review',
  'failure-bad': 'review',
  'persona-bug': 'review',
  'twin-differs': 'review',
  'got-weaker': 'review',
  'weak-test': 'note',
};

export interface Reason {
  code: ReasonCode;
  weight: Weight;
  /** Where to look. Empty only when the reason is that there is nothing to look at. */
  evidence: EvidenceRef[];
}

export interface ReleaseAdvice {
  answer: Answer;
  /** Missing evidence. Shown before anything else. */
  untested: Reason[];
  /** What the evidence says against a release. */
  found: Reason[];
  /** What speaks for it: tests that passed on this version, not long ago, with the steps they have now. */
  passed: EvidenceRef[];
  /** What the person said is installed. The platform cannot see it. */
  version: VersionMark | null;
  /** The oldest result that counts. */
  oldest: number | null;
}

export function adviseRelease(ws: Workspace, appId: string, now: number): ReleaseAdvice {
  const mine = <T extends { appId: string }>(list: readonly T[]): T[] => list.filter((one) => one.appId === appId);
  const tests = mine(ws.tests);
  const auto = tests.filter((one) => one.type === 'automation');
  const cases = mine(ws.cases);
  const version = versionNow(ws, appId);
  const reasons = new Map<ReasonCode, EvidenceRef[]>();
  const say = (code: ReasonCode, ...evidence: EvidenceRef[]): void => void reasons.set(code, [...(reasons.get(code) ?? []), ...evidence]);
  const ofTest = (one: SavedTest): EvidenceRef => ({ kind: 'test', id: one.id, title: one.title, ...(one.lastRun ? { at: one.lastRun.at } : {}) });

  /** Whether a result still speaks for what is installed now. Each thing is said once, the version first. */
  const speaks = (at: number, what: EvidenceRef): boolean => {
    if (version && versionAt(ws, appId, at)?.at !== version.at) {
      say('other-version', what);
      return false;
    }
    // A time in the future is a wrong clock, not fresh evidence.
    if (now - at > FRESH_DAYS * DAY || at > now + DAY) {
      say('too-old', what);
      return false;
    }
    return true;
  };

  if (auto.length === 0 && cases.length === 0) say('nothing-saved');
  else {
    if (auto.length === 0) say('only-by-hand');
    if (!version) say('version-unknown');
  }

  /* ---------- Saved tests ---------- */
  const passed: EvidenceRef[] = [];
  const times: number[] = [];
  for (const one of auto) {
    const what = ofTest(one);
    const run = one.lastRun;
    const result = standingOf(one);
    if (!run || !result) {
      say('never-run', what);
      continue;
    }
    // A failure is not forgotten because it is old: only a newer run can take it back.
    if (result === 'failed') {
      say('test-failed', what);
      continue;
    }
    if (result === 'changed') say('steps-changed', what);
    else if (one.fromBug && run.result === 'passed' && result !== 'passed') say('bug-not-reproduced', what);
    else if (result !== 'passed') say('no-verdict', what);
    else if (speaksFor(one, run) !== 'yes') say('steps-changed', what);
    else if (speaks(run.at, what)) {
      passed.push(what);
      times.push(run.at);
    }
    if (one.proof && isCurrent(one.proof, one.test) && one.proof.outcome === 'weak') say('weak-test', what);
    if (one.failures && failureState(one.failures, one.test) === 'bad') say('failure-bad', what);
    if (one.personas?.some((each) => stateOf(each, one.test) === 'bug')) say('persona-bug', what);
    if (one.twins && twinState(one.twins, one.test) === 'differs') say('twin-differs', what);
  }
  for (const one of tests) if (one.type !== 'automation' && !cases.some((each) => each.fromTestId === one.id)) say('first-manual', ofTest(one));

  /* ---------- By hand ---------- */
  const sessions = lastSessions(ws.sessions);
  for (const one of cases) {
    const session = sessions.get(one.id);
    const what: EvidenceRef = { kind: 'case', id: one.id, title: one.title, ...(session ? { at: judgedAt(session) } : {}) };
    const result: Result | null = session ? sessionResult(session) : null;
    if (result === 'failed' || result === 'blocked') say('case-bad', what);
    // A case that was rewritten after it was done was not done as it is now.
    else if (!session || result !== 'passed' || one.updatedAt > session.startedAt) say('case-open', what);
    else if (speaks(judgedAt(session), what)) times.push(judgedAt(session));
  }

  /* ---------- Requirements nothing covers ---------- */
  for (const feature of mine(ws.features))
    for (const requirement of feature.requirements)
      if (!auto.some((one) => one.requirementIds?.includes(requirement.id)) && !cases.some((one) => one.requirementIds.includes(requirement.id))) say('requirement-bare', { kind: 'requirement', id: requirement.id, title: requirement.text });

  /* ---------- What the tests had to run into ---------- */
  const runs = tests.flatMap((one) => (one.lastRun && speaksFor(one, one.lastRun) !== 'no' ? [{ testId: one.id, title: one.title, at: one.lastRun.at, looked: one.lastRun.looked }] : []));
  for (const one of mine(ws.situations)) {
    const is = stateOfSituation(one, runs);
    if (is.state !== 'reached') say(is.state === 'never' ? 'situation-never' : 'situation-open', { kind: 'situation', id: one.id, title: one.text });
  }

  /* ---------- Issues, repairs, page checks ---------- */
  for (const issue of mine(ws.issues)) {
    if (issue.status !== 'open') continue;
    // Nobody said how bad it is: it is taken for a bad one.
    say(issue.severity === 'medium' || issue.severity === 'low' ? 'issue-minor' : 'issue-open', { kind: 'issue', id: issue.id, title: '', at: issue.lastSeen });
  }
  for (const heal of mine(ws.heals)) {
    const test = tests.find((one) => one.id === heal.testId);
    if (!test) continue;
    const what: EvidenceRef = { kind: 'heal', id: heal.id, title: `${heal.from} \u2192 ${heal.to}`, at: heal.at };
    if (heal.decision === 'waiting') say('repair-waiting', what);
    else if (healInUse(heal, test) && heal.review !== 'right') say(heal.review === 'wrong' ? 'repair-wrong' : 'repair-not-reviewed', what);
  }
  // Counting fewer things makes more tests pass, so a drop that nobody accepted is no "go". It also speaks for a deleted test.
  for (const drop of openDrops(ws, appId)) say('got-weaker', { kind: 'drop', id: drop.id, title: drop.title, at: drop.at });
  // A page without links has no broken ones and no whole ones: that check says nothing here.
  const checks = latestChecks(ws, appId).filter((one) => !hasNoLinks(one));
  for (const check of checks) {
    const what: EvidenceRef = { kind: 'check', id: check.id, title: `${check.kind} /${check.address}`, at: check.at };
    if (check.result === 'failed') say('page-check-failed', what);
    else if (check.result !== 'passed') say('page-check-open', what);
    else speaks(check.at, what);
  }

  /* ---------- What nobody looked at, and what the platform cannot say ---------- */
  if (auto.length + cases.length > 0) {
    if (checks.length === 0) say('no-page-checks');
    const untried = auto.filter((one) => !one.failures || failureState(one.failures, one.test) === 'old');
    if (untried.length > 0) say('no-failures', ...untried.map(ofTest));
    say('phones');
  }

  const listed = (codes: readonly ReasonCode[]): Reason[] => codes.flatMap((code) => (reasons.has(code) ? [{ code, weight: WEIGHT[code], evidence: reasons.get(code) ?? [] }] : []));
  const untested = listed(UNTESTED);
  const found = listed(FOUND);
  const has = (weight: Weight): boolean => [...untested, ...found].some((one) => one.weight === weight);
  const answer: Answer = has('no-go') ? 'no-go' : has('review') || passed.length === 0 ? 'needs-review' : 'go';
  return { answer, untested, found, passed, version, oldest: times.length > 0 ? Math.min(...times) : null };
}
