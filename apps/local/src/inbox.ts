import type { ResolvedLocator, TestCase } from '@qa/core';
import { parseCheck, type CheckResult } from '@qa/checks';
import { parseFailures, type FailureReport } from '@qa/failures';
import { parseTwins, type TwinReport } from '@qa/twins';
import { parsePersona, type PersonaReport } from '@qa/personas';
import type { NewIssue } from '@qa/authoring';
import { parseIssue, parseWorkspace, picturesOf, readWorkspace, WorkspaceStore, type Issue, type KeyValueStore, type SavedRun } from '@qa/workspace';
import { scrubStored } from './secrets';
import type { Store } from './store';

/**
 * Work done outside the page. The page holds the saved work in memory and writes all of it at every
 * change, so a second writer would lose its results or the page's. The command line and MCP therefore
 * never write the saved work: they add lines to a file of their own, and the local app takes them in
 * when it opens the project.
 */

export type Entry =
  /** `test`: what really ran. The saved test may have been edited since, and the run then says nothing about it. */
  | { kind: 'run'; testId: string; run: SavedRun; test?: TestCase; locators?: Record<string, ResolvedLocator>; issue?: NewIssue }
  /** `bug`: it was made from a bug report. The report is kept as an issue, and the test is tied to it. */
  | { kind: 'test'; test: TestCase; bug?: { at: number; saw: string[]; issue: NewIssue } }
  | { kind: 'issue'; at: number; issue: NewIssue }
  | { kind: 'check'; check: CheckResult }
  | { kind: 'persona'; testId: string; report: PersonaReport }
  | { kind: 'failures'; testId: string; report: FailureReport }
  | { kind: 'twins'; testId: string; report: TwinReport }
  /** A person said on the command line which version is installed. */
  | { kind: 'version'; appId: string; name: string; at: number };

const RESULTS = ['passed', 'failed', 'inconclusive', 'blocked'];
const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

const asIssue = (value: unknown): NewIssue | null => {
  if (!isObject(value)) return null;
  const issue = parseIssue({ ...value, id: 'i-new' });
  if (!issue) return null;
  const rest: Partial<Issue> = { ...issue };
  for (const key of ['id', 'count', 'firstSeen', 'lastSeen', 'status'] as const) delete rest[key];
  return rest as NewIssue;
};

/** The reader of saved work is the one that knows what a test may hold. */
const asTest = (value: unknown): TestCase | null => {
  const test = value as TestCase | undefined;
  return parseWorkspace(JSON.stringify({ version: 2, tests: [{ id: test?.id, title: test?.title, test, createdAt: 0, history: [] }] }))?.tests[0]?.test ?? null;
};

/** Reads one line of the file. A line that is not whole or not ours is left out. */
function readEntry(line: string): Entry | null {
  let value: unknown;
  try {
    value = JSON.parse(line);
  } catch {
    return null;
  }
  if (!isObject(value)) return null;
  if (value.kind === 'check') {
    const check = parseCheck(value.check);
    return check ? { kind: 'check', check } : null;
  }
  if (value.kind === 'persona') {
    const report = parsePersona(value.report);
    return report && typeof value.testId === 'string' ? { kind: 'persona', testId: value.testId, report } : null;
  }
  if (value.kind === 'failures') {
    const report = parseFailures(value.report);
    return report && typeof value.testId === 'string' ? { kind: 'failures', testId: value.testId, report } : null;
  }
  if (value.kind === 'twins') {
    const report = parseTwins(value.report);
    return report && typeof value.testId === 'string' ? { kind: 'twins', testId: value.testId, report } : null;
  }
  if (value.kind === 'version') return typeof value.appId === 'string' && typeof value.name === 'string' && typeof value.at === 'number' ? { kind: 'version', appId: value.appId, name: value.name, at: value.at } : null;
  if (value.kind === 'issue') {
    const issue = asIssue(value.issue);
    return issue && typeof value.at === 'number' ? { kind: 'issue', at: value.at, issue } : null;
  }
  if (value.kind === 'test') {
    const read = asTest(value.test);
    const bug = isObject(value.bug) ? value.bug : null;
    const issue = bug ? asIssue(bug.issue) : null;
    return read ? { kind: 'test', test: read, ...(bug && issue && typeof bug.at === 'number' ? { bug: { at: bug.at, saw: Array.isArray(bug.saw) ? bug.saw.filter((one): one is string => typeof one === 'string').slice(0, 20) : [], issue } } : {}) } : null;
  }
  const run = value.run;
  if (value.kind !== 'run' || typeof value.testId !== 'string' || !isObject(run) || typeof run.at !== 'number' || !RESULTS.includes(String(run.result))) return null;
  const issue = asIssue(value.issue);
  // A line that names what ran and cannot be read says nothing for certain. One of an earlier version names nothing.
  const test = value.test === undefined ? undefined : asTest(value.test);
  if (test === null) return null;
  return { kind: 'run', testId: value.testId, run: run as unknown as SavedRun, ...(test ? { test } : {}), ...(isObject(value.locators) ? { locators: value.locators as Record<string, ResolvedLocator> } : {}), ...(issue ? { issue } : {}) };
}

function apply(work: WorkspaceStore, entry: Entry): void {
  if (entry.kind === 'check') return work.recordCheck(entry.check);
  if (entry.kind === 'persona') {
    const known = work.test(entry.testId)?.personas?.find((one) => one.persona === entry.report.persona);
    // The app may have tried it again since, or the line is read twice: the newer one stays.
    return known && known.at >= entry.report.at ? undefined : work.recordPersona(entry.testId, entry.report);
  }
  if (entry.kind === 'twins') return (work.test(entry.testId)?.twins?.at ?? 0) >= entry.report.at ? undefined : work.recordTwins(entry.testId, entry.report);
  if (entry.kind === 'failures') return (work.test(entry.testId)?.failures?.at ?? 0) >= entry.report.at ? undefined : work.recordFailures(entry.testId, entry.report);
  if (entry.kind === 'version') return void work.setVersion(entry.appId, entry.name, entry.at);
  // The same line read twice (the app was stopped in between) changes nothing.
  if (entry.kind === 'test' && entry.bug) return void (work.test(entry.test.id)?.fromBug ?? work.saveBugTest(entry.test, entry.bug.saw, entry.bug.issue, entry.bug.at));
  if (entry.kind === 'test') return void (work.test(entry.test.id) ?? work.saveTest(entry.test));
  if (entry.kind === 'issue') return void work.reportIssue(entry.issue, entry.at);
  const saved = work.test(entry.testId);
  // The test was deleted since, or the same line is read twice (the app was stopped in between): a bug is not counted twice.
  if (!saved || saved.history.some((one) => one.at === entry.run.at)) return;
  if ((entry.test && !work.keeps(entry.test)) || !work.recordSummary(entry.testId, entry.run, entry.locators)) {
    // Other steps ran than the saved ones: no result of this test. What failed did fail, so it stays an issue, counted once.
    const { issue, run } = entry;
    if (issue && !work.value.issues.some((one) => one.fingerprint === issue.fingerprint && one.lastSeen >= run.at)) work.reportIssue(issue, run.at);
    return;
  }
  if (entry.issue) work.reportFailureOf(entry.testId, entry.run.sawBug, entry.issue, entry.run.at);
}

/** Holds the saved work under its own name; a copy that is put aside goes nowhere near it. */
class Memory implements KeyValueStore {
  private readonly others = new Map<string, string>();
  constructor(public text: string | null) {}
  get(key: string): string | null {
    return key === 'workspace' ? this.text : (this.others.get(key) ?? null);
  }
  set(key: string, value: string): void {
    if (key === 'workspace') this.text = value;
    else this.others.set(key, value);
  }
  remove(key: string): void {
    if (key === 'workspace') this.text = null;
    else this.others.delete(key);
  }
}

/** The saved work of a project together with what waits in the file. Nothing is written. Null when saved work is there and cannot be read, whole or in part: that is not "no work". */
export function readWork(store: Store, projectId: string): WorkspaceStore | null {
  const text = store.workspace(projectId);
  const work = withWaiting(store, projectId, text);
  return text === '' || work.unread ? null : work;
}

/** The same with whatever could be read. Never to be judged by. */
export const workOf = (store: Store, projectId: string): WorkspaceStore => withWaiting(store, projectId, store.workspace(projectId));

function withWaiting(store: Store, projectId: string, text: string | null): WorkspaceStore {
  const work = new WorkspaceStore(new Memory(text));
  for (const line of store.waiting(projectId)) {
    const entry = readEntry(line);
    if (entry) apply(work, entry);
  }
  return work;
}

export const putAway = (store: Store, projectId: string, entry: Entry): void => store.addWaiting(projectId, JSON.stringify(scrubStored(entry)));

/** Moves what waits in the file into the saved work. Only the local app does this. */
export function takeIn(store: Store, projectId: string): void {
  const lines = store.claimWaiting(projectId);
  if (lines.length === 0) return;
  const text = store.workspace(projectId);
  // Saved work that cannot be read, whole or in part, is not replaced before the person was told: the lines keep waiting.
  const read = text === null ? { lost: 0 } : readWorkspace(text);
  if (!read || read.lost > 0) return;
  const memory = new Memory(text);
  const work = new WorkspaceStore(memory);
  const before = picturesOf(work.value);
  for (const line of lines) {
    const entry = readEntry(line);
    if (entry) {
      for (const id of entry.kind === 'check' ? Object.values(entry.check.pictureIds ?? {}) : []) before.add(id);
      apply(work, entry);
    }
  }
  if (memory.text !== null) store.saveWorkspace(projectId, memory.text);
  const after = picturesOf(work.value);
  for (const id of before) if (!after.has(id)) store.removePicture(projectId, id);
  store.dropClaimed(projectId);
}
