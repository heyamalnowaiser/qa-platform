import type { Cause, Locale, Note, ReasonCode, ResolvedLocator, Result, RunResult, TestCase } from '@qa/core';
import type { GlossaryEntry } from '@qa/language';
import type { ScenarioType } from '@qa/scenarios';
import type { KeyValueStore } from './storage';

/**
 * Everything the user owns: their glossary, saved tests, issues and scenario
 * decisions. It lives behind the KeyValueStore interface, so a server database
 * can replace the browser later. It can be exported, imported and reset.
 */

export interface SavedRun {
  at: number;
  result: Result;
  cause: Cause | null;
  reason: ReasonCode;
  attempts: number;
  /** 1-based number of the step the verdict points at, when there is one. */
  failedStep?: number;
  note?: Note;
  /** Number of locator repairs the user accepted before this run. */
  healed?: number;
}

export interface SavedTest {
  id: string;
  title: string;
  locale: Locale;
  appId: string;
  test: TestCase;
  type: ScenarioType;
  scenarioId?: string;
  createdAt: number;
  lastRun?: SavedRun;
  history: SavedRun[];
  /** How each step found its element in the last passing run. Used for code and for healing. */
  locators?: Record<string, ResolvedLocator>;
  /** Code the user edited that could not be turned back into steps. It is kept, never overwritten. */
  customCode?: string;
}

export type IssueKind = 'failed-check' | 'finding' | 'judgement';

export interface Issue {
  id: string;
  /** Two reports with the same fingerprint are the same issue. */
  fingerprint: string;
  kind: IssueKind;
  appId: string;
  locale: Locale;
  what: Note;
  /** Plain-language steps that reproduce it from a fresh start. */
  steps: string[];
  /** What the screen showed when it was seen (its messages and labelled values), for a finding from exploring. */
  evidence?: string[];
  /** Where a finding from exploring comes from: a general rule, the app profile, or a comparison with a known-good map. */
  basis?: 'general' | 'profile' | 'known-good';
  testIds: string[];
  count: number;
  firstSeen: number;
  lastSeen: number;
  status: 'open' | 'closed';
}

export interface Workspace {
  version: 2;
  glossary: GlossaryEntry[];
  tests: SavedTest[];
  issues: Issue[];
  /** Scenario id to the user's decision. */
  scenarios: Record<string, 'accepted' | 'rejected'>;
}

const KEY = 'workspace';
const HISTORY = 20;

export const emptyWorkspace = (): Workspace => ({ version: 2, glossary: [], tests: [], issues: [], scenarios: {} });

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isLocale = (v: unknown): v is Locale => v === 'en' || v === 'ar';
const text = (v: unknown, max = 2000): v is string => typeof v === 'string' && v.length <= max;

const STEP_KINDS = new Set(['open', 'click', 'fill', 'expectVisible', 'expectHidden', 'expectValue', 'observe']);

function validTest(v: unknown): v is TestCase {
  if (!isObject(v) || !text(v.id, 80) || !text(v.title) || !isLocale(v.locale) || !text(v.appId, 80) || !text(v.startPath, 300) || !text(v.source, 5000) || !Array.isArray(v.steps)) return false;
  // Only relative paths inside the site are accepted, so an imported file cannot point a test at another origin.
  if (/^[a-z][a-z0-9+.-]*:|^\/\//i.test(v.startPath)) return false;
  return v.steps.length <= 200 && v.steps.every((s) => isObject(s) && text(s.id, 20) && typeof s.kind === 'string' && STEP_KINDS.has(s.kind) && (s.kind !== 'open' || (text(s.path, 300) && !/^[a-z][a-z0-9+.-]*:|^\/\//i.test(s.path))));
}

/** Reads untrusted JSON (an import file or old storage) into a workspace, dropping anything malformed. */
export function parseWorkspace(raw: string): Workspace | null {
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!isObject(data) || data.version !== 2) return null;
  const ws = emptyWorkspace();
  if (Array.isArray(data.glossary)) {
    for (const g of data.glossary) {
      if (isObject(g) && text(g.term, 200) && isLocale(g.locale) && text(g.value, 300) && typeof g.kind === 'string' && ['button', 'field', 'text', 'label', 'page', 'ignore'].includes(g.kind)) ws.glossary.push({ term: g.term, locale: g.locale, kind: g.kind as GlossaryEntry['kind'], value: g.value });
    }
  }
  if (Array.isArray(data.tests)) {
    for (const t of data.tests) {
      if (!isObject(t) || !validTest(t.test) || !text(t.id, 80) || !text(t.title)) continue;
      const type: ScenarioType = t.type === 'manual' || t.type === 'first-manual' ? t.type : 'automation';
      const saved: SavedTest = { id: t.id, title: t.title, locale: t.test.locale, appId: t.test.appId, test: t.test, type, createdAt: typeof t.createdAt === 'number' ? t.createdAt : 0, history: Array.isArray(t.history) ? (t.history as SavedRun[]).slice(-HISTORY) : [] };
      if (isObject(t.lastRun)) saved.lastRun = t.lastRun as unknown as SavedRun;
      if (isObject(t.locators)) saved.locators = t.locators as Record<string, ResolvedLocator>;
      if (text(t.customCode, 100_000)) saved.customCode = t.customCode;
      if (text(t.scenarioId, 80)) saved.scenarioId = t.scenarioId;
      ws.tests.push(saved);
    }
  }
  if (Array.isArray(data.issues)) {
    for (const i of data.issues) {
      if (isObject(i) && text(i.id, 80) && text(i.fingerprint) && isObject(i.what) && Array.isArray(i.steps) && isLocale(i.locale)) ws.issues.push(i as unknown as Issue);
    }
  }
  if (isObject(data.scenarios)) {
    for (const [id, decision] of Object.entries(data.scenarios)) if (decision === 'accepted' || decision === 'rejected') ws.scenarios[id] = decision;
  }
  return ws;
}

type Listener = () => void;

export class WorkspaceStore {
  private data: Workspace;
  private readonly listeners = new Set<Listener>();

  private key = KEY;

  constructor(private readonly store: KeyValueStore) {
    const raw = store.get(KEY);
    this.data = (raw ? parseWorkspace(raw) : null) ?? emptyWorkspace();
  }

  /**
   * Switches to the saved work of one website project, or back to the demo apps' own (null).
   * Each project keeps its own tests, runs, issues and glossary; nothing is shared between them.
   */
  open(projectId: string | null): void {
    this.key = projectId ? `${KEY}:${projectId}` : KEY;
    const raw = this.store.get(this.key);
    this.data = (raw ? parseWorkspace(raw) : null) ?? emptyWorkspace();
    for (const listener of [...this.listeners]) listener();
  }

  get value(): Workspace {
    return this.data;
  }

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private commit(): void {
    this.store.set(this.key, JSON.stringify(this.data));
    for (const listener of [...this.listeners]) listener();
  }

  exportJson(): string {
    return JSON.stringify(this.data, null, 1);
  }

  /** Replaces everything with the file's content. Returns false, and changes nothing, when the file is not a workspace. */
  importJson(raw: string): boolean {
    const parsed = parseWorkspace(raw);
    if (!parsed) return false;
    this.data = parsed;
    this.commit();
    return true;
  }

  reset(): void {
    this.data = emptyWorkspace();
    this.commit();
  }

  /* ---------- Glossary ---------- */

  addGlossary(entry: GlossaryEntry): void {
    const term = entry.term.trim();
    if (!term) return;
    this.data.glossary = [...this.data.glossary.filter((g) => !(g.locale === entry.locale && g.term.toLowerCase() === term.toLowerCase())), { ...entry, term }];
    this.commit();
  }

  removeGlossary(term: string, locale: Locale): void {
    this.data.glossary = this.data.glossary.filter((g) => !(g.locale === locale && g.term === term));
    this.commit();
  }

  /* ---------- Tests ---------- */

  test(id: string): SavedTest | undefined {
    return this.data.tests.find((t) => t.id === id);
  }

  saveTest(test: TestCase, type: ScenarioType = 'automation', scenarioId?: string): SavedTest {
    const existing = this.test(test.id);
    if (existing) {
      existing.test = test;
      existing.title = test.title;
      this.commit();
      return existing;
    }
    const saved: SavedTest = { id: test.id, title: test.title, locale: test.locale, appId: test.appId, test, type, createdAt: Date.now(), history: [] };
    if (scenarioId) saved.scenarioId = scenarioId;
    this.data.tests.push(saved);
    this.commit();
    return saved;
  }

  updateTest(id: string, change: (test: SavedTest) => void): void {
    const saved = this.test(id);
    if (!saved) return;
    change(saved);
    this.commit();
  }

  removeTest(id: string): void {
    this.data.tests = this.data.tests.filter((t) => t.id !== id);
    this.commit();
  }

  /** Records a run on a saved test. A test that is not saved is left alone. */
  recordRun(test: TestCase, run: RunResult, healed = 0): void {
    const saved = this.test(test.id);
    if (!saved) return;
    saved.lastRun = summariseRun(test, run, healed);
    saved.history = [...saved.history, saved.lastRun].slice(-HISTORY);
    if (run.verdict.result === 'passed') saved.locators = locatorsOf(run);
    this.commit();
  }

  /* ---------- Issues ---------- */

  /** Adds an issue, or counts it again when the same one was already reported. */
  reportIssue(issue: Omit<Issue, 'id' | 'count' | 'firstSeen' | 'lastSeen' | 'status'>): Issue {
    const now = Date.now();
    const known = this.data.issues.find((i) => i.fingerprint === issue.fingerprint);
    if (known) {
      known.count += 1;
      known.lastSeen = now;
      known.status = 'open';
      for (const id of issue.testIds) if (!known.testIds.includes(id)) known.testIds.push(id);
      this.commit();
      return known;
    }
    const created: Issue = { ...issue, id: `i-${now.toString(36)}-${this.data.issues.length + 1}`, count: 1, firstSeen: now, lastSeen: now, status: 'open' };
    this.data.issues.push(created);
    this.commit();
    return created;
  }

  setIssueStatus(id: string, status: Issue['status']): void {
    const issue = this.data.issues.find((i) => i.id === id);
    if (!issue) return;
    issue.status = status;
    this.commit();
  }

  /* ---------- Scenarios ---------- */

  decideScenario(id: string, decision: 'accepted' | 'rejected' | null): void {
    if (decision === null) delete this.data.scenarios[id];
    else this.data.scenarios[id] = decision;
    this.commit();
  }
}

export function locatorsOf(run: RunResult): Record<string, ResolvedLocator> {
  const out: Record<string, ResolvedLocator> = {};
  const cited = run.attempts.find((a) => a.number === run.verdict.citedAttempt);
  for (const record of cited?.steps ?? []) if (record.locator) out[record.stepId] = record.locator;
  return out;
}

export function summariseRun(test: TestCase, run: RunResult, healed = 0): SavedRun {
  const { verdict } = run;
  const summary: SavedRun = { at: run.finishedAt, result: verdict.result, cause: verdict.cause, reason: verdict.reason, attempts: verdict.attempts };
  if (verdict.failedStepId) {
    const index = test.steps.findIndex((s) => s.id === verdict.failedStepId);
    if (index >= 0) summary.failedStep = index + 1;
    const record = run.attempts.find((a) => a.number === verdict.citedAttempt)?.steps.find((r) => r.stepId === verdict.failedStepId);
    if (record) summary.note = record.note;
  }
  if (healed > 0) summary.healed = healed;
  return summary;
}

/* ---------- Home: three plain answers, each from recorded runs only ---------- */

export type ReleaseAnswer = 'no-evidence' | 'no' | 'needs-review' | 'yes';

export interface HomeSummary {
  /** Saved tests whose last run failed as a product bug, and open issues. */
  broken: { tests: SavedTest[]; issues: Issue[] };
  /** Things only the user can settle. */
  needsYou: { neverRun: SavedTest[]; unclear: SavedTest[]; firstManual: SavedTest[]; manual: SavedTest[] };
  release: ReleaseAnswer;
  counts: { tests: number; passed: number; failed: number; other: number; notRun: number };
  /** The oldest "last run" among the tests that count, so the answer shows how fresh it is. */
  oldestRun: number | null;
}

export function homeSummary(ws: Workspace, appId: string): HomeSummary {
  const tests = ws.tests.filter((t) => t.appId === appId);
  const auto = tests.filter((t) => t.type === 'automation');
  const issues = ws.issues.filter((i) => i.appId === appId && i.status === 'open');
  const failed = auto.filter((t) => t.lastRun?.result === 'failed');
  const passed = auto.filter((t) => t.lastRun?.result === 'passed');
  const neverRun = auto.filter((t) => !t.lastRun);
  const unclear = auto.filter((t) => t.lastRun && (t.lastRun.result === 'inconclusive' || t.lastRun.result === 'blocked'));
  const firstManual = tests.filter((t) => t.type === 'first-manual');
  const manual = tests.filter((t) => t.type === 'manual');
  const runs = auto.flatMap((t) => (t.lastRun ? [t.lastRun.at] : []));
  let release: ReleaseAnswer;
  if (auto.length === 0 || passed.length === 0) release = failed.length > 0 || issues.length > 0 ? 'no' : 'no-evidence';
  else if (failed.length > 0 || issues.length > 0) release = 'no';
  else if (neverRun.length > 0 || unclear.length > 0 || firstManual.length > 0) release = 'needs-review';
  else release = 'yes';
  return {
    broken: { tests: failed, issues },
    needsYou: { neverRun, unclear, firstManual, manual },
    release,
    counts: { tests: auto.length, passed: passed.length, failed: failed.length, other: unclear.length, notRun: neverRun.length },
    oldestRun: runs.length > 0 ? Math.min(...runs) : null,
  };
}
