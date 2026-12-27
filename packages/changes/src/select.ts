import { parseDiff, type ChangedFile } from './diff';
import { placeOf, type Place } from './place';

/** What is known of a saved test. `pages` is null when no passing run of the test as it is now was recorded. */
export interface KnownTest {
  id: string;
  title: string;
  /** Addresses of every page its last passing run was on. */
  pages: readonly string[] | null;
  /** The names and texts it uses. */
  words: readonly string[];
}

export type Why =
  /** The change could not be tied to a page, so every test is chosen. */
  | { code: 'cannot-map'; file: string; detail: Extract<Place, { kind: 'unknown' }>['why'] }
  | { code: 'not-a-diff' }
  | { code: 'page'; file: string; route: string }
  | { code: 'word'; file: string; word: string }
  | { code: 'not-recorded' };

export interface Selection {
  /** Every test was chosen, because something could not be tied to a page. */
  everything: boolean;
  files: Array<{ path: string; from?: string; state: ChangedFile['state']; place: Place }>;
  selected: Array<{ id: string; title: string; why: Why[] }>;
  /** Not chosen, each with the reason. There is no third list. */
  skipped: Array<{ id: string; title: string; why: 'other-pages' | 'nothing-runs' }>;
}

const same = (route: string): string => route.replace(/^#?\/+|\/+$/g, '').toLowerCase();

/** Which saved tests a code change can affect. When in doubt a test is chosen: a wrongly skipped one is the worse mistake. */
export function selectTests(diff: string, tests: readonly KnownTest[], routes: readonly string[]): Selection {
  const files = parseDiff(diff);
  if (!files) return { everything: true, files: [], selected: tests.map((one) => ({ id: one.id, title: one.title, why: [{ code: 'not-a-diff' }] })), skipped: [] };
  const all = [...new Set([...routes, ...tests.flatMap((one) => one.pages ?? [])])];
  const placed = files.map((file) => ({ file, place: placeOf(file, all) }));
  const unknown = placed.flatMap(({ file, place }): Why[] => (place.kind === 'unknown' ? [{ code: 'cannot-map', file: file.path, detail: place.why }] : []));
  const out: Selection = { everything: unknown.length > 0, files: placed.map(({ file, place }) => ({ path: file.path, ...(file.from ? { from: file.from } : {}), state: file.state, place })), selected: [], skipped: [] };
  const runs = placed.some(({ place }) => place.kind !== 'none');
  for (const test of tests) {
    const why: Why[] = [...unknown];
    for (const { file, place } of placed) {
      if (place.kind !== 'page') continue;
      const hit = place.routes.find((route) => test.pages?.some((page) => same(page) === same(route)));
      if (hit !== undefined) why.push({ code: 'page', file: file.path, route: hit });
      const changed = file.hunks.flatMap((hunk) => hunk.lines.filter((line) => line.op !== ' ').map((line) => line.text)).join('\n');
      const word = test.words.find((one) => one.trim().length > 2 && changed.includes(one));
      if (word !== undefined) why.push({ code: 'word', file: file.path, word });
    }
    if (runs && test.pages === null) why.push({ code: 'not-recorded' });
    if (why.length > 0) out.selected.push({ id: test.id, title: test.title, why });
    else out.skipped.push({ id: test.id, title: test.title, why: runs ? 'other-pages' : 'nothing-runs' });
  }
  return out;
}
