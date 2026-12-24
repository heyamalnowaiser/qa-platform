import type { AppProfile, Locale } from '@qa/core';
import { candidate, type Lexicon } from './lexicon';
import { normalize } from './text';

/**
 * When a sentence (or a part of one) was not understood, the user is never left at a dead end:
 * these are the real things in the app that sit closest to what was written, to pick by a click.
 * Rule-based: shared words (with the engine's synonyms) and, for typos, shared letter pairs.
 */

export type ChoiceKind = 'button' | 'field' | 'text' | 'page';

export interface Choice {
  kind: ChoiceKind;
  /** The real name in the app; for a page, its first name. */
  name: string;
  /** Set for a page. */
  pageId?: string;
  /** 0 to 1. Zero means "not close, offered so there is something real to pick". */
  score: number;
}

function pairs(text: string): Map<string, number> {
  const out = new Map<string, number>();
  const tight = text.replace(/\s+/g, ' ');
  for (let i = 0; i < tight.length - 1; i++) {
    const pair = tight.slice(i, i + 2);
    if (pair.includes(' ')) continue;
    out.set(pair, (out.get(pair) ?? 0) + 1);
  }
  return out;
}

/** Shared letter pairs, 0 to 1: forgiving of a typo or a missing letter. */
function alike(a: string, b: string): number {
  const left = pairs(a);
  const right = pairs(b);
  let shared = 0;
  let total = 0;
  for (const count of left.values()) total += count;
  for (const count of right.values()) total += count;
  if (total === 0) return 0;
  for (const [pair, count] of left) shared += Math.min(count, right.get(pair) ?? 0);
  return (2 * shared) / total;
}

function closeness(query: string, name: string): number {
  const q = candidate(query);
  const c = candidate(name);
  if (!q.norm || !c.norm) return 0;
  if (q.norm === c.norm) return 1;
  let shared = 0;
  for (const id of q.ids) if (c.ids.has(id)) shared++;
  const words = shared === 0 ? 0 : shared / (q.ids.size + c.ids.size - shared);
  const contained = c.norm.length >= 3 && (q.norm.includes(c.norm) || c.norm.includes(q.norm)) ? 0.7 : 0;
  // Letters alone never beat a real shared word, and never reach "the same".
  const letters = Math.min(0.85, alike(normalize(query), c.norm) * 0.9);
  return Math.max(words === 0 ? 0 : 0.5 + words * 0.5, contained, letters);
}

const ORDER: Record<ChoiceKind, number> = { button: 0, field: 1, page: 2, text: 3 };
const CLOSE = 0.34;

export interface ClosestContext {
  profile: AppProfile;
  lexicon: Lexicon;
  locale: Locale;
  /** Only these kinds are wanted (a question about a button offers buttons). Default: all. */
  kinds?: readonly ChoiceKind[];
}

export function closestChoices(text: string, context: ClosestContext, limit = 6): Choice[] {
  const { profile, lexicon, locale } = context;
  const wanted = new Set<ChoiceKind>(context.kinds ?? ['button', 'field', 'page', 'text']);
  const all: Choice[] = [];
  if (wanted.has('button')) for (const name of lexicon.buttons) all.push({ kind: 'button', name, score: closeness(text, name) });
  // A secret field is never offered: its value must not be typed into a test by a suggestion.
  if (wanted.has('field')) for (const field of lexicon.fields) if (!field.secret) all.push({ kind: 'field', name: field.name, score: closeness(text, field.name) });
  if (wanted.has('page')) {
    for (const page of profile.pages) {
      const names = page.names[locale];
      const best = Math.max(0, ...names.map((name) => closeness(text, name)));
      all.push({ kind: 'page', name: names[0] ?? page.id, pageId: page.id, score: best });
    }
  }
  if (wanted.has('text')) for (const name of lexicon.texts) if (name.length <= 80) all.push({ kind: 'text', name, score: closeness(text, name) });

  const ranked = all.sort((a, b) => b.score - a.score || ORDER[a.kind] - ORDER[b.kind] || a.name.length - b.name.length);
  const out: Choice[] = [];
  const taken = new Set<string>();
  const take = (choice: Choice): void => {
    const id = `${choice.kind}|${choice.pageId ?? choice.name}`;
    if (taken.has(id) || out.length >= limit) return;
    taken.add(id);
    out.push(choice);
  };
  for (const choice of ranked) if (choice.score >= CLOSE) take(choice);
  // Never a dead end: when little is close, real things from the app fill the list, marked as not close.
  if (out.length < Math.min(3, limit)) {
    const fill = [...all.filter((choice) => choice.kind === 'page'), ...all.filter((choice) => choice.kind === 'button'), ...all.filter((choice) => choice.kind === 'field'), ...all.filter((choice) => choice.kind === 'text')];
    for (const choice of fill) {
      if (out.length >= Math.min(3, limit)) break;
      take({ ...choice, score: 0 });
    }
  }
  return out;
}
