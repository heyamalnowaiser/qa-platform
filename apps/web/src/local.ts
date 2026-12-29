import type { ApiExpectation, CheckKind, CheckResult } from '@qa/checks';
import type { RunEvent, RunResult, TestCase } from '@qa/core';
import type { FailureKind, FailureReport } from '@qa/failures';
import type { TwinReport } from '@qa/twins';
import type { Persona, PersonaReport, Way } from '@qa/personas';
import type { Proof } from '@qa/proof';
import type { SiteData, SiteProjectInfo } from '@qa/explorer';
import type { Heal, HealStop } from '@qa/runner-web';
import type { PictureStore } from '@qa/workspace';
import type { KeyValueStore } from './storage';

/**
 * The local app. When this interface is served from the user's own computer, the page it is
 * served in carries a token; with it, the interface can ask the local engine to drive a real
 * browser. On the public site there is no token and none of this is used: the Lab there
 * tests the demo apps inside the page, as before.
 */

const TOKEN = typeof document === 'undefined' ? null : (document.querySelector<HTMLMetaElement>('meta[name="qa-local"]')?.content ?? null);

export const isLocal = TOKEN !== null;

export interface LocalState {
  projects: SiteProjectInfo[];
  /** Files of a website that are there and cannot be read. */
  damaged: Array<{ id: string; file: 'project.json' | 'site.json' }>;
  busy: 'explore' | 'run' | 'login' | 'check' | 'prove' | 'persona' | 'failures' | 'twins' | null;
  demoWorkspace: string | null;
  demoRevision: string;
  dataDir: string;
  ai: { enabled: boolean; provider: string; models: Record<string, string> };
}

export class LocalError extends Error {
  constructor(readonly code: string) {
    super(code);
  }
}

/** Puts what has not reached the disk where the next load of the page finds it. False when that is not possible. */
let keepUnsaved = (): boolean => true;

async function ask(method: string, path: string, body?: unknown): Promise<Response> {
  const response = await fetch(path, { method, headers: { 'X-QA-Token': TOKEN ?? '', ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  if (!response.ok) {
    const problem = (await response.json().catch(() => ({}))) as { error?: string };
    // The local app was restarted since this page was opened, so the page's pass is old: one fresh load gets the new one.
    if (problem.error === 'no-token' && Date.now() - Number(sessionStorage.getItem('qa-reloaded') ?? 0) > 10_000 && keepUnsaved()) {
      sessionStorage.setItem('qa-reloaded', String(Date.now()));
      window.location.reload();
    }
    throw new LocalError(problem.error ?? `http-${response.status}`);
  }
  return response;
}

async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
  return (await (await ask(method, path, body)).json()) as T;
}

/** Follows a job: the engine answers with one JSON line per event. */
async function follow<E>(path: string, body: unknown, onEvent: (event: E) => void): Promise<void> {
  const response = await ask('POST', path, body);
  const reader = response.body?.getReader();
  if (!reader) return;
  const decoder = new TextDecoder();
  let rest = '';
  for (;;) {
    const { done, value } = await reader.read();
    rest += decoder.decode(value ?? new Uint8Array(), { stream: !done });
    const lines = rest.split('\n');
    rest = lines.pop() ?? '';
    for (const line of lines) if (line.trim()) onEvent(JSON.parse(line) as E);
    if (done) break;
  }
  if (rest.trim()) onEvent(JSON.parse(rest) as E);
}

export type ExploreEvent = { type: 'progress'; pages: number; queued: number; last: string; shot?: string } | { type: 'done'; site: SiteData; kept: boolean } | { type: 'error'; message: string };
export type RunStreamEvent = Exclude<RunEvent, { type: 'attempt-end' }> | { type: 'done'; run: RunResult; heals: Heal[]; stops?: HealStop[] } | { type: 'stopped' } | { type: 'error'; message: string };
export type CheckStreamEvent = { type: 'checking'; kind: CheckKind } | { type: 'checked'; check: CheckResult } | { type: 'done' } | { type: 'stopped' } | { type: 'error'; message: string };
export type ProveStreamEvent = { type: 'first' } | { type: 'fault'; n: number; of: number } | { type: 'result' } | { type: 'done'; proof: Proof } | { type: 'stopped' } | { type: 'error'; message: string };
export type PersonaStreamEvent = { type: 'first' } | { type: 'moment'; way: Way; n: number; of: number } | { type: 'done'; report: PersonaReport } | { type: 'stopped' } | { type: 'error'; message: string };
export type TwinStreamEvent = { type: 'first' } | { type: 'twin'; n: number; of: number } | { type: 'done'; report: TwinReport } | { type: 'stopped' } | { type: 'error'; message: string };
export type FailureStreamEvent = { type: 'first' } | { type: 'failure'; kind: FailureKind; n: number; of: number } | { type: 'done'; report: FailureReport } | { type: 'stopped' } | { type: 'error'; message: string };
export type LoginEvent = { type: 'opened' } | { type: 'done'; saved: boolean } | { type: 'error'; message: string };

export const localApi = {
  state: (): Promise<LocalState> => call('GET', '/api/state'),
  createProject: async (url: string): Promise<SiteProjectInfo> => (await call<{ project: SiteProjectInfo }>('POST', '/api/projects', { url })).project,
  project: (id: string): Promise<{ project: SiteProjectInfo; site: SiteData | null; workspace: string | null; revision: string }> => call('GET', `/api/projects/${id}`),
  changeProject: async (id: string, change: { writes?: 'ask' | 'allow'; name?: string }): Promise<SiteProjectInfo> => (await call<{ project: SiteProjectInfo }>('PATCH', `/api/projects/${id}`, change)).project,
  removeProject: (id: string): Promise<unknown> => call('DELETE', `/api/projects/${id}`),
  removeSession: (id: string): Promise<unknown> => call('DELETE', `/api/projects/${id}/session`),
  explore: (id: string, maxPages: number, onEvent: (event: ExploreEvent) => void): Promise<void> => follow(`/api/projects/${id}/explore`, { maxPages }, onEvent),
  /** `secrets`: values that are never saved, by step id, for this run only. */
  run: (id: string, test: TestCase, approved: string[], healing: boolean, secrets: Record<string, string>, onEvent: (event: RunStreamEvent) => void): Promise<void> => follow(`/api/projects/${id}/run`, { test, approved, healing, secrets }, onEvent),
  check: (id: string, order: { kinds: CheckKind[]; path: string; size: string; locale: string; before?: string; api?: ApiExpectation }, onEvent: (event: CheckStreamEvent) => void): Promise<void> => follow(`/api/projects/${id}/check`, order, onEvent),
  persona: (id: string, test: TestCase, persona: Persona, secrets: Record<string, string>, onEvent: (event: PersonaStreamEvent) => void): Promise<void> => follow(`/api/projects/${id}/persona`, { test, persona, secrets }, onEvent),
  twins: (id: string, test: TestCase, secrets: Record<string, string>, onEvent: (event: TwinStreamEvent) => void): Promise<void> => follow(`/api/projects/${id}/twins`, { test, secrets }, onEvent),
  failures: (id: string, test: TestCase, secrets: Record<string, string>, onEvent: (event: FailureStreamEvent) => void): Promise<void> => follow(`/api/projects/${id}/failures`, { test, secrets }, onEvent),
  prove: (id: string, test: TestCase, secrets: Record<string, string>, onEvent: (event: ProveStreamEvent) => void): Promise<void> => follow(`/api/projects/${id}/prove`, { test, secrets }, onEvent),
  login: (id: string, onEvent: (event: LoginEvent) => void): Promise<void> => follow(`/api/projects/${id}/login`, {}, onEvent),
  stop: (): Promise<unknown> => call('POST', '/api/stop', {}),
  quit: (): Promise<unknown> => call('POST', '/api/quit', {}),
};

/** Where a change waits while the page loads again. */
const LEFT = 'qa-left:';

/**
 * Work that is not on the disk. "changed-elsewhere": another window saved first. "came-between": the same,
 * found out only after the page had loaded again. Anything else: the local app could not be reached or could not write.
 */
export interface Unsaved {
  code: string;
  name: string;
  value: string;
}
const lost = (code: string): boolean => code === 'changed-elsewhere' || code === 'came-between';

/**
 * Saved work kept by the local app in a folder on this computer, instead of in the browser.
 * Reads come from memory (filled when a project is opened); every change is sent to the
 * local app in order, and only the newest of those that wait. A change stays in `unsaved` until the
 * disk has it, so that it can be sent again, and a failed save is reported, never swallowed.
 */
export class LocalWorkspaceStore implements KeyValueStore {
  private readonly cache = new Map<string, string>();
  /** What is on disk as far as this window knows, so that it never writes over the work of another one. */
  private readonly revisions = new Map<string, string>();
  private readonly waiting = new Map<string, string>();
  private readonly unsaved = new Map<string, { value: string; code: string | null }>();
  private sending: Promise<void> | null = null;
  /** The page is on its way to a new load, and everything unsaved is kept for it. */
  private leaving = false;
  private listener: ((problem: Unsaved | null) => void) | null = null;
  private problem: Unsaved | null = null;

  constructor() {
    keepUnsaved = () => {
      if (!this.keep()) return false;
      this.leaving = true;
      // The page is still here when the person chose to stay.
      setTimeout(() => (this.leaving = false), 5000);
      return true;
    };
  }

  /** Called when a save did not reach the disk, so the interface can say so, and with null when it did after all. What went wrong before somebody listened is told at once. */
  set onError(listener: ((problem: Unsaved | null) => void) | null) {
    this.listener = listener;
    if (this.problem) listener?.(this.problem);
  }

  private tell(problem: Unsaved | null): void {
    this.problem = problem;
    this.listener?.(problem);
  }

  /** The person has read it, or has the change as a file. */
  letGo(): void {
    this.tell(null);
  }

  /** The saved work is there and could not be opened: nothing here may look like "there is none". */
  cannotOpen(): void {
    this.tell({ code: 'cannot-open', name: '', value: '' });
  }

  /** Something is not on the disk yet and would be gone with the page. */
  get saving(): boolean {
    return !this.leaving && [...this.unsaved.values()].some((one) => one.code === null || !lost(one.code));
  }

  /** Waits until nothing is on its way any more. True when the last change of this work is on the disk. */
  async settled(key: string): Promise<boolean> {
    while (this.sending) await this.sending;
    return !this.unsaved.has(LocalWorkspaceStore.nameOf(key) ?? '');
  }

  private static nameOf(key: string): string | null {
    if (key === 'workspace') return 'demo';
    return key.startsWith('workspace:') ? key.slice('workspace:'.length) : null;
  }

  /** Keeps every unsaved change for the next load of this page in this tab. */
  keep(): boolean {
    try {
      for (const [name, { value, code }] of this.unsaved) if (code === null || !lost(code)) sessionStorage.setItem(LEFT + name, JSON.stringify({ base: this.revisions.get(name) ?? '', value }));
      return true;
    } catch {
      return false;
    }
  }

  /** Puts what the local app has on disk into memory, without writing it back. */
  load(key: string, value: string | null, revision: string): void {
    const name = LocalWorkspaceStore.nameOf(key);
    if (name) {
      // A change that did not reach the disk, in this page or before it was loaded again, is taken up again if nothing came between.
      const here = this.unsaved.get(name);
      const left = sessionStorage.getItem(LEFT + name);
      sessionStorage.removeItem(LEFT + name);
      const change = here && !lost(here.code ?? '') ? { base: this.revisions.get(name) ?? '', value: here.value } : left === null ? null : (JSON.parse(left) as { base: string; value: string });
      this.revisions.set(name, revision);
      this.unsaved.delete(name);
      if (change && change.value !== value) {
        if (change.base === revision) return this.set(key, change.value);
        this.tell({ code: 'came-between', name, value: change.value });
      }
    }
    if (value === null) this.cache.delete(key);
    else this.cache.set(key, value);
  }

  get(key: string): string | null {
    return this.cache.get(key) ?? null;
  }

  set(key: string, value: string): void {
    this.cache.set(key, value);
    const name = LocalWorkspaceStore.nameOf(key);
    if (!name) return;
    this.waiting.set(name, value);
    this.unsaved.set(name, { value, code: null });
    this.sending ??= this.send().finally(() => (this.sending = null));
  }

  private async send(): Promise<void> {
    for (let next = this.waiting.entries().next(); !next.done; next = this.waiting.entries().next()) {
      const [name, value] = next.value;
      this.waiting.delete(name);
      const base = this.revisions.get(name) ?? '';
      try {
        this.revisions.set(name, (await call<{ revision: string }>('PUT', `/api/workspace/${name}`, { value, base })).revision);
        if (this.waiting.has(name)) continue;
        this.unsaved.delete(name);
        if (this.problem?.name === name && !lost(this.problem.code)) this.tell(null);
      } catch (error) {
        const code = error instanceof LocalError ? error.code : 'failed';
        // A newer change is sent next; it holds this one.
        if (this.waiting.has(name)) continue;
        this.unsaved.set(name, { value, code });
        this.tell({ code, name, value });
      }
    }
  }

  remove(key: string): void {
    this.cache.delete(key);
  }
}

/** Pictures a person attached, kept in the project's folder on this computer. */
export class LocalPictures implements PictureStore {
  constructor(private readonly name: string) {}

  private path = (id: string): string => `/api/pictures/${this.name}/${id}`;

  async put(id: string, dataUrl: string): Promise<void> {
    await call('PUT', this.path(id), { value: dataUrl });
  }

  async get(id: string): Promise<string | null> {
    return (await call<{ value: string | null }>('GET', this.path(id))).value;
  }

  async remove(ids: readonly string[]): Promise<void> {
    for (const id of ids) await call('DELETE', this.path(id));
  }
}
