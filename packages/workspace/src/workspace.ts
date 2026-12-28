import { noteSeen, parseFromBug, sawBug, standingOf, type FromBug } from './bug';
import { healInUse, keepHeals, parseHeals, type HealDecision, type HealRecord, type HealReview, type ProposedHeal } from './heals';
import { keepChecks, newestChecks, parseChecks, type CheckResult } from '@qa/checks';
import { isInsidePath, type Cause, type Locale, type Note, type ReasonCode, type ResolvedLocator, type Result, type RunResult, type TestCase } from '@qa/core';
import type { GlossaryEntry } from '@qa/language';
import { parseFailures, type FailureReport } from '@qa/failures';
import { parseTwins, type TwinReport } from '@qa/twins';
import { parsePersona, type PersonaReport } from '@qa/personas';
import { isCurrent, parseProof, sameTest, sameTyped, stepsMark, type Proof } from '@qa/proof';
import type { ScenarioType } from '@qa/scenarios';
import { caseFrom, newId, parseCases, parseFeatures, parseSessions, sessionFrom, lastSessions, sessionResult, type CaseDraft, type Feature, type ManualCase, type ManualSession, type SessionStep } from './manual';
import type { KeyValueStore } from './storage';
import { lookedIn, parseLooked, parseSituations, SITUATIONS_KEPT, type Looked, type Situation } from '@qa/situations';
import { acceptDrop, emptyLedger, follow, parseLedger, type Ledger } from './strictness';
import { cleanPages, visitedPages } from './visited';
import { cleanVersion, parseVersions, versionNow, VERSIONS_KEPT, type Versions } from './versions';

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
  /** Which steps ran (see `stepsMark`). Runs of earlier versions do not have it, so nobody knows whether they speak for the test of today. */
  steps?: string;
  /** Which typed values the test had when it ran (see `SavedTest.typed`). */
  typed?: string;
  /** Checks that held but were true before the press already. */
  weakChecks?: number;
  /** For a test made from a bug report: was a text of the report on the screen when it failed? Missing when the report names none. */
  sawBug?: boolean;
  /** Every page a passing run was on (see ./visited). Runs of earlier versions do not have it. */
  pages?: string[];
  /** Which must-reach situations this run looked for, and where it saw them. */
  looked?: Looked;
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
  /**
   * Changes whenever a typed value changes. It is a word made by chance: a mark worked out from the values would be a
   * trace of a password. A test whose values never changed has none, and neither have its runs, old ones included.
   */
  typed?: string;
  lastRun?: SavedRun;
  history: SavedRun[];
  /** How each step found its element in the last passing run. Used for code and for healing. */
  locators?: Record<string, ResolvedLocator>;
  /** Code the user edited that could not be turned back into steps. It is kept, never overwritten. */
  customCode?: string;
  /** The feature and requirements this test covers, when the user said so. */
  featureId?: string;
  requirementIds?: string[];
  /** What "Prove it can fail" found, for the steps as they were then. Kept apart from `history`: its runs are not runs of the test. */
  proof?: Proof;
  /** What each tester personality found last, for the steps as they were then. Its runs are not runs of the test either. */
  personas?: PersonaReport[];
  /** What the failure simulation found last, for the steps as they were then. No run of the test either. */
  failures?: FailureReport;
  /** What the last twin run found: the same test in Arabic and in English. No run of the test either. */
  twins?: TwinReport;
  /** Set for a test made from a bug report: which one, and whether the bug was ever seen with these steps. */
  fromBug?: FromBug;
}

/** `report`: a bug report someone wrote elsewhere and pasted here. */
export type IssueKind = 'failed-check' | 'finding' | 'judgement' | 'manual' | 'page-check' | 'report';
export const ISSUE_KINDS: readonly IssueKind[] = ['failed-check', 'finding', 'judgement', 'manual', 'page-check', 'report'];
export type Severity = 'high' | 'medium' | 'low';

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
  /** What should have happened, for an issue a person filed from a manual step. */
  expected?: string;
  /** Set by the user; never guessed. */
  severity?: Severity;
  /** Where the screen was when it was seen. */
  address?: string;
  /** Pictures a person attached, kept beside the workspace. */
  pictureIds?: string[];
  featureId?: string;
  requirementIds?: string[];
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
  /** Added in Stage 6. Work saved before it simply has none of these. */
  features: Feature[];
  cases: ManualCase[];
  sessions: ManualSession[];
  /** Results of the page checks, oldest first. */
  checks: CheckResult[];
  /** The accepted picture of a page, by address and window width. */
  baselines: Record<string, Baseline>;
  /** Added in Stage 7: every repair that was proposed, oldest first, and what a person said about it. */
  heals: HealRecord[];
  /** Added in Stage 9: which version a person said is installed, by app, oldest first. */
  versions: Versions;
  /** Added in Stage 9: how strict the tests are, and every change of it (see ./strictness). */
  ledger: Ledger;
  /** Added in Stage 9: what the tests have to run into at least once, in the user's words. */
  situations: Situation[];
}

export interface Baseline {
  pictureId: string;
  at: number;
}
export const baselineKey = (address: string, width: number): string => `${width}|${address}`;

const KEY = 'workspace';
/** Runs kept per test: enough to see a trend, small enough for a browser's storage. */
export const HISTORY = 50;

export const emptyWorkspace = (): Workspace => ({ version: 2, glossary: [], tests: [], issues: [], scenarios: {}, features: [], cases: [], sessions: [], checks: [], baselines: {}, heals: [], versions: {}, ledger: emptyLedger(), situations: [] });

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isLocale = (v: unknown): v is Locale => v === 'en' || v === 'ar';
const text = (v: unknown, max = 2000): v is string => typeof v === 'string' && v.length <= max;

const STEP_KINDS = new Set(['open', 'click', 'fill', 'expectVisible', 'expectHidden', 'expectValue', 'observe']);

function validTest(v: unknown): v is TestCase {
  if (!isObject(v) || !text(v.id, 80) || !text(v.title) || !isLocale(v.locale) || !text(v.appId, 80) || !text(v.startPath, 300) || !text(v.source, 5000) || !Array.isArray(v.steps)) return false;
  // Only relative paths inside the site are accepted, so an imported file cannot point a test at another origin.
  return isInsidePath(v.startPath) && v.steps.length <= 200 && v.steps.every(validStep);
}

/** Every field a step of its kind is read by. One that is missing would stop the page that shows it, at every visit. */
function validStep(s: unknown): boolean {
  if (!isObject(s) || !text(s.id, 20) || typeof s.kind !== 'string' || !STEP_KINDS.has(s.kind) || (s.source !== undefined && !text(s.source, 5000))) return false;
  const named = isObject(s.target) && text(s.target.name);
  switch (s.kind) {
    case 'open':
      return isInsidePath(s.path);
    case 'click':
      return named;
    case 'fill':
      return named && text(s.value, 5000);
    case 'expectVisible':
    case 'expectHidden':
      return text(s.text);
    case 'expectValue':
      return text(s.label) && isObject(s.expected);
    default:
      return true;
  }
}

const RESULTS: Record<Result, true> = { passed: true, failed: true, inconclusive: true, blocked: true };
const CAUSES: Record<Cause, true> = { 'product-bug': true, 'test-problem': true, 'environment-problem': true, 'test-data-problem': true };
const REASONS: Record<ReasonCode, true> = { 'all-checks-held': true, 'check-failed': true, 'no-checks': true, 'element-not-found': true, 'driver-error': true, 'attempts-disagree': true, 'needs-judgement': true, 'check-unconfirmed': true, 'page-in-doubt': true, 'app-not-in-front': true, 'repair-unproven': true, 'step-unsupported': true, 'needs-approval': true, 'bot-check': true, 'left-site': true, 'dialog-dismissed': true };
const oneOf = <T extends string>(known: Record<T, true>, v: unknown): v is T => typeof v === 'string' && Object.hasOwn(known, v);

/** A run with a result nobody knows, or without one, is no run. */
function parseRun(r: unknown): SavedRun | null {
  if (!isObject(r) || typeof r.at !== 'number' || !Number.isFinite(r.at) || !oneOf(RESULTS, r.result) || !oneOf(REASONS, r.reason)) return null;
  const run = { ...r, at: r.at, result: r.result, reason: r.reason, cause: oneOf(CAUSES, r.cause) ? r.cause : null, attempts: Math.max(1, count(r.attempts, 1)) } as SavedRun;
  if (isObject(r.note) && typeof r.note.code === 'string') run.note = { code: r.note.code, params: isObject(r.note.params) ? Object.fromEntries(Object.entries(r.note.params).filter((pair): pair is [string, string] => typeof pair[1] === 'string')) : {} };
  else delete run.note;
  if (typeof r.failedStep !== 'number') delete run.failedStep;
  if (typeof r.healed !== 'number') delete run.healed;
  if (r.typed !== undefined && !text(r.typed, 80)) delete run.typed;
  return withPages(run);
}

const parseLocators = (given: Record<string, unknown>): Record<string, ResolvedLocator> => Object.fromEntries(Object.entries(given).filter((pair): pair is [string, ResolvedLocator] => isObject(pair[1]) && typeof pair[1].strategy === 'string'));

const strings = (v: unknown, max = 2000): string[] => (Array.isArray(v) ? v.filter((item): item is string => typeof item === 'string').map((item) => item.slice(0, max)) : []);
const count = (v: unknown, fallback: number): number => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);

export function parseIssue(i: unknown): Issue | null {
  if (!isObject(i) || !text(i.id, 80) || !text(i.fingerprint, 8000) || !isObject(i.what) || typeof i.what.code !== 'string' || !Array.isArray(i.steps) || !isLocale(i.locale) || !text(i.appId, 80)) return null;
  const params = isObject(i.what.params) ? Object.fromEntries(Object.entries(i.what.params).filter((pair): pair is [string, string] => typeof pair[1] === 'string')) : {};
  const kind = ISSUE_KINDS.find((k) => k === i.kind);
  if (!kind) return null;
  const issue: Issue = { id: i.id, fingerprint: i.fingerprint, kind, appId: i.appId, locale: i.locale, what: { code: i.what.code, params }, steps: strings(i.steps, 4000), testIds: strings(i.testIds, 80), count: Math.max(1, count(i.count, 1)), firstSeen: count(i.firstSeen, 0), lastSeen: count(i.lastSeen, 0), status: i.status === 'closed' ? 'closed' : 'open' };
  if (Array.isArray(i.evidence)) issue.evidence = strings(i.evidence, 8000);
  if (i.basis === 'general' || i.basis === 'profile' || i.basis === 'known-good') issue.basis = i.basis;
  if (typeof i.expected === 'string') issue.expected = i.expected.slice(0, 4000);
  if (i.severity === 'high' || i.severity === 'medium' || i.severity === 'low') issue.severity = i.severity;
  if (typeof i.address === 'string') issue.address = i.address.slice(0, 2000);
  if (Array.isArray(i.pictureIds)) issue.pictureIds = strings(i.pictureIds, 60);
  if (text(i.featureId, 80)) issue.featureId = i.featureId;
  if (Array.isArray(i.requirementIds)) issue.requirementIds = strings(i.requirementIds, 80);
  return issue;
}

const CODE_MAX = 1_000_000;

/** Reads untrusted JSON (an import file or old storage) into a workspace, dropping anything malformed. */
export const parseWorkspace = (raw: string): Workspace | null => readWorkspace(raw)?.work ?? null;

/** The same, with the number of a person's own things (tests, issues, manual work, words) that could not be read. Null when nothing could. */
export function readWorkspace(raw: string): { work: Workspace; lost: number } | null {
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!isObject(data) || data.version !== 2) return null;
  const ws = emptyWorkspace();
  /** Parts of a test that was itself read. */
  let dropped = 0;
  if (Array.isArray(data.glossary)) {
    for (const g of data.glossary) {
      if (isObject(g) && text(g.term, 200) && isLocale(g.locale) && text(g.value, 300) && typeof g.kind === 'string' && ['button', 'field', 'text', 'label', 'page', 'ignore'].includes(g.kind)) ws.glossary.push({ term: g.term, locale: g.locale, kind: g.kind as GlossaryEntry['kind'], value: g.value });
    }
  }
  if (Array.isArray(data.tests)) {
    for (const t of data.tests) {
      if (!isObject(t) || !validTest(t.test) || !text(t.id, 80) || !text(t.title)) continue;
      const type: ScenarioType = t.type === 'manual' || t.type === 'first-manual' ? t.type : 'automation';
      const saved: SavedTest = { id: t.id, title: t.title, locale: t.test.locale, appId: t.test.appId, test: t.test, type, createdAt: typeof t.createdAt === 'number' ? t.createdAt : 0, history: Array.isArray(t.history) ? (t.history as unknown[]).flatMap((r) => parseRun(r) ?? []).slice(-HISTORY) : [] };
      const lastRun = parseRun(t.lastRun);
      if (lastRun) saved.lastRun = lastRun;
      if (isObject(t.locators)) saved.locators = parseLocators(t.locators);
      if (text(t.customCode, CODE_MAX)) saved.customCode = t.customCode;
      else if (typeof t.customCode === 'string' && t.customCode !== '') dropped++;
      if (text(t.typed, 80)) saved.typed = t.typed;
      if (text(t.scenarioId, 80)) saved.scenarioId = t.scenarioId;
      if (text(t.featureId, 80)) saved.featureId = t.featureId;
      if (Array.isArray(t.requirementIds)) saved.requirementIds = t.requirementIds.filter((r): r is string => text(r, 80));
      const proof = parseProof(t.proof);
      if (proof) saved.proof = proof;
      const personas = Array.isArray(t.personas) ? (t.personas as unknown[]).slice(0, 10).flatMap((one) => parsePersona(one) ?? []) : [];
      if (personas.length > 0) saved.personas = personas.filter((one, i) => personas.findIndex((other) => other.persona === one.persona) === i);
      const failures = parseFailures(t.failures);
      if (failures) saved.failures = failures;
      const twins = parseTwins(t.twins);
      if (twins) saved.twins = twins;
      const bug = parseFromBug(t.fromBug);
      if (bug) saved.fromBug = bug;
      ws.tests.push(saved);
    }
  }
  if (Array.isArray(data.issues)) {
    for (const i of data.issues) {
      const issue = parseIssue(i);
      if (issue) ws.issues.push(issue);
    }
  }
  ws.features = parseFeatures(data.features);
  ws.cases = parseCases(data.cases);
  ws.sessions = parseSessions(data.sessions);
  ws.checks = parseChecks(data.checks);
  ws.heals = keepHeals(parseHeals(data.heals), ws.tests);
  ws.versions = parseVersions(data.versions);
  ws.ledger = parseLedger(data.ledger);
  ws.situations = parseSituations(data.situations);
  if (isObject(data.baselines)) for (const [key, b] of Object.entries(data.baselines)) if (key.length < 2100 && isObject(b) && typeof b.pictureId === 'string' && /^[a-z0-9][a-z0-9-]{0,59}$/.test(b.pictureId)) ws.baselines[key] = { pictureId: b.pictureId, at: count(b.at, 0) };
  if (isObject(data.scenarios)) {
    for (const [id, decision] of Object.entries(data.scenarios)) if (decision === 'accepted' || decision === 'rejected') ws.scenarios[id] = decision;
  }
  const lost = (['tests', 'issues', 'features', 'cases', 'sessions', 'situations', 'glossary'] as const).reduce((sum, name) => sum + (Array.isArray(data[name]) ? Math.max(0, data[name].length - ws[name].length) : 0), dropped);
  return { work: ws, lost };
}

/** Saved work that could not be read, whole or in part. What was there is never written over without a copy. */
export interface Unread {
  raw: string;
  /** How many things are missing; null when nothing could be read. */
  lost: number | null;
  /** False when there was no room for a copy: then nothing new is saved until the person has decided. */
  kept: boolean;
}
const COPIES = [1, 2, 3];

type Listener = () => void;

export class WorkspaceStore {
  private data: Workspace = emptyWorkspace();
  private readonly listeners = new Set<Listener>();

  private key = KEY;
  private problem: Unread | null = null;

  constructor(private readonly store: KeyValueStore) {
    this.take();
  }

  /** Reads what is saved. Work nobody can read is put aside before anything new may take its place. */
  private take(): void {
    const raw = this.store.get(this.key);
    const read = raw ? readWorkspace(raw) : null;
    this.data = read?.work ?? emptyWorkspace();
    // Tests from before the ledger start here, with no earlier record.
    follow(this.data, Date.now(), true);
    if (raw && (!read || read.lost > 0)) this.problem = { raw, lost: read ? read.lost : null, kept: this.putAside(raw) };
    else this.problem = this.earlier();
  }

  private earlier(): Unread | null {
    const raw = COPIES.map((n) => this.store.get(this.copyKey(n))).find((copy) => copy !== null) ?? null;
    return raw === null ? null : { raw, lost: readWorkspace(raw)?.lost ?? null, kept: true };
  }

  private copyKey(n: number): string {
    return `unread:${this.key}:${n}`;
  }

  private putAside(raw: string): boolean {
    for (const n of COPIES) {
      const there = this.store.get(this.copyKey(n));
      if (there === raw) return true;
      if (there !== null) continue;
      this.store.set(this.copyKey(n), raw);
      return this.store.get(this.copyKey(n)) === raw;
    }
    return false;
  }

  /** Saved work that could not be read, until the person says what to do with it. */
  get unread(): Unread | null {
    return this.problem;
  }

  /** The person has the unreadable work, or does not need it: the copy they were shown goes, and saving goes on. An older copy is shown next. */
  letUnreadGo(): void {
    for (const n of COPIES) if (this.store.get(this.copyKey(n)) === this.problem?.raw) this.store.remove(this.copyKey(n));
    this.problem = null;
    this.commit();
    this.problem = this.earlier();
  }

  /** What is here is also what is saved. */
  get stored(): boolean {
    return this.store.get(this.key) === JSON.stringify(this.data);
  }

  /** The same work was changed in another window: what is saved now counts, so neither window writes over the other. */
  refresh(key: string): void {
    if (key !== this.key) return;
    this.take();
    for (const listener of [...this.listeners]) listener();
  }

  /**
   * Switches to the saved work of one website project, or back to the demo apps' own (null).
   * Each project keeps its own tests, runs, issues and glossary; nothing is shared between them.
   */
  open(projectId: string | null): void {
    this.key = projectId ? `${KEY}:${projectId}` : KEY;
    this.take();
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
    follow(this.data, Date.now());
    // The only copy of work that could not be read is still in this place.
    if (this.problem?.kept !== false) this.store.set(this.key, JSON.stringify(this.data));
    for (const listener of [...this.listeners]) listener();
  }

  /** The work as it is stored here, passwords included. A file that leaves the app is made by `exportWorkspace`. */
  exportJson(): string {
    return JSON.stringify(this.data, null, 1);
  }

  /** Replaces everything with the file's content. Returns false, and changes nothing, when the file is not a workspace. */
  importJson(raw: string): boolean {
    const parsed = parseWorkspace(raw);
    if (!parsed) return false;
    this.replace(parsed);
    return true;
  }

  /** Replaces everything with work that was already read and checked. */
  replace(next: Workspace): void {
    // First the part that can fail: work that cannot be followed must not take the place of what is here.
    follow(next, Date.now(), true);
    this.data = next;
    this.commit();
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
      // Another step, another name or another typed value: what was proven about the old test says nothing about this one.
      if (JSON.stringify([existing.test.startPath, existing.test.steps]) !== JSON.stringify([test.startPath, test.steps])) {
        delete existing.proof;
        delete existing.personas;
        delete existing.failures;
        delete existing.twins;
      }
      if (!sameTyped(existing.test, test)) {
        existing.typed = newId('v');
        // The bug was seen with the other values.
        delete existing.fromBug?.seen;
      }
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

  /** Keeps what "Prove it can fail" found. The test's last run and its history are not touched. */
  recordProof(id: string, proof: Proof): void {
    const saved = this.test(id);
    // The test may have been edited or removed while its proof was running.
    if (!saved || !isCurrent(proof, saved.test)) return;
    saved.proof = proof;
    this.commit();
  }

  /** A person says which version is installed from now on. The same name again changes nothing. */
  setVersion(appId: string, name: string, at = Date.now()): boolean {
    const clean = cleanVersion(name);
    const now = versionNow(this.data, appId);
    if (clean === '' || now?.name === clean || (now && now.at >= at)) return false;
    this.data.versions[appId] = [...(this.data.versions[appId] ?? []), { name: clean, at }].slice(-VERSIONS_KEPT);
    this.commit();
    return true;
  }

  /** Keeps what the last twin run found. The test's last run and its history are not touched. */
  recordTwins(id: string, report: TwinReport): void {
    const saved = this.test(id);
    if (!saved || report.steps !== stepsMark(saved.test)) return;
    saved.twins = report;
    this.commit();
  }

  /** Keeps what the failure simulation found, in place of what it found before. The test's last run and its history are not touched. */
  recordFailures(id: string, report: FailureReport): void {
    const saved = this.test(id);
    // The test may have been edited or removed meanwhile.
    if (!saved || report.steps !== stepsMark(saved.test)) return;
    saved.failures = report;
    this.commit();
  }

  /** Keeps what a tester personality found, in place of what it found before. The test's last run and its history are not touched. */
  recordPersona(id: string, report: PersonaReport): void {
    const saved = this.test(id);
    // The test may have been edited or removed while the personality was at work.
    if (!saved || report.steps !== stepsMark(saved.test)) return;
    saved.personas = [...(saved.personas ?? []).filter((one) => one.persona !== report.persona), report];
    this.commit();
  }

  removeTest(id: string): void {
    this.data.tests = this.data.tests.filter((t) => t.id !== id);
    this.commit();
  }

  /** Is this very test the saved one? The id comes from the sentence, so a test edited since it was saved has the same id and other steps. */
  keeps(test: TestCase): boolean {
    const saved = this.test(test.id);
    return !!saved && sameTest(saved.test, test);
  }

  /** Records a run on the saved test it was a run of. False, and nothing is kept, when the test is not saved or has other steps. */
  recordRun(test: TestCase, run: RunResult, healed = 0): boolean {
    return this.keeps(test) && this.recordSummary(test.id, summariseRun(test, run, healed, this.test(test.id)?.fromBug), run.verdict.result === 'passed' ? locatorsOf(run) : undefined);
  }

  /**
   * The same for a run that was summed up elsewhere (the command line). Whoever brings it makes sure that it comes once,
   * and compares the typed values where it can (see `keeps`): a summary does not hold them.
   */
  recordSummary(testId: string, given: SavedRun, locators?: Record<string, ResolvedLocator>): boolean {
    const saved = this.test(testId);
    if (!saved || (given.steps !== undefined && given.steps !== stepsMark(saved.test))) return false;
    const summary: SavedRun = { ...given };
    if (saved.typed) summary.typed = saved.typed;
    else delete summary.typed;
    // A run dated later than now was dated by a wrong clock. It may not stay in front of what is recorded today.
    const now = Date.now();
    if (summary.at > now) summary.at = now;
    for (const run of saved.history) if (run.at > now) run.at = Math.min(now, summary.at);
    // Work from elsewhere can arrive late: the newest run stays the last one.
    saved.history = [...saved.history, summary].sort((a, b) => a.at - b.at).slice(-HISTORY);
    const last = saved.history.at(-1);
    if (last) saved.lastRun = last;
    if (locators && last === summary) saved.locators = locators;
    if (saved.fromBug) noteSeen(saved.fromBug, summary, saved.test);
    this.commit();
    return true;
  }

  /* ---------- Must-reach situations ---------- */

  addSituation(given: Omit<Situation, 'id' | 'at'>, now = Date.now()): boolean {
    if (this.data.situations.length >= SITUATIONS_KEPT || this.data.situations.some((one) => one.appId === given.appId && one.text === given.text)) return false;
    this.data.situations.push({ ...given, id: newId('g'), at: now });
    this.commit();
    return true;
  }

  removeSituation(id: string): void {
    this.data.situations = this.data.situations.filter((one) => one.id !== id);
    this.commit();
  }

  /* ---------- Strictness ---------- */

  /** Only a person does this, in the app. Nothing on the command line or over MCP leads here. */
  acceptDrop(id: string, now = Date.now()): boolean {
    if (!acceptDrop(this.data.ledger, id, now)) return false;
    this.commit();
    return true;
  }

  /* ---------- Repairs ---------- */

  /** Writes down the repairs that were proposed for a test, saved or not. The same proposal still waiting is not written twice. */
  recordHeals(test: TestCase, heals: readonly ProposedHeal[], now = Date.now()): string[] {
    const ids = heals.map((heal) => {
      const known = this.data.heals.find((one) => one.decision === 'waiting' && one.testId === test.id && one.stepId === heal.stepId && one.from === heal.from && one.to === heal.to);
      if (known) {
        known.at = now;
        return known.id;
      }
      const id = newId('h');
      this.data.heals.push({ id, at: now, testId: test.id, title: test.title, appId: test.appId, stepId: heal.stepId, kind: heal.kind, from: heal.from, to: heal.to, decision: 'waiting' });
      return id;
    });
    this.data.heals = keepHeals(this.data.heals, this.data.tests);
    this.commit();
    return ids;
  }

  decideHeals(ids: readonly string[], decision: Exclude<HealDecision, 'waiting'>): void {
    for (const one of this.data.heals) if (ids.includes(one.id)) one.decision = decision;
    this.commit();
  }

  /** What a person says about a repair. `undefined` takes it back: not reviewed. */
  reviewHeal(id: string, review: HealReview | undefined, now = Date.now()): void {
    const one = this.data.heals.find((heal) => heal.id === id);
    if (!one) return;
    if (review) Object.assign(one, { review, reviewedAt: now });
    else {
      delete one.review;
      delete one.reviewedAt;
    }
    this.commit();
  }

  /** The saved test that still uses the new name of this repair, if there is one. */
  usesHeal(heal: HealRecord): SavedTest | undefined {
    const saved = this.test(heal.testId);
    return saved && healInUse(heal, saved) ? saved : undefined;
  }

  /** Gives the step its old name again. The repair stays in the list with what was said about it. */
  undoHeal(id: string): boolean {
    const heal = this.data.heals.find((one) => one.id === id);
    const saved = heal && this.usesHeal(heal);
    if (!heal || !saved) return false;
    this.saveTest({ ...saved.test, steps: saved.test.steps.map((step) => (step.id === heal.stepId && (step.kind === 'click' || step.kind === 'fill') ? { ...step, target: { ...step.target, name: heal.from } } : step)) });
    return true;
  }

  /* ---------- Issues ---------- */

  /** Adds an issue, or counts it again when the same one was already reported. */
  reportIssue(issue: Omit<Issue, 'id' | 'count' | 'firstSeen' | 'lastSeen' | 'status'>, now = Date.now()): Issue {
    const known = this.data.issues.find((i) => i.fingerprint === issue.fingerprint);
    if (known) {
      known.count += 1;
      known.lastSeen = Math.max(known.lastSeen, now);
      known.status = 'open';
      for (const id of issue.testIds) if (!known.testIds.includes(id)) known.testIds.push(id);
      if (issue.evidence) known.evidence = issue.evidence;
      if (issue.address) known.address = issue.address;
      if (issue.expected && !known.expected) known.expected = issue.expected;
      if (issue.severity) known.severity = issue.severity;
      if (issue.pictureIds) known.pictureIds = [...new Set([...(known.pictureIds ?? []), ...issue.pictureIds])];
      this.commit();
      return known;
    }
    const created: Issue = { ...issue, id: `i-${now.toString(36)}-${this.data.issues.length + 1}`, count: 1, firstSeen: now, lastSeen: now, status: 'open' };
    this.data.issues.push(created);
    this.commit();
    return created;
  }

  /**
   * Keeps a test made from a bug report, tied to its issue. The report itself becomes an issue when it was pasted.
   * The same report again is the same issue and the same test: what was already seen with these steps stays.
   */
  saveBugTest(test: TestCase, saw: readonly string[], issue: { id: string } | Omit<Issue, 'id' | 'count' | 'firstSeen' | 'lastSeen' | 'status'>, now = Date.now()): { saved: SavedTest; issue: Issue | undefined } {
    const known = 'id' in issue ? this.data.issues.find((i) => i.id === issue.id) : (this.data.issues.find((i) => i.fingerprint === issue.fingerprint) ?? this.reportIssue(issue, now));
    const saved = this.saveTest(test);
    saved.fromBug = { issueId: known?.id ?? '', at: now, saw: [...saw], ...(saved.fromBug?.seen ? { seen: saved.fromBug.seen } : {}) };
    if (known && !known.testIds.includes(test.id)) known.testIds.push(test.id);
    if (known?.featureId && !saved.featureId) {
      saved.featureId = known.featureId;
      saved.requirementIds = [...(known.requirementIds ?? [])];
    }
    this.commit();
    return { saved, issue: known };
  }

  /** A failure of a test made from a bug report is that bug again, not a new issue. A failure that shows something else stays its own issue. */
  reportFailureOf(testId: string, saw: boolean | undefined, issue: Omit<Issue, 'id' | 'count' | 'firstSeen' | 'lastSeen' | 'status'>, now = Date.now()): Issue {
    const bug = this.test(testId)?.fromBug;
    const known = bug && this.data.issues.find((i) => i.id === bug.issueId);
    if (!bug || !known || saw === false) return this.reportIssue(issue, now);
    return this.reportIssue({ ...issue, fingerprint: known.fingerprint, ...(known.kind === 'report' ? { evidence: known.evidence ?? [] } : {}) }, now);
  }

  setIssueStatus(id: string, status: Issue['status']): void {
    const issue = this.data.issues.find((i) => i.id === id);
    if (!issue) return;
    issue.status = status;
    this.commit();
  }

  updateIssue(id: string, change: { severity: Severity | undefined }): void {
    const issue = this.data.issues.find((i) => i.id === id);
    if (!issue) return;
    if (change.severity) issue.severity = change.severity;
    else delete issue.severity;
    this.commit();
  }

  /* ---------- Features and requirements ---------- */

  saveFeature(feature: Omit<Feature, 'id'> & { id?: string }): Feature {
    const made: Feature = { ...feature, id: feature.id ?? newId('f'), name: feature.name.trim(), requirements: feature.requirements.filter((r) => r.text.trim()).map((r) => ({ id: r.id || newId('r'), ref: r.ref.trim(), text: r.text.trim() })) };
    const at = this.data.features.findIndex((f) => f.id === made.id);
    if (at >= 0) this.data.features[at] = made;
    else this.data.features.push(made);
    // A requirement that was taken out must not stay behind as a dead link.
    const kept = new Set(this.data.features.flatMap((f) => f.requirements.map((r) => r.id)));
    for (const linked of [...this.data.tests, ...this.data.cases]) if (linked.requirementIds) linked.requirementIds = linked.requirementIds.filter((id) => kept.has(id));
    this.commit();
    return made;
  }

  /** Removes a feature. Its cases and tests stay, without the link. */
  removeFeature(id: string): void {
    this.data.features = this.data.features.filter((f) => f.id !== id);
    for (const linked of [...this.data.tests, ...this.data.cases]) {
      if (linked.featureId !== id) continue;
      delete linked.featureId;
      linked.requirementIds = [];
    }
    this.commit();
  }

  /* ---------- Manual cases ---------- */

  saveCase(draft: CaseDraft): ManualCase {
    const at = draft.id ? this.data.cases.findIndex((c) => c.id === draft.id) : -1;
    const made = caseFrom(draft, Date.now(), at >= 0 ? this.data.cases[at] : undefined);
    if (at >= 0) this.data.cases[at] = made;
    else this.data.cases.push(made);
    this.commit();
    return made;
  }

  duplicateCase(id: string, title: (old: string) => string): ManualCase | null {
    const from = this.data.cases.find((c) => c.id === id);
    if (!from) return null;
    const now = Date.now();
    const copy: ManualCase = { ...structuredClone(from), id: newId('mc', now), title: title(from.title), createdAt: now, updatedAt: now };
    this.data.cases.splice(this.data.cases.indexOf(from) + 1, 0, copy);
    this.commit();
    return copy;
  }

  /** Moves a case one place among the cases the user is looking at. */
  moveCase(id: string, beside: string): void {
    const from = this.data.cases.findIndex((c) => c.id === id);
    const to = this.data.cases.findIndex((c) => c.id === beside);
    const [one] = from >= 0 && to >= 0 ? this.data.cases.splice(from, 1) : [];
    if (!one) return;
    this.data.cases.splice(to, 0, one);
    this.commit();
  }

  /** Removes a case. What was tested with it stays: a session holds its own copy of the steps. */
  removeCase(id: string): void {
    this.data.cases = this.data.cases.filter((c) => c.id !== id);
    this.commit();
  }

  /* ---------- Manual sessions ---------- */

  session(id: string): ManualSession | undefined {
    return this.data.sessions.find((s) => s.id === id);
  }

  /** Starts a session, or goes on with the one of this case that was not finished. */
  startSession(caseId: string): ManualSession | null {
    const open = this.data.sessions.find((s) => s.caseId === caseId && s.status !== 'finished');
    if (open) return this.changeSession(open.id, (s) => (s.status = 'running'));
    const testCase = this.data.cases.find((c) => c.id === caseId);
    if (!testCase || testCase.steps.length === 0) return null;
    const session = sessionFrom(testCase, Date.now());
    this.data.sessions.push(session);
    this.commit();
    return session;
  }

  /** Changes a session that is still open. A finished one is a record and stays as it is. */
  changeSession(id: string, change: (session: ManualSession) => void): ManualSession | null {
    const session = this.session(id);
    if (!session || session.status === 'finished') return null;
    change(session);
    session.updatedAt = Date.now();
    this.commit();
    return session;
  }

  recordStep(id: string, stepId: string, change: Partial<Pick<SessionStep, 'result' | 'note' | 'pictureId' | 'issueId'>>): ManualSession | null {
    return this.changeSession(id, (session) => {
      const step = session.steps.find((s) => s.id === stepId);
      if (!step) return;
      Object.assign(step, change);
      // Only judging the step is judging it: a note or a picture added later does not make it newer.
      if ('result' in change || step.at === undefined) step.at = Date.now();
      if (step.pictureId === undefined || step.pictureId === '') delete step.pictureId;
    });
  }

  pauseSession(id: string): void {
    this.changeSession(id, (session) => {
      if (session.status === 'running') session.pauses += 1;
      session.status = 'paused';
    });
  }

  finishSession(id: string): void {
    this.changeSession(id, (session) => {
      session.status = 'finished';
      session.finishedAt = Date.now();
    });
  }

  removeSession(id: string): void {
    this.data.sessions = this.data.sessions.filter((s) => s.id !== id);
    this.commit();
  }

  /* ---------- Page checks ---------- */

  recordCheck(check: CheckResult): void {
    if (this.data.checks.some((one) => one.id === check.id)) return;
    this.data.checks = keepChecks([...this.data.checks, check]);
    this.commit();
  }

  /** From now on this picture is how the page must look. A decision only a person makes. */
  acceptPicture(check: CheckResult): void {
    if (!check.pictureIds?.now) return;
    this.data.baselines = { ...this.data.baselines, [baselineKey(check.address, check.width)]: { pictureId: check.pictureIds.now, at: Date.now() } };
    this.commit();
  }

  /** Empties the list of check results. The accepted pictures stay. */
  clearChecks(appId: string): void {
    this.data.checks = this.data.checks.filter((check) => check.appId !== appId);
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

/** A list of pages that is not whole is dropped: the test then counts as "not recorded" and is always chosen. */
function withPages(run: SavedRun): SavedRun {
  const { pages, looked, ...rest } = run;
  const [clean, seen] = [cleanPages(pages), parseLooked(looked)];
  return { ...rest, ...(clean ? { pages: clean } : {}), ...(seen ? { looked: seen } : {}) };
}

export function summariseRun(test: TestCase, run: RunResult, healed = 0, bug?: Pick<FromBug, 'saw'>): SavedRun {
  const { verdict } = run;
  const summary: SavedRun = { at: run.finishedAt, result: verdict.result, cause: verdict.cause, reason: verdict.reason, attempts: verdict.attempts, steps: stepsMark(test) };
  const weak = verdict.expectations.filter((one) => one.weak).length;
  if (weak > 0) summary.weakChecks = weak;
  if (verdict.failedStepId) {
    const index = test.steps.findIndex((s) => s.id === verdict.failedStepId);
    if (index >= 0) summary.failedStep = index + 1;
    const record = run.attempts.find((a) => a.number === verdict.citedAttempt)?.steps.find((r) => r.stepId === verdict.failedStepId);
    if (record) summary.note = record.note;
  }
  if (healed > 0) summary.healed = healed;
  const saw = bug ? sawBug(bug, run) : undefined;
  if (saw !== undefined) summary.sawBug = saw;
  const pages = verdict.result === 'passed' ? visitedPages(run) : null;
  if (pages) summary.pages = pages;
  const looked = lookedIn(run, test.steps.map((step) => step.id));
  if (looked) summary.looked = looked;
  return summary;
}

/* ---------- Home: three plain answers, each from recorded runs only ---------- */

export interface HomeSummary {
  /** Saved tests whose last run failed as a product bug, and open issues. */
  broken: { tests: SavedTest[]; issues: Issue[] };
  /** Things only the user can settle. */
  needsYou: { neverRun: SavedTest[]; changed: SavedTest[]; unclear: SavedTest[]; firstManual: SavedTest[]; manual: SavedTest[]; byHandOpen: ManualCase[]; byHandBad: ManualCase[]; pageChecks: CheckResult[] };
  /** `notRun` holds those that never ran and those not run since their steps changed. */
  counts: { tests: number; passed: number; failed: number; other: number; notRun: number };
}

export function homeSummary(ws: Workspace, appId: string): HomeSummary {
  const tests = ws.tests.filter((t) => t.appId === appId);
  const auto = tests.filter((t) => t.type === 'automation');
  const issues = ws.issues.filter((i) => i.appId === appId && i.status === 'open');
  const failed = auto.filter((t) => standingOf(t) === 'failed');
  // A test made from a bug report that passes without ever showing the bug is not good news: someone has to look.
  const passed = auto.filter((t) => standingOf(t) === 'passed');
  const neverRun = auto.filter((t) => !t.lastRun);
  const changed = auto.filter((t) => standingOf(t) === 'changed');
  const unclear = auto.filter((t) => ['inconclusive', 'blocked'].includes(standingOf(t) ?? ''));
  const firstManual = tests.filter((t) => t.type === 'first-manual' && !ws.cases.some((c) => c.fromTestId === t.id));
  // A suggestion that became a written case is counted as that case, not twice.
  const cases = ws.cases.filter((c) => c.appId === appId);
  const written = new Set(cases.map((c) => c.fromTestId));
  const manual = tests.filter((t) => t.type === 'manual' && !written.has(t.id));
  const last = lastSessions(ws.sessions);
  const saidOf = (c: ManualCase): Result | null => { const session = last.get(c.id); return session ? sessionResult(session) : null; };
  const byHandBad = cases.filter((c) => saidOf(c) === 'failed' || saidOf(c) === 'blocked');
  const byHandOpen = cases.filter((c) => saidOf(c) === null || saidOf(c) === 'inconclusive');
  // The newest result per page only: a page that was fixed and checked again is fine.
  const pageChecks = latestChecks(ws, appId).filter((check) => check.result === 'failed');
  return {
    broken: { tests: failed, issues },
    needsYou: { neverRun, changed, unclear, firstManual, manual, byHandOpen, byHandBad, pageChecks },
    counts: { tests: auto.length, passed: passed.length, failed: failed.length, other: unclear.length, notRun: neverRun.length + changed.length },
  };
}

/** Pictures of the visual check. They are the engine's, can be large, and stay on the device: an export file leaves them out. */
export const checkPicturesOf = (ws: Workspace): string[] => [...ws.checks.flatMap((c) => Object.values(c.pictureIds ?? {})), ...Object.values(ws.baselines).map((b) => b.pictureId)];

/** The newest result of each check on each page and width. */
export const latestChecks = (ws: Workspace, appId: string): CheckResult[] => newestChecks(ws.checks.filter((check) => check.appId === appId));

/** Every picture that something still points at. The rest can go. */
export function picturesOf(ws: Workspace): Set<string> {
  return new Set([...ws.sessions.flatMap((s) => s.steps.flatMap((step) => step.pictureId ?? [])), ...ws.issues.flatMap((i) => i.pictureIds ?? []), ...checkPicturesOf(ws)]);
}
