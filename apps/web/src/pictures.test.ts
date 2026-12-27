import { beforeEach, describe, expect, it, vi } from 'vitest';

const state = { stored: true, saved: true, open: 'a', removed: [] as string[] };
vi.mock('./session', () => ({
  currentProject: () => ({ info: { id: state.open } }),
  workspace: { value: {}, get stored() { return state.stored; } },
  localStore: { settled: (key: string) => Promise.resolve(state.saved && key === 'workspace:a') },
}));
vi.mock('./local', () => ({
  isLocal: true,
  LocalPictures: class {
    constructor(private readonly name: string) {}
    remove(ids: string[]): Promise<void> {
      state.removed.push(...ids.map((id) => `${this.name}/${id}`));
      return Promise.resolve();
    }
  },
}));
vi.mock('@qa/workspace', async (original) => ({ ...(await original<object>()), picturesOf: () => new Set(['pic-2']) }));
const { dropPictures } = await import('./pictures');
const later = (): Promise<void> => new Promise((done) => setTimeout(done, 0));

beforeEach(() => Object.assign(state, { stored: true, saved: true, open: 'a', removed: [] }));

describe('pictures nothing points at any more', () => {
  it('go once the change is saved, and from the project they were in', async () => {
    dropPictures(new Set(['pic-1', 'pic-2']));
    state.open = 'b';
    await later();
    expect(state.removed).toEqual(['a/pic-1']);
  });

  it('stay when the change was refused or did not fit: the work on the disk still points at them', async () => {
    state.saved = false;
    dropPictures(new Set(['pic-1']));
    Object.assign(state, { saved: true, stored: false });
    dropPictures(new Set(['pic-1']));
    await later();
    expect(state.removed).toEqual([]);
  });
});
