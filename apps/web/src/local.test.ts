import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { localApi, LocalWorkspaceStore, type Unsaved } from './local';

/** A stand-in for the local app: one file per project, a pass that changes when it is started anew. */
const server = { up: true, pass: true, files: new Map<string, string>(), refuse: '' };
const markOf = (name: string): string => `r:${server.files.get(name) ?? ''}`;
let reloads = 0;

function answer(path: string, init: RequestInit): Response {
  if (!server.up) throw new TypeError('Failed to fetch');
  const reply = (status: number, body: unknown): Response => new Response(JSON.stringify(body), { status });
  if (!server.pass) return reply(403, { error: 'no-token' });
  if (server.refuse) return reply(500, { error: server.refuse });
  const name = path.replace('/api/workspace/', '');
  if (init.method !== 'PUT') return reply(200, {});
  const { value, base } = JSON.parse(String(init.body)) as { value: string; base: string };
  if (base !== markOf(name)) return reply(409, { error: 'changed-elsewhere' });
  server.files.set(name, value);
  return reply(200, { revision: markOf(name) });
}

const open = (key = 'workspace', name = 'demo'): { store: LocalWorkspaceStore; told: Unsaved[] } => {
  const store = new LocalWorkspaceStore();
  store.load(key, server.files.get(name) ?? null, markOf(name));
  const told: Unsaved[] = [];
  store.onError = (problem) => problem && told.push(problem);
  return { store, told };
};

beforeEach(() => {
  Object.assign(server, { up: true, pass: true, refuse: '' });
  server.files.clear();
  server.files.set('demo', 'old');
  reloads = 0;
  const kept = new Map<string, string>();
  vi.stubGlobal('sessionStorage', { getItem: (key: string) => kept.get(key) ?? null, setItem: (key: string, value: string) => kept.set(key, value), removeItem: (key: string) => kept.delete(key) });
  vi.stubGlobal('window', { location: { reload: () => reloads++ } });
  vi.stubGlobal('fetch', (path: string, init: RequestInit) => new Promise((resolve) => resolve(answer(path, init))));
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('work kept by the local app', () => {
  it('a change made while the app was off is still there after the page loads again for another reason', async () => {
    const { store, told } = open();
    server.up = false;
    store.set('workspace', 'new');
    expect(await store.settled('workspace')).toBe(false);
    expect(told.at(-1)?.code).toBe('failed');
    expect(store.saving).toBe(true);
    // Started anew; the next thing the person does is not a save.
    Object.assign(server, { up: true, pass: false });
    await expect(localApi.stop()).rejects.toThrow('no-token');
    expect(reloads).toBe(1);
    server.pass = true;
    const after = open();
    expect(after.store.get('workspace')).toBe('new');
    expect(await after.store.settled('workspace')).toBe(true);
    expect(server.files.get('demo')).toBe('new');
  });

  it('a change that cannot be taken up again is said and can be had, also when nobody listened yet', async () => {
    const { store } = open();
    server.pass = false;
    store.set('workspace', 'mine');
    await store.settled('workspace');
    Object.assign(server, { pass: true });
    server.files.set('demo', 'from the command line');
    const after = open();
    expect(after.store.get('workspace')).toBe('from the command line');
    expect(after.told).toEqual([{ code: 'came-between', name: 'demo', value: 'mine' }]);
  });

  it('says it when the page is not loaded again, and asks before the page is left', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout'] });
    const first = open();
    server.pass = false;
    first.store.set('workspace', 'one');
    await first.store.settled('workspace');
    expect(reloads).toBe(1);
    expect(first.store.saving).toBe(false);
    // The person chose to stay. Within ten seconds there is no second try.
    vi.advanceTimersByTime(5000);
    first.store.set('workspace', 'two');
    await first.store.settled('workspace');
    expect(reloads).toBe(1);
    expect(first.told.at(-1)?.code).toBe('no-token');
    expect(first.store.saving).toBe(true);
  });

  it('does not load the page again when there is no room to keep the change meanwhile', async () => {
    const { store, told } = open();
    vi.stubGlobal('sessionStorage', { getItem: () => null, removeItem: () => undefined, setItem: () => { throw new Error('full'); } });
    server.pass = false;
    store.set('workspace', 'new');
    await store.settled('workspace');
    expect(reloads).toBe(0);
    expect(told.at(-1)?.code).toBe('no-token');
  });

  it('a failed change is not forgotten when another project is opened and this one again', async () => {
    const { store } = open();
    server.refuse = 'disk-full';
    store.set('workspace', 'new');
    await store.settled('workspace');
    server.refuse = '';
    store.load('workspace', 'old', markOf('demo'));
    expect(store.get('workspace')).toBe('new');
    expect(await store.settled('workspace')).toBe(true);
    expect(server.files.get('demo')).toBe('new');
    expect(store.saving).toBe(false);
  });

  it('a save that reaches the disk takes the message back; a refused one leaves the work there alone', async () => {
    const { store } = open();
    const told: Array<Unsaved | null> = [];
    store.onError = (problem) => told.push(problem);
    server.up = false;
    store.set('workspace', 'one');
    await store.settled('workspace');
    server.up = true;
    store.set('workspace', 'two');
    expect(await store.settled('workspace')).toBe(true);
    expect(told.at(-1)).toBeNull();
    server.files.set('demo', 'another window');
    store.set('workspace', 'three');
    expect(await store.settled('workspace')).toBe(false);
    expect(told.at(-1)).toEqual({ code: 'changed-elsewhere', name: 'demo', value: 'three' });
    expect(server.files.get('demo')).toBe('another window');
  });
});
