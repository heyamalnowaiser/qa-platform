import type { AppMap, Locale, MapState } from '@qa/core';
import { alternatives, key, normalize, tokenize, type Token } from './text';
import { conceptAt, FUNCTION_WORDS, isFiller, isFillerWord, KNOWN_WORDS } from './vocab';

/** The real names in the app under test: what words are matched against. */
export interface Lexicon {
  buttons: string[];
  fields: Array<{ name: string; secret: boolean }>;
  /** Every text the app has been seen to show: headings, messages, labels, values. */
  texts: string[];
  /** Labels that have a value next to them, such as "Total". */
  valueLabels: string[];
  /** Which pages show each value label, so a check can open the right page first. */
  labelPages?: Record<string, string[]>;
  /** Where each button, field and text was seen, so a step can first go where the thing is. */
  where?: { buttons: Record<string, Where>; fields: Record<string, Where>; texts: Record<string, Where> };
  /** The button that sends each field, when one is clearly attached to it. */
  fieldSubmit?: Record<string, string>;
  /**
   * Buttons nobody saw yet that follow a naming family that was seen: when the app has
   * "Add: X" for four things and "Remove: X" for two of them, the other two are expected.
   * A match on one of these is always shown as a guess.
   */
  expectedButtons?: string[];
  /** The page a press was always seen to end on, so the engine knows where the user is afterwards. */
  leads?: Record<string, string>;
}

export type PathStep = MapState['path'][number];

export interface Where {
  /** Every page it was seen on. */
  pages: string[];
  /** Pages that show it as soon as they are opened, before anything is done. */
  plainPages: string[];
  /** Recorded ways to a screen that has it, shortest first, when it needs something done before it shows. */
  ways?: Way[];
}

export interface Way {
  steps: PathStep[];
  /** The page the way ends on. */
  pageId: string;
}

export type GlossaryKind = 'button' | 'field' | 'text' | 'label' | 'page' | 'ignore';

/** One thing the user taught the project: "when I say X, I mean Y". */
export interface GlossaryEntry {
  term: string;
  locale: Locale;
  kind: GlossaryKind;
  /** The real name in the app, or the page id. Empty for "ignore". */
  value: string;
}

export function lexiconFromMap(map: AppMap): Lexicon {
  const buttons = new Set<string>();
  const fields = new Map<string, boolean>();
  const texts = new Set<string>();
  const valueLabels = new Set<string>();
  const labelPages: Record<string, string[]> = {};
  for (const state of map.states) {
    const s = state.survey;
    for (const name of [...s.buttons, ...s.links]) buttons.add(name);
    for (const field of s.fields) fields.set(field.name, field.secret || (fields.get(field.name) ?? false));
    for (const text of [...s.headings, ...s.messages, ...s.texts]) texts.add(text);
    for (const pair of s.values) {
      valueLabels.add(pair.label);
      const pages = (labelPages[pair.label] ??= []);
      if (!pages.includes(state.pageId)) pages.push(state.pageId);
      texts.add(pair.label);
      texts.add(pair.value);
    }
  }
  for (const transition of map.transitions) for (const message of transition.newMessages) texts.add(message);

  const where = { buttons: {} as Record<string, Where>, fields: {} as Record<string, Where>, texts: {} as Record<string, Where> };
  const fieldSubmit: Record<string, string> = {};
  const note = (into: Record<string, Where>, name: string, state: MapState): void => {
    const entry = (into[name] ??= { pages: [], plainPages: [] });
    if (!entry.pages.includes(state.pageId)) entry.pages.push(state.pageId);
    const plain = state.path.every((step) => step.kind === 'open');
    if (plain) {
      if (!entry.plainPages.includes(state.pageId)) entry.plainPages.push(state.pageId);
    } else (entry.ways ??= []).push({ steps: state.path, pageId: state.pageId });
  };
  for (const state of map.states) {
    const s = state.survey;
    for (const name of [...s.buttons, ...s.links]) note(where.buttons, name, state);
    for (const field of s.fields) {
      note(where.fields, field.name, state);
      if (field.submit) fieldSubmit[field.name] ??= field.submit;
    }
    // Messages come and go with actions, so only lasting texts say where a text lives.
    for (const text of [...s.headings, ...s.texts]) note(where.texts, text, state);
  }

  for (const group of Object.values(where)) {
    for (const entry of Object.values(group)) if (entry.ways) entry.ways = entry.ways.sort((a, b) => a.steps.length - b.steps.length).slice(0, 6);
  }
  // Where a press ends, when it always ends on the same page.
  const pageOf = new Map(map.states.map((state) => [state.id, state.pageId]));
  const ends = new Map<string, Set<string>>();
  for (const transition of map.transitions) {
    const name = transition.action.kind === 'click' ? transition.action.name : transition.action.submit;
    const to = pageOf.get(transition.to);
    if (!to) continue;
    const seen = ends.get(name) ?? new Set<string>();
    seen.add(to);
    ends.set(name, seen);
  }
  const leads: Record<string, string> = {};
  for (const [name, pages] of ends) if (pages.size === 1) leads[name] = [...pages][0] ?? '';

  // Naming families: "Add to cart: X", "Remove: X".
  const families = new Map<string, Set<string>>();
  for (const name of buttons) {
    const at = name.indexOf(': ');
    if (at <= 0) continue;
    const family = families.get(name.slice(0, at)) ?? new Set<string>();
    family.add(name.slice(at + 2));
    families.set(name.slice(0, at), family);
  }
  const largest = [...families.values()].sort((a, b) => b.size - a.size)[0];
  const expectedButtons: string[] = [];
  for (const [prefix, members] of families) {
    if (!largest || members === largest || members.size < 1 || ![...members].every((m) => largest.has(m))) continue;
    const seen = [...members][0];
    for (const member of largest) {
      if (members.has(member)) continue;
      const name = `${prefix}: ${member}`;
      expectedButtons.push(name);
      const like = seen ? where.buttons[`${prefix}: ${seen}`] : undefined;
      if (like) where.buttons[name] = { pages: like.pages.slice(), plainPages: like.plainPages.slice() };
    }
  }
  return { buttons: [...buttons], fields: [...fields].map(([name, secret]) => ({ name, secret })), texts: [...texts], valueLabels: [...valueLabels], labelPages, where, fieldSubmit, expectedButtons, leads };
}

/** Turn words into comparable ids: a concept id when the word (or phrase) is a known synonym, else its stem. */
export function idsOf(tokens: Array<Pick<Token, 'norm'>>, known: ReadonlySet<string>): string[] {
  const keys = tokens.map((token) => {
    const options = alternatives(token.norm);
    // A general word ("ودفع" is "و" + "دفع") is read before the app's own spelling of it.
    return options.find((option) => KNOWN_WORDS.has(option)) ?? options.find((option) => known.has(option)) ?? options[0] ?? '';
  });
  const ids: string[] = [];
  for (let i = 0; i < keys.length; ) {
    const span = conceptAt(keys, i);
    if (span) {
      ids.push(span.id);
      i += span.length;
    } else {
      ids.push(keys[i] ?? '');
      i++;
    }
  }
  return ids;
}

export interface Candidate {
  name: string;
  norm: string;
  ids: Set<string>;
  plain: Set<string>;
}

const candidateCache = new Map<string, Candidate>();

export function candidate(name: string): Candidate {
  const hit = candidateCache.get(name);
  if (hit) return hit;
  const tokens = tokenize(name.replace(/["\u201C\u201D\u00AB\u00BB]/g, ' '));
  const plain = new Set(tokens.map((t) => key(t.norm)));
  const made: Candidate = { name, norm: tokens.map((t) => t.norm).join(' '), ids: contentIds(tokens, plain), plain };
  candidateCache.set(name, made);
  return made;
}

/** Ids of the words that carry meaning. Filler words are dropped unless they are all there is. */
function contentIds(tokens: Array<Pick<Token, 'norm'>>, known: ReadonlySet<string>): Set<string> {
  const all = idsOf(tokens, known);
  const content = all.filter((id) => !isFiller(id));
  return new Set(content.length > 0 ? content : all);
}

export type MatchHow = 'exact' | 'synonym' | 'partial' | 'glossary' | 'as-written' | 'inferred';

export interface Resolution {
  /** A confident, unique match. */
  best?: { name: string; how: MatchHow; score: number };
  /** Close candidates, best first, when the match is not confident. */
  options: string[];
}

export function knownWords(names: readonly string[]): Set<string> {
  const known = new Set<string>();
  for (const name of names) for (const word of candidate(name).plain) known.add(word);
  return known;
}

function score(queryNorm: string, queryIds: Set<string>, queryPlain: Set<string>, c: Candidate, known: ReadonlySet<string>): { score: number; how: MatchHow } {
  if (queryNorm === c.norm) return { score: 1, how: 'exact' };
  let shared = 0;
  for (const id of queryIds) if (c.ids.has(id)) shared++;
  if (shared === 0) return { score: 0, how: 'partial' };
  if (shared === queryIds.size && shared === c.ids.size) {
    const samePlain = queryPlain.size === c.plain.size && [...queryPlain].every((word) => c.plain.has(word));
    return samePlain ? { score: 0.98, how: 'exact' } : { score: 0.95, how: 'synonym' };
  }
  if (shared === queryIds.size) return { score: 0.6 + (0.3 * shared) / c.ids.size, how: 'partial' };
  if (shared === c.ids.size) {
    // An extra word nobody knows ("the sparkly thing") may be exactly what tells two things apart: offer, do not accept.
    const stranger = [...queryIds].some((id) => !c.ids.has(id) && !known.has(id) && !KNOWN_WORDS.has(id) && !FUNCTION_WORDS.has(id) && !/^[A-Z_]+$/.test(id));
    return { score: stranger ? 0.4 : 0.55 + (0.3 * shared) / queryIds.size, how: 'partial' };
  }
  return { score: (0.5 * shared) / (queryIds.size + c.ids.size - shared), how: 'partial' };
}

export const CONFIDENT = 0.9;
const ACCEPT = 0.65;
const GAP = 0.12;

/** Match the user's words to one of the real names. Never picks between equals: it returns options instead. */
export function resolveName(
  words: Array<Pick<Token, 'norm' | 'raw'>>,
  names: readonly string[],
  glossary: readonly GlossaryEntry[] = [],
  kinds: readonly GlossaryKind[] = [],
  /** Names in the same group mean the same thing (two names of one page), so they never compete. */
  groupOf: (name: string) => string = (name) => name,
): Resolution {
  const content = words.filter((w) => !isFillerWord(w.norm));
  const used = content.length > 0 ? content : words;
  const queryNorm = used.map((w) => w.norm).join(' ');
  const fullNorm = words.map((w) => w.norm).join(' ');
  if (!queryNorm) return { options: [] };

  for (const entry of glossary) {
    if (!kinds.includes(entry.kind)) continue;
    const term = normalize(entry.term);
    if (term === queryNorm || term === fullNorm) return { best: { name: entry.value, how: 'glossary', score: 1 }, options: [] };
  }

  const known = knownWords(names);
  // Concepts are read from all the words ("log out" is one idea even though "out" alone is a filler).
  const queryIds = contentIds(words, known);
  const queryPlain = new Set(used.map((w) => key(w.norm)));
  const scored = names
    .map((name) => {
      const c = candidate(name);
      const exactFull = c.norm === fullNorm ? { score: 1, how: 'exact' as MatchHow } : score(queryNorm, queryIds, queryPlain, c, known);
      return { name, ...exactFull };
    })
    .filter((s) => s.score > 0)
    .sort((a, b) => b.score - a.score);
  const top = scored[0];
  if (!top) return { options: [] };
  const second = scored.find((other) => groupOf(other.name) !== groupOf(top.name));
  const unique = !second || top.score - second.score >= GAP || (top.score >= 0.98 && second.score < 0.98);
  if (top.score >= ACCEPT && unique) return { best: { name: top.name, how: top.how, score: top.score }, options: scored.slice(1, 4).map((s) => s.name) };
  return { options: scored.filter((s) => s.score >= 0.3).slice(0, 4).map((s) => s.name) };
}
