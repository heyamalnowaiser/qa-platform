import { mkdirSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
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
