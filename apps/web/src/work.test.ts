import { afterEach, describe, expect, it, vi } from 'vitest';
import { beginWork, endWork, onBusyNote, onPage, refused, working } from './work';

afterEach(() => {
  for (const one of ['lab', 'checks', 'proof'] as const) endWork(one);
  onBusyNote(() => undefined);
  vi.unstubAllGlobals();
});

describe('one piece of work at a time', () => {
  it('refuses a second start and says so, until the first one is over', () => {
    const said: boolean[] = [];
    onBusyNote((say) => said.push(say));
    expect(refused()).toBe(false);
    beginWork('lab');
    expect([working(), working('lab'), working('checks')]).toEqual([true, true, false]);
    expect(refused()).toBe(true);
    endWork('lab');
    expect(refused()).toBe(false);
    expect(said).toEqual([true, false]);
  });
});

describe('the page that is open', () => {
  it.each([
    ['#/library', true],
    ['#/library?at=test%3A1', true],
    ['#/libraryx', false],
    ['#/?at=library', false],
    ['', false],
  ])('%s', (hash, is) => {
    vi.stubGlobal('window', { location: { hash } });
    expect(onPage('library')).toBe(is);
  });
});
