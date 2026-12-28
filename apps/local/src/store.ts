import { createHash } from 'node:crypto';
import { appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import type { RunResult } from '@qa/core';
import type { SiteData, SiteProject, SiteProjectInfo } from '@qa/explorer';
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

/** Writes the whole file or nothing: a crash never leaves half a file behind. */
function writeJson(file: string, value: unknown): void {
  const temp = `${file}.${process.pid}.tmp`;
  writeFileSync(temp, JSON.stringify(value), { encoding: 'utf8', mode: 0o600 });
  renameSync(temp, file);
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
    return isSafeId(id) ? readJson<Project>(join(this.dir(id), 'project.json')) : null;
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
    return readJson<SiteData>(join(this.dir(id), 'site.json'));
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
    renameSync(temp, file);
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
