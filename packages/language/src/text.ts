import type { Locale } from '@qa/core';

/** Text helpers shared by the whole language engine. Rule-based; no AI. */

const QUOTE_RE = /"([^"\n]*)"|\u201C([^\u201D\n]*)\u201D|\u00AB([^\u00BB\n]*)\u00BB|\u201E([^\u201C\n]*)\u201C/g;
const ARABIC_RE = /[\u0600-\u06FF]/g;
const LATIN_RE = /[A-Za-z]/g;

export function hasArabic(text: string): boolean {
  return /[\u0600-\u06FF]/.test(text);
}

export function detectLocale(text: string): Locale {
  const outside = text.replace(QUOTE_RE, ' ');
  const basis = /[\u0600-\u06FFA-Za-z]/.test(outside) ? outside : text;
  const arabic = basis.match(ARABIC_RE)?.length ?? 0;
  const latin = basis.match(LATIN_RE)?.length ?? 0;
  return arabic > latin ? 'ar' : 'en';
}

/** Normalise wording for matching only. The user's own text is never changed. */
export function normalize(text: string): string {
  return text
    .toLowerCase()
    .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[\u064B-\u0652\u0640]/g, '') // tashkeel and tatweel
    .replace(/[\u0623\u0625\u0622\u0671]/g, '\u0627') // alef forms
    .replace(/\u0624/g, '\u0648') // waw with hamza
    .replace(/\u0626/g, '\u064A') // ya with hamza
    .replace(/\u0621/g, '') // lone hamza
    .replace(/\u0649/g, '\u064A') // alef maqsura -> ya
    .replace(/\u0629/g, '\u0647') // ta marbuta -> ha
    .replace(/[\u2019\u2018`]/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

export interface Token {
  /** Exactly what the user wrote. */
  raw: string;
  norm: string;
  /** True when the user put this text in quotation marks: it is taken literally. */
  quote: boolean;
  /** A comma, full stop or line break came right before this token. */
  sepBefore: boolean;
  /** "و" or "ف" was attached to the front and has been split off. */
  conj: boolean;
}

const LEADING = /^[([{<'\u2018\u2019\-\u2013\u2014*#]+/;
const TRAILING = /[)\]}>'\u2018\u2019,\u060C;\u061B.!?\u061F:\u2026\-\u2013\u2014]+$/;
const SEP_CHARS = /[,\u060C;\u061B.!?\u061F\n\r\u2026]/;

export function tokenize(text: string): Token[] {
  const tokens: Token[] = [];
  let sep = false;
  const pushWords = (segment: string): void => {
    // Arabic commas and semicolons always split; a Latin comma splits unless it sits inside a number.
    const spaced = segment
      .replace(/[\u060C\u061B;]/g, ' $& ')
      .replace(/(\D),|,(\D)/g, (m) => m.replace(',', ' , '))
      .replace(/([0-9\u0660-\u0669])([\u0621-\u064A])/g, '$1 $2')
      .replace(/([\u0621-\u064A])([0-9\u0660-\u0669])/g, '$1 $2')
      .replace(/=/g, ' = ');
    for (const chunk of spaced.split(/\s+/)) {
      if (!chunk) continue;
      if (/[\n\r]/.test(chunk)) sep = true;
      const lead = LEADING.exec(chunk)?.[0] ?? '';
      let core = chunk.slice(lead.length);
      const trail = TRAILING.exec(core)?.[0] ?? '';
      core = core.slice(0, core.length - trail.length);
      if (!core) {
        if (SEP_CHARS.test(chunk)) sep = true;
        continue;
      }
      tokens.push({ raw: core, norm: normalize(core), quote: false, sepBefore: sep, conj: false });
      sep = SEP_CHARS.test(trail);
    }
  };
  let last = 0;
  for (const match of text.matchAll(QUOTE_RE)) {
    const before = text.slice(last, match.index);
    if (/[\n\r]/.test(before)) sep = sep || /[\n\r]\s*$/.test(before);
    pushWords(before);
    const inner = (match[1] ?? match[2] ?? match[3] ?? match[4] ?? '').trim();
    tokens.push({ raw: inner, norm: normalize(inner), quote: true, sepBefore: sep, conj: false });
    sep = false;
    last = (match.index ?? 0) + match[0].length;
  }
  pushWords(text.slice(last));
  return tokens;
}

const AR_SUFFIXES = ['ات', 'ين', 'ون', 'ان', 'ها', 'هم', 'كم', 'نا', 'ه', 'ي', 'ك'];

/** A light, predictable stem. It is applied to both sides of every comparison. */
export function key(norm: string): string {
  if (!hasArabic(norm)) {
    let s = norm.replace(/'s$/, '');
    if (s.length > 4 && s.endsWith('ies')) s = `${s.slice(0, -3)}y`;
    else if (s.length > 4 && /(?:ss|x|ch|sh)es$/.test(s)) s = s.slice(0, -2);
    else if (s.length > 3 && s.endsWith('s') && !s.endsWith('ss') && !s.endsWith('us')) s = s.slice(0, -1);
    return s;
  }
  let s = norm;
  if (s.startsWith('لل') && s.length >= 5) s = s.slice(2);
  else if (s.startsWith('ال') && s.length >= 5) s = s.slice(2);
  for (const suffix of AR_SUFFIXES) {
    if (s.endsWith(suffix) && s.length - suffix.length >= 3) {
      s = s.slice(0, -suffix.length);
      break;
    }
  }
  return s;
}

/** Other ways a word may be read: an Arabic word without attached letters (و ف ب ل ك), an English verb without its ending. Most likely first. */
export function alternatives(norm: string): string[] {
  const out = [key(norm)];
  if (!hasArabic(norm)) {
    // "logging" is "log", "removing" is "remove", "added" is "add".
    const base = out[0] ?? '';
    for (const suffix of ['ing', 'ed']) {
      if (!base.endsWith(suffix) || base.length - suffix.length < 3) continue;
      const stem = base.slice(0, -suffix.length);
      for (const form of [stem, `${stem}e`, /([b-df-hj-np-tv-z])\1$/.test(stem) ? stem.slice(0, -1) : '']) if (form && !out.includes(form)) out.push(form);
    }
    return out;
  }
  const add = (rest: string): void => {
    if (rest.length >= 3) {
      const k = key(rest);
      if (!out.includes(k)) out.push(k);
    }
  };
  for (const prefix of ['وبال', 'فبال', 'وال', 'فال', 'بال', 'كال', 'ولل', 'وب', 'ول', 'فب', 'فل', 'و', 'ف', 'ب', 'ل', 'ك']) {
    if (norm.startsWith(prefix)) add(norm.slice(prefix.length));
  }
  return out;
}

const NUMBER_WORDS: Record<string, number> = {
  zero: 0, one: 1, single: 1, two: 2, couple: 2, both: 2, pair: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  'صفر': 0, 'واحد': 1, 'واحده': 1, 'وحده': 1, 'اثنين': 2, 'اثنتين': 2, 'ثنتين': 2, 'ثنين': 2, 'اثنان': 2, 'ثلاث': 3, 'ثلاثه': 3, 'اربع': 4, 'اربعه': 4,
  'خمس': 5, 'خمسه': 5, 'ست': 6, 'سته': 6, 'سبع': 7, 'سبعه': 7, 'ثمان': 8, 'ثمانيه': 8, 'تسع': 9, 'تسعه': 9, 'عشر': 10, 'عشره': 10,
};

/** A count written as a word ("two", "ثلاثة"). Digits are handled by `numberOf`. */
export function numberWord(norm: string): number | null {
  return NUMBER_WORDS[norm] ?? null;
}

/** A number written in digits, e.g. "105", "45.5" or "1,050". */
export function numberOf(norm: string): number | null {
  const plain = norm.replace(/%$/, '');
  if (!/^-?\d{1,3}(?:,\d{3})+(?:\.\d+)?$|^-?\d+(?:\.\d+)?$/.test(plain)) return null;
  const value = Number(plain.replace(/,/g, ''));
  return Number.isFinite(value) ? value : null;
}
