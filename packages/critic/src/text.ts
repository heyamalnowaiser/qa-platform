import { alternatives, hasArabic, key, numberOf, numberWord } from '@qa/language';

/**
 * A line as the rules see it: one form of each letter, quoted labels blanked out, and a map back to the
 * exact characters the person wrote, because a finding always quotes those.
 */
export interface Line {
  id: string;
  raw: string;
  norm: string;
  /** For each character of `norm`, where it stands in `raw`. */
  at: number[];
  arabic: boolean;
}

const QUOTED = /"[^"\n]*"|\u201C[^\u201D\n]*\u201D|\u00AB[^\u00BB\n]*\u00BB|\u2018[^\u2019\n]*\u2019|(?<=^|\s)'[^'\n]+'(?=$|[\s.,])/g;
const SAME: Record<string, string> = { '\u0623': '\u0627', '\u0625': '\u0627', '\u0622': '\u0627', '\u0671': '\u0627', '\u0624': '\u0648', '\u0626': '\u064A', '\u0649': '\u064A', '\u0629': '\u0647', '\u060C': ',', '\u061B': ';', '\u061F': '?', '\u2019': "'" };
const DROPPED = /[\u064B-\u0652\u0640\u0621]/;
/** Stands where a quoted label stood. It is no letter, so no word rule matches it. */
export const LABEL = '\u0001';

export function lineOf(id: string, raw: string): Line {
  const blank = new Set<number>();
  for (const match of raw.matchAll(QUOTED)) for (let i = match.index; i < match.index + match[0].length; i++) blank.add(i);
  let norm = '';
  const at: number[] = [];
  for (let i = 0; i < raw.length; i++) {
    const char = raw[i] ?? '';
    if (blank.has(i)) {
      if (norm.endsWith(LABEL)) continue;
      norm += LABEL;
      at.push(i);
      continue;
    }
    if (DROPPED.test(char)) continue;
    const digit = char.charCodeAt(0) - 0x0660;
    norm += digit >= 0 && digit <= 9 ? String(digit) : (SAME[char] ?? (/\s/.test(char) ? ' ' : char.length === char.toLowerCase().length ? char.toLowerCase() : char));
    at.push(i);
  }
  return { id, raw, norm, at, arabic: hasArabic(raw) };
}

/** The exact words of the person for a match in the normal form. */
export function quote(line: Line, start: number, end: number): string {
  const from = line.at[start] ?? 0;
  const last = line.at[end - 1] ?? line.raw.length - 1;
  // Marks above and below Arabic letters were dropped; the ones that belong to the last letter are quoted with it.
  // A quoted label stands as one sign in the normal form; the quote holds all of it.
  let to = line.norm[end - 1] === LABEL ? (line.at[end] ?? line.raw.length) : last + 1;
  while (to < line.raw.length && DROPPED.test(line.raw[to] ?? '')) to++;
  return line.raw.slice(from, to).trim();
}

/** A pattern of whole words. In Arabic the small letters that are written onto a word (and, with, the) may stand in front of it. */
export function words(source: string, arabic: boolean): RegExp {
  return arabic ? new RegExp(String.raw`(?<![\p{L}\p{N}])(?:[وف])?(?:${source})(?![\p{L}\p{N}])`, 'gu') : new RegExp(String.raw`(?<![\p{L}\p{N}-])(?:${source})(?![\p{L}\p{N}-])`, 'gu');
}

export interface Hit {
  start: number;
  end: number;
  text: string;
  groups: Array<string | undefined>;
}
export const hits = (line: Line, pattern: RegExp): Hit[] => [...line.norm.matchAll(pattern)].map((m) => ({ start: m.index, end: m.index + m[0].length, text: m[0], groups: [...m] }));

export interface Word {
  text: string;
  stem: string;
  start: number;
  end: number;
  number: number | null;
}

const WORD = new RegExp(String.raw`${LABEL}|\d+(?:[.,]\d+)*%?|\p{L}[\p{L}\p{N}'-]*`, 'gu');

/** The words of a line, each with a light stem. A quoted label is kept as one word of its own, so that two labels are not taken for the same. */
export function wordsOf(line: Line): Word[] {
  return [...line.norm.matchAll(WORD)].map((m) => {
    const start = m.index;
    const end = start + m[0].length;
    if (m[0] === LABEL) return { text: LABEL, stem: labelAt(line, start), start, end, number: null };
    const forms = alternatives(m[0]);
    const stem = hasArabic(m[0]) ? (forms.find((form) => form !== key(m[0]) && /^(?:[\u0648\u0641]?[\u0628\u0643]?\u0627\u0644|\u0644\u0644|\u0648\u0627\u0644)/.test(m[0])) ?? key(m[0])) : (forms.at(-1) ?? m[0]);
    return { text: m[0], stem, start, end, number: numberOf(m[0].replace(/[.,]$/, '')) ?? numberWord(m[0]) };
  });
}

function labelAt(line: Line, start: number): string {
  const from = line.at[start] ?? 0;
  const next = line.at[start + 1] ?? line.raw.length;
  return `"${line.raw.slice(from + 1, next).replace(/["\u201D\u00BB\u2019'].*$/, '').toLowerCase()}"`;
}

/**
 * One form for a word and its relatives, for comparing two lines only: "cancelled" and "cancelling", "قسيمة" and
 * "قسائم". It is rough on purpose; a rule never rests on one such word alone.
 */
export function canon(text: string): string {
  if (!hasArabic(text)) {
    const forms = alternatives(text);
    return (forms.reduce((best, form) => (form.length < best.length ? form : best), forms[0] ?? text)).replace(/e$/, '').replace(/([b-df-hj-np-tv-z])\1$/, '$1');
  }
  let s = text.replace(/^(?:[وف](?=(?:ال|لل|ب|ي|ت)\p{L}{3}))?(?:(?:ب|ك)?ال|لل)(?=\p{L}{3})/u, '');
  if (s === text) s = s.replace(/^(?:و|ب|ل|ف)(?=[تا]\p{L}{3})/u, '');
  s = key(s.replace(/(?<=\p{L}{3})ت(?:ه|ها|هم|ك|ي)$/u, '')).replace(/^(?:است|يست|تست|مست|ان|ين|تن|ي|ت|ا|م|ن)(?=\p{L}{3})/u, '');
  const bare = s.slice(0, 1) + s.slice(1).replace(/[اوي]/g, '');
  return bare.length >= 2 ? bare : s;
}
