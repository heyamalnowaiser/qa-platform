import type { Locale, Result } from '@qa/core';

/**
 * Testing by hand: features and their requirements, written test cases and checklists, and the
 * sessions in which a person works through them. Everything here is what a person wrote or
 * decided. It carries `source: 'manual'` wherever it is shown next to a machine's verdict, and it
 * never becomes one: a person's "passed" is their word, not recorded evidence.
 *
 * Only plain functions over plain data, so the site, the reports, the command line and MCP agree.
 */

export interface Requirement {
  id: string;
  /** The user's own number for it, for example "REQ-12". May be empty. */
  ref: string;
  text: string;
}

export interface Feature {
  id: string;
  appId: string;
  name: string;
  requirements: Requirement[];
}

export type CaseKind = 'case' | 'checklist';
export type Priority = 'high' | 'medium' | 'low';

export interface ManualStep {
  id: string;
  /** What to do; in a checklist, the thing to look at. */
  action: string;
  /** What must happen. Empty when the action says it all. */
  expected: string;
}

export interface ManualCase {
  id: string;
  appId: string;
  locale: Locale;
  kind: CaseKind;
  title: string;
  priority: Priority;
  /** What must be true before starting. */
  before: string;
  steps: ManualStep[];
  featureId?: string;
  requirementIds: string[];
  /** The saved test this case was made from, when there is one. */
  fromTestId?: string;
  createdAt: number;
  updatedAt: number;
}

export type ManualResult = 'passed' | 'failed' | 'blocked' | 'skipped';
export const MANUAL_RESULTS: readonly ManualResult[] = ['passed', 'failed', 'blocked', 'skipped'];

export interface SessionStep extends ManualStep {
  result: ManualResult | null;
  note: string;
  at?: number;
  /** A picture the person attached. The picture itself is kept beside the workspace, not in it. */
  pictureId?: string;
  /** The issue filed from this step. */
  issueId?: string;
}

export type SessionStatus = 'running' | 'paused' | 'finished';

export interface ManualSession {
  id: string;
  source: 'manual';
  caseId: string;
  appId: string;
  locale: Locale;
  kind: CaseKind;
  /** The case as it was when the session started: editing the case later never rewrites what was tested. */
  title: string;
  before: string;
  steps: SessionStep[];
  featureId?: string;
  requirementIds: string[];
  status: SessionStatus;
  /** The step in hand, so a paused session opens where it stopped. */
  at: number;
  startedAt: number;
  updatedAt: number;
  finishedAt?: number;
  pauses: number;
}

/** For a file from elsewhere. The numbers of features, cases and sessions are far above what fits in the storage: work that was saved is never cut off here. */
export const LIMITS = { features: 100_000, requirements: 500, cases: 100_000, sessions: 100_000, steps: 200, title: 300, text: 4000, name: 200, ref: 60 } as const;

let counter = 0;
/** An id that is unique in one person's saved work, also when two are made in the same millisecond. */
export function newId(prefix: string, now = Date.now()): string {
  counter = (counter + 1) % 1296;
  return `${prefix}-${now.toString(36)}${counter.toString(36).padStart(2, '0')}${Math.floor(Math.random() * 1296).toString(36).padStart(2, '0')}`;
}

export type CaseDraft = Pick<ManualCase, 'appId' | 'locale' | 'kind' | 'title' | 'priority' | 'before' | 'requirementIds'> & { steps: Array<Pick<ManualStep, 'action' | 'expected'> & { id?: string }>; id?: string; featureId?: string; fromTestId?: string };
export type CaseProblem = 'no-title' | 'no-steps' | 'too-long';

/** What is missing before a draft can be kept. A row with an expected result and no action is a mistake, not an empty row. */
export function caseProblems(draft: CaseDraft): CaseProblem[] {
  const out: CaseProblem[] = [];
  if (!draft.title.trim()) out.push('no-title');
  const steps = draft.steps.filter((step) => step.action.trim() || step.expected.trim());
  if (steps.length === 0 || steps.some((step) => !step.action.trim())) out.push('no-steps');
  if (draft.title.length > LIMITS.title || draft.before.length > LIMITS.text || steps.length > LIMITS.steps || steps.some((step) => step.action.length > LIMITS.text || step.expected.length > LIMITS.text)) out.push('too-long');
  return out;
}

export function caseFrom(draft: CaseDraft, now: number, existing?: ManualCase): ManualCase {
  const steps: ManualStep[] = draft.steps.filter((step) => step.action.trim()).map((step) => ({ id: step.id ?? newId('st', now), action: step.action.trim(), expected: step.expected.trim() }));
  const made: ManualCase = { id: existing?.id ?? newId('mc', now), appId: draft.appId, locale: draft.locale, kind: draft.kind, title: draft.title.trim(), priority: draft.priority, before: draft.before.trim(), steps, requirementIds: draft.featureId ? [...new Set(draft.requirementIds)] : [], createdAt: existing?.createdAt ?? now, updatedAt: now };
  if (draft.featureId) made.featureId = draft.featureId;
  const from = draft.fromTestId ?? existing?.fromTestId;
  if (from) made.fromTestId = from;
  return made;
}

/* ---------- Sessions ---------- */

export function sessionFrom(testCase: ManualCase, now: number): ManualSession {
  const session: ManualSession = {
    id: newId('ms', now),
    source: 'manual',
    caseId: testCase.id,
    appId: testCase.appId,
    locale: testCase.locale,
    kind: testCase.kind,
    title: testCase.title,
    before: testCase.before,
    steps: testCase.steps.map((step) => ({ ...step, result: null, note: '' })),
    requirementIds: [...testCase.requirementIds],
    status: 'running',
    at: 0,
    startedAt: now,
    updatedAt: now,
    pauses: 0,
  };
  if (testCase.featureId) session.featureId = testCase.featureId;
  return session;
}

/**
 * What a session says as a whole, in the four words the platform uses. One failed step makes it
 * failed. A step that was skipped or never reached leaves it "inconclusive": nobody looked, so
 * nobody may say it passed.
 */
export function sessionResult(session: ManualSession): Result {
  const results = session.steps.map((step) => step.result);
  if (results.includes('failed')) return 'failed';
  if (results.includes('blocked')) return 'blocked';
  if (results.length === 0 || results.some((result) => result !== 'passed')) return 'inconclusive';
  return 'passed';
}

export function sessionCounts(session: ManualSession): Record<ManualResult | 'open', number> {
  const counts = { passed: 0, failed: 0, blocked: 0, skipped: 0, open: 0 };
  for (const step of session.steps) counts[step.result ?? 'open']++;
  return counts;
}

/** When a session was really judged: a step done long ago does not get newer because the session was finished today. */
export function judgedAt(session: ManualSession): number {
  const times = session.steps.flatMap((step) => (step.at === undefined ? [] : [step.at]));
  return times.length > 0 ? Math.min(...times) : session.updatedAt;
}

/** The last finished session of each case; an unfinished one says nothing yet. */
export function lastSessions(sessions: readonly ManualSession[]): Map<string, ManualSession> {
  const out = new Map<string, ManualSession>();
  for (const session of sessions) {
    if (session.status !== 'finished') continue;
    const known = out.get(session.caseId);
    if (!known || (session.finishedAt ?? 0) >= (known.finishedAt ?? 0)) out.set(session.caseId, session);
  }
  return out;
}

/* ---------- Reading untrusted data ---------- */

type Obj = Record<string, unknown>;
const isObject = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const str = (v: unknown, max: number): string | null => (typeof v === 'string' ? v.slice(0, max) : null);
const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
const ID = /^[A-Za-z0-9_.:-]{1,80}$/;
const id = (v: unknown): string | null => (typeof v === 'string' && ID.test(v) ? v : null);
const ids = (v: unknown): string[] => (Array.isArray(v) ? [...new Set(v.map(id).filter((x): x is string => x !== null))].slice(0, LIMITS.requirements) : []);
const locale = (v: unknown): Locale => (v === 'ar' ? 'ar' : 'en');
const kind = (v: unknown): CaseKind => (v === 'checklist' ? 'checklist' : 'case');
const list = (v: unknown, max: number): Obj[] => (Array.isArray(v) ? v.filter(isObject).slice(0, max) : []);

export function parseFeatures(value: unknown): Feature[] {
  return list(value, LIMITS.features).flatMap((f) => {
    const fid = id(f.id);
    const appId = id(f.appId);
    const name = str(f.name, LIMITS.name);
    if (!fid || !appId || !name) return [];
    const requirements = list(f.requirements, LIMITS.requirements).flatMap((r) => {
      const rid = id(r.id);
      const text = str(r.text, LIMITS.text);
      return rid && text ? [{ id: rid, ref: str(r.ref, LIMITS.ref) ?? '', text }] : [];
    });
    return [{ id: fid, appId, name, requirements }];
  });
}

function parseStep(s: Obj): ManualStep | null {
  const sid = id(s.id);
  const action = str(s.action, LIMITS.text);
  return sid && action ? { id: sid, action, expected: str(s.expected, LIMITS.text) ?? '' } : null;
}

export function parseCases(value: unknown): ManualCase[] {
  return list(value, LIMITS.cases).flatMap((c) => {
    const cid = id(c.id);
    const appId = id(c.appId);
    const title = str(c.title, LIMITS.title);
    if (!cid || !appId || !title) return [];
    const out: ManualCase = { id: cid, appId, locale: locale(c.locale), kind: kind(c.kind), title, priority: c.priority === 'high' || c.priority === 'low' ? c.priority : 'medium', before: str(c.before, LIMITS.text) ?? '', steps: list(c.steps, LIMITS.steps).flatMap((s) => parseStep(s) ?? []), requirementIds: ids(c.requirementIds), createdAt: num(c.createdAt), updatedAt: num(c.updatedAt) };
    const featureId = id(c.featureId);
    if (featureId) out.featureId = featureId;
    const from = id(c.fromTestId);
    if (from) out.fromTestId = from;
    return [out];
  });
}

export function parseSessions(value: unknown): ManualSession[] {
  return list(value, LIMITS.sessions).flatMap((s) => {
    const sid = id(s.id);
    const caseId = id(s.caseId);
    const appId = id(s.appId);
    const title = str(s.title, LIMITS.title);
    if (!sid || !caseId || !appId || !title) return [];
    const steps = list(s.steps, LIMITS.steps).flatMap((raw): SessionStep[] => {
      const base = parseStep(raw);
      if (!base) return [];
      const step: SessionStep = { ...base, result: MANUAL_RESULTS.find((r) => r === raw.result) ?? null, note: str(raw.note, LIMITS.text) ?? '' };
      if (typeof raw.at === 'number') step.at = num(raw.at);
      const pictureId = id(raw.pictureId);
      if (pictureId) step.pictureId = pictureId;
      const issueId = id(raw.issueId);
      if (issueId) step.issueId = issueId;
      return [step];
    });
    // Whatever a file claims, a session is a person's work: the mark is set here, never read.
    const out: ManualSession = { id: sid, source: 'manual', caseId, appId, locale: locale(s.locale), kind: kind(s.kind), title, before: str(s.before, LIMITS.text) ?? '', steps, requirementIds: ids(s.requirementIds), status: s.status === 'finished' ? 'finished' : 'paused', at: Math.min(Math.max(0, Math.floor(num(s.at))), Math.max(0, steps.length - 1)), startedAt: num(s.startedAt), updatedAt: num(s.updatedAt), pauses: num(s.pauses) };
    if (s.status === 'finished') out.finishedAt = num(s.finishedAt);
    const featureId = id(s.featureId);
    if (featureId) out.featureId = featureId;
    return [out];
  });
}
