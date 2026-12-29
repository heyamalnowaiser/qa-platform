import type { BrowserContext } from '@playwright/test';
import { createHash } from 'node:crypto';
import { appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import type { RunResult } from '@qa/core';
import { withSpokenNames, type SiteData, type SiteProject, type SiteProjectInfo } from '@qa/explorer';
import { readWorkspace } from '@qa/workspace';
import { EVIDENCE_KEPT, isEvidenceId, type StoredEvidence } from './evidence';
import { isSafeId } from './guard';

/**
 * Everything the local app keeps, as plain files in one folder in the user's home:
 * outside the project, outside git, and outside any folder that syncs to a cloud drive.
 * Each website is a project with its own folder; deleting the folder deletes the project.
 */

export type Project = SiteProject;
export type ProjectInfo = SiteProjectInfo;
export type { SiteData };

/** Not ".qa-platform": that name is already taken on some computers by an unrelated tool, and its files are not ours to touch. */
export const dataDir = (): string => process.env.QA_LOCAL_HOME ?? join(homedir(), '.qa-platform-local');

function readJson<T>(file: string): T | null {
  try {
    return JSON.parse(readFileSync(file, 'utf8')) as T;
  } catch {
    return null;
  }
}

/** What Playwright calls a storage state. */
export type SignIn = Awaited<ReturnType<BrowserContext['storageState']>>;

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const areTexts = (value: unknown): boolean => Array.isArray(value) && value.every((one) => typeof one === 'string');

/** A project file that can be used. A damaged one must not take the other projects down with it. */
const isProject = (value: unknown, id: string): value is Project => isObject(value) && value.id === id && typeof value.name === 'string' && typeof value.startPath === 'string' && typeof value.origin === 'string' && URL.canParse(value.origin) && (value.writes === 'ask' || value.writes === 'allow') && typeof value.createdAt === 'number';

/** What exploring drew, whole enough to be worked with. */
function isSite(value: unknown): value is SiteData {
  if (!isObject(value) || !isObject(value.profile) || !isObject(value.map) || !Array.isArray(value.findings)) return false;
  const { pages, macros } = value.profile;
  const { states, transitions } = value.map;
  const lists = ['buttons', 'links', 'fields', 'headings', 'messages', 'values', 'texts'];
  return Array.isArray(pages) && pages.every((page) => isObject(page) && typeof page.id === 'string' && typeof page.route === 'string' && isObject(page.names) && areTexts(page.names.en) && areTexts(page.names.ar)) && Array.isArray(macros)
    && Array.isArray(states) && states.every((state) => isObject(state) && isObject(state.survey) && lists.every((list) => Array.isArray((state.survey as Record<string, unknown>)[list]))) && Array.isArray(transitions);
}

/** How long a file that is open elsewhere is waited for. */
const HELD_MS = 3000;

/**
 * Windows does not let a file be replaced while another program has it open, if only to read it for a moment (a virus
 * scanner, a folder that is synchronised, a backup). That moment is waited for; it must not cost a save.
 */
function replaceFile(temp: string, file: string): void {
  for (const end = Date.now() + HELD_MS; ; Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 20)) {
    try {
      renameSync(temp, file);
      return;
    } catch (error) {
      if (!['EPERM', 'EACCES', 'EBUSY'].includes((error as NodeJS.ErrnoException).code ?? '') || Date.now() > end) throw error;
    }
  }
}

/** Writes the whole file or nothing: a crash never leaves half a file behind. */
function writeJson(file: string, value: unknown): void {
  const temp = `${file}.${process.pid}.tmp`;
  writeFileSync(temp, JSON.stringify(value), { encoding: 'utf8', mode: 0o600 });
  replaceFile(temp, file);
}

export class Store {
  constructor(readonly root: string = dataDir()) {
    mkdirSync(join(root, 'projects'), { recursive: true });
  }

  private dir(id: string): string {
    if (!isSafeId(id)) throw new Error('Not a project id');
    return join(this.root, 'projects', id);
  }

  projects(): ProjectInfo[] {
    const out: ProjectInfo[] = [];
    for (const id of readdirSync(join(this.root, 'projects'))) {
      if (!isSafeId(id)) continue;
      const info = this.info(id);
      if (info) out.push(info);
    }
    return out.sort((a, b) => a.createdAt - b.createdAt);
  }

  project(id: string): Project | null {
    const found = isSafeId(id) ? readJson<unknown>(join(this.dir(id), 'project.json')) : null;
    return isProject(found, id) ? found : null;
  }

  /** Files that are there and cannot be read. They are named, never changed: a project with one of them must not just be missing from the list. */
  damaged(): Array<{ id: string; file: 'project.json' | 'site.json' }> {
    const broken = (id: string, file: string, read: unknown): boolean => read === null && existsSync(join(this.dir(id), file));
    return readdirSync(join(this.root, 'projects')).filter(isSafeId).flatMap((id): Array<{ id: string; file: 'project.json' | 'site.json' }> => (broken(id, 'project.json', this.project(id)) ? [{ id, file: 'project.json' }] : broken(id, 'site.json', this.site(id)) ? [{ id, file: 'site.json' }] : []));
  }

  info(id: string): ProjectInfo | null {
    const project = this.project(id);
    if (!project) return null;
    const site = this.site(id);
    return { ...project, explored: !!site, pages: site?.profile.pages.length ?? 0, locale: site?.map.locale ?? null, hasSession: this.hasSession(id) };
  }

  saveProject(project: Project): void {
    mkdirSync(join(this.dir(project.id), 'runs'), { recursive: true });
    writeJson(join(this.dir(project.id), 'project.json'), project);
  }

  removeProject(id: string): void {
    rmSync(this.dir(id), { recursive: true, force: true });
  }

  site(id: string): SiteData | null {
    const found = readJson<unknown>(join(this.dir(id), 'site.json'));
    // A website explored by an earlier version gets the names people use for its pages here.
    return isSite(found) ? { ...found, profile: withSpokenNames(found.profile) } : null;
  }

  saveSite(id: string, site: SiteData): void {
    writeJson(join(this.dir(id), 'site.json'), site);
  }

  private workFile(name: string): string {
    return name === 'demo' ? join(this.root, 'demo-workspace.json') : join(this.dir(name), 'workspace.json');
  }

  /** The saved work of a project, or of the demo apps when the name is "demo". Stored as the text the interface wrote. */
  workspace(name: string): string | null {
    try {
      return readFileSync(this.workFile(name), 'utf8');
    } catch (error) {
      // Only "there is no such file" means that there is no work yet. A file that is there and cannot be opened is never taken for that.
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
      throw error;
    }
  }

  /** The saved work with a mark of it, from one reading. The mark is another one after every change, whoever made it. */
  work(name: string): { text: string | null; revision: string } {
    const text = this.workspace(name);
    return { text, revision: createHash('sha256').update(text ?? '').digest('hex') };
  }

  revision(name: string): string {
    return this.work(name).revision;
  }

  /** Files that were seen to be readable, or were put aside, since this program started. */
  private readonly looked = new Set<string>();

  /** Work that cannot be read, whole or in part, is copied beside the file before anything takes its place. */
  private putAside(name: string): void {
    if (this.looked.has(name)) return;
    const text = this.workspace(name);
    const read = text === null ? { lost: 0 } : readWorkspace(text);
    if (text !== null && (!read || read.lost > 0)) writeFileSync(this.workFile(name).replace(/\.json$/, `.unread-${Date.now()}.json`), text, { encoding: 'utf8', mode: 0o600 });
    this.looked.add(name);
  }

  saveWorkspace(name: string, text: string): void {
    this.putAside(name);
    const file = this.workFile(name);
    const temp = `${file}.${process.pid}.tmp`;
    writeFileSync(temp, text, { encoding: 'utf8', mode: 0o600 });
    replaceFile(temp, file);
  }

  /* ---------- Work done outside the page, waiting to be taken in (see ./inbox) ---------- */

  private waitingFile(id: string, claimed: boolean): string {
    return join(this.dir(id), claimed ? 'outside-work.taking.ndjson' : 'outside-work.ndjson');
  }

  private lines(file: string): string[] {
    try {
      return readFileSync(file, 'utf8').split('\n').filter(Boolean);
    } catch (error) {
      // A failed run may be waiting in a file that cannot be opened: that is not "nothing waits".
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return [];
      throw error;
    }
  }

  addWaiting(id: string, line: string): void {
    appendFileSync(this.waitingFile(id, false), `${line}\n`, { encoding: 'utf8', mode: 0o600 });
  }

  waiting(id: string): string[] {
    return [...this.lines(this.waitingFile(id, true)), ...this.lines(this.waitingFile(id, false))];
  }

  /** Takes the file away from writers first, so a line added meanwhile starts a new one. A file left from a stopped attempt goes first. */
  claimWaiting(id: string): string[] {
    const claimed = this.waitingFile(id, true);
    if (!existsSync(claimed)) {
      try {
        renameSync(this.waitingFile(id, false), claimed);
      } catch {
        return [];
      }
    }
    return this.lines(claimed);
  }

  dropClaimed(id: string): void {
    rmSync(this.waitingFile(id, true), { force: true });
  }

  /* ---------- Pictures a person attached to a manual step ---------- */

  private pictureFile(name: string, picture: string): string {
    if (!/^[a-z0-9][a-z0-9-]{0,59}$/.test(picture)) throw new Error('Not a picture id');
    return join(name === 'demo' ? join(this.root, 'demo-pictures') : join(this.dir(name), 'pictures'), `${picture}.txt`);
  }

  picture(name: string, picture: string): string | null {
    try {
      return readFileSync(this.pictureFile(name, picture), 'utf8');
    } catch {
      return null;
    }
  }

  savePicture(name: string, picture: string, dataUrl: string): void {
    const file = this.pictureFile(name, picture);
    mkdirSync(join(file, '..'), { recursive: true });
    writeFileSync(file, dataUrl, { encoding: 'utf8', mode: 0o600 });
  }

  removePicture(name: string, picture: string): void {
    rmSync(this.pictureFile(name, picture), { force: true });
  }

  /* ---------- A sign-in the user made themselves. It never leaves this folder. ---------- */

  sessionFile(id: string): string {
    return join(this.dir(id), 'session.json');
  }

  hasSession(id: string): boolean {
    return existsSync(this.sessionFile(id));
  }

  /** The sign-in as the browser takes it, and apart from it what a page kept for one tab only (sessionStorage), by address. */
  session(id: string): { state: SignIn; tabs: Record<string, Record<string, string>> } | null {
    const found = readJson<unknown>(this.sessionFile(id));
    if (!isObject(found) || !Array.isArray(found.cookies) || !Array.isArray(found.origins)) return null;
    const tabs = Object.entries(isObject(found.tabs) ? found.tabs : {}).flatMap(([origin, kept]) => (isObject(kept) ? [[origin, Object.fromEntries(Object.entries(kept).filter((entry): entry is [string, string] => typeof entry[1] === 'string'))] as const] : []));
    return { state: { cookies: found.cookies, origins: found.origins } as SignIn, tabs: Object.fromEntries(tabs) };
  }

  saveSession(id: string, state: unknown): void {
    writeJson(this.sessionFile(id), state);
  }

  removeSession(id: string): void {
    rmSync(this.sessionFile(id), { force: true });
  }

  /* ---------- The last full run of each test, with its pictures ---------- */

  saveRun(id: string, run: RunResult): void {
    if (!/^[A-Za-z0-9_-]{1,80}$/.test(run.testId)) return;
    mkdirSync(join(this.dir(id), 'runs'), { recursive: true });
    writeJson(join(this.dir(id), 'runs', `${run.testId}.json`), run);
  }

  /* ---------- Evidence of runs an assistant asked for (see ./evidence) ---------- */

  saveEvidence(id: string, evidence: StoredEvidence): void {
    const folder = join(this.dir(id), 'evidence');
    mkdirSync(folder, { recursive: true });
    writeJson(join(folder, `${evidence.id}.json`), evidence);
    // The name starts with the time, so the oldest come first.
    for (const old of readdirSync(folder).filter((name) => isEvidenceId(name.replace(/\.json$/, ''))).sort().slice(0, -EVIDENCE_KEPT)) rmSync(join(folder, old), { force: true });
  }

  evidence(id: string, evidence: string): StoredEvidence | null {
    return isEvidenceId(evidence) ? readJson<StoredEvidence>(join(this.dir(id), 'evidence', `${evidence}.json`)) : null;
  }

  run(id: string, testId: string): RunResult | null {
    if (!/^[A-Za-z0-9_-]{1,80}$/.test(testId)) return null;
    return readJson<RunResult>(join(this.dir(id), 'runs', `${testId}.json`));
  }
}
