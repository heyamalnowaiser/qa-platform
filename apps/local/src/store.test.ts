import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { emptyWorkspace } from '@qa/workspace';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { putAway, takeIn } from './inbox';
import { Store } from './store';

let home = '';
beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), 'qa-store-'));
});
afterEach(() => rmSync(home, { recursive: true, force: true }));

describe('the file with the saved work', () => {
  it('no file means no work yet; a file that cannot be opened is an error, never "no work"', () => {
    const store = new Store(home);
    expect(store.workspace('demo')).toBeNull();
    // A folder in its place cannot be read as a file, on every system.
    mkdirSync(join(home, 'demo-workspace.json'));
    expect(() => store.workspace('demo')).toThrow();
    expect(() => store.work('demo')).toThrow();
    expect(() => store.saveWorkspace('demo', '{}')).toThrow();
    expect(readdirSync(home)).toContain('demo-workspace.json');
  });

  it('a file that another program has open for a moment is waited for, and the save arrives', async () => {
    const store = new Store(home);
    const next = JSON.stringify({ ...emptyWorkspace(), glossary: { later: 'kept' } });
    store.saveWorkspace('demo', JSON.stringify(emptyWorkspace()));
    const reader = spawn(process.execPath, ['-e', "require('node:fs').openSync(process.argv[1], 'r'); console.log('open'); setTimeout(() => process.exit(), 600)", join(home, 'demo-workspace.json')]);
    await once(reader.stdout, 'data');
    store.saveWorkspace('demo', next);
    expect(store.workspace('demo')).toBe(next);
    if (reader.exitCode === null) await once(reader, 'exit');
  });

  it('gives the text and its mark from one reading', () => {
    const store = new Store(home);
    const none = store.work('demo');
    store.saveWorkspace('demo', JSON.stringify(emptyWorkspace()));
    const { text, revision } = store.work('demo');
    expect(text).toBe(JSON.stringify(emptyWorkspace()));
    expect(revision).toBe(store.revision('demo'));
    expect(revision).not.toBe(none.revision);
  });

  it('work read only in part stays as it is until the person was told; what waits keeps waiting', () => {
    const store = new Store(home);
    store.saveProject({ id: 'p', name: 'p', origin: 'http://localhost:1/', startPath: '', writes: 'allow', createdAt: 1 });
    const partly = JSON.stringify({ ...emptyWorkspace(), tests: [{ id: 'broken' }] });
    store.saveWorkspace('p', partly);
    putAway(store, 'p', { kind: 'version', appId: 'p', name: '1.0', at: 1 });
    takeIn(store, 'p');
    expect(store.workspace('p')).toBe(partly);
    expect(store.waiting('p')).toHaveLength(1);
  });
});

describe('the list of projects', () => {
  const add = (store: Store, id: string): void => store.saveProject({ id, name: id, origin: 'http://localhost:1/', startPath: '', writes: 'allow', createdAt: 1 });
  const page = { id: 'home', route: '', names: { en: ['Welcome'], ar: ['Welcome'] } };
  const site = { profile: { id: 'c', names: { en: 'c', ar: 'c' }, basePath: '', startPageId: 'home', pages: [page], macros: [] }, map: { appId: 'c', locale: 'en', states: [], transitions: [], actions: 1, truncated: false }, findings: [], stop: 'done', skipped: {}, exploredAt: 1 };

  it('one damaged file takes away its own project and no other, is named, and is not changed', () => {
    const store = new Store(home);
    for (const id of ['a', 'b', 'c', 'd', 'e', 'f']) add(store, id);
    const file = (id: string, name: string): string => join(home, 'projects', id, name);
    writeFileSync(file('a', 'project.json'), '{}');
    writeFileSync(file('b', 'project.json'), '{"id":"b","na');
    writeFileSync(file('d', 'site.json'), '{}');
    writeFileSync(file('e', 'site.json'), JSON.stringify({ ...site, map: { ...site.map, states: [{ id: 's1' }] } }));
    writeFileSync(file('f', 'site.json'), 'null');
    writeFileSync(file('c', 'site.json'), JSON.stringify(site));
    expect(store.projects().map((one) => [one.id, one.explored])).toEqual([['c', true], ['d', false], ['e', false], ['f', false]]);
    expect(store.damaged()).toEqual([{ id: 'a', file: 'project.json' }, { id: 'b', file: 'project.json' }, { id: 'd', file: 'site.json' }, { id: 'e', file: 'site.json' }, { id: 'f', file: 'site.json' }]);
    expect(readFileSync(file('b', 'project.json'), 'utf8')).toBe('{"id":"b","na');
  });

  it('a website explored by an earlier version answers to "home page" as well', () => {
    const store = new Store(home);
    add(store, 'c');
    writeFileSync(join(home, 'projects', 'c', 'site.json'), JSON.stringify(site));
    expect(store.site('c')?.profile.pages[0]?.names).toMatchObject({ en: expect.arrayContaining(['Welcome', 'home page']) as unknown, ar: expect.arrayContaining(['الصفحة الرئيسية']) as unknown });
  });
});
