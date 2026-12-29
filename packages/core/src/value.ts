import type { ValueSpec } from './model';

/**
 * One definition of "the value next to this label is X". The in-page driver
 * and the generated Playwright code both test the text of the label's parent
 * element against this exact pattern, so they cannot disagree.
 */

const AR_DIGITS = '\u0660\u0661\u0662\u0663\u0664\u0665\u0666\u0667\u0668\u0669';
const FA_DIGITS = '\u06F0\u06F1\u06F2\u06F3\u06F4\u06F5\u06F6\u06F7\u06F8\u06F9';
/** Any digit, inside a character class. */
const DIGITS = `\\d${AR_DIGITS}${FA_DIGITS}`;
/** Marks nobody sees: a browser writes them around amounts to keep the reading order. Written as escapes, so exported code shows them. */
const MARKS = '\\u061C\\u200B-\\u200F\\u202A-\\u202E\\u2060-\\u2069\\uFEFF';
const GAP = `[\\s${MARKS}]*`;
const LETTERS = 'A-Za-z\\u0621-\\u064A';

/** Names for the same unit. The first entry is the canonical one. */
const UNIT_GROUPS: string[][] = [
  ['SAR', 'SR', 'ريال', 'ر.س', 'ر.س.', 'ريال سعودي', 'riyal', 'riyals', 'ريالات', 'ريالا', 'ريالاً', '\uFDFC', '\u20C1'],
  ['USD', '$', 'US$', 'دولار', 'دولار أمريكي', 'dollar', 'dollars'],
  ['%', '\u066A', 'percent', 'بالمئة', 'بالمية', 'في المئة'],
];

export function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');
}

export function toWesternDigits(text: string): string {
  return text.replace(/[\u0660-\u0669\u06F0-\u06F9]/g, (d) => String((d.codePointAt(0) ?? 0) & 0xf));
}

/**
 * A text as it reads: digits of any script, straight or curly quotes and the marks a browser puts around
 * amounts are the same to a person. The exported code has the same rule (WRITTEN_HELPER in @qa/codegen).
 */
export function plainText(text: string): string {
  return toWesternDigits(text)
    .replace(new RegExp(`[${MARKS}]`, 'g'), '')
    .replace(/[\u2018\u2019\u02BC]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\u066B/g, '.')
    .replace(/\u066C/g, ',')
    .replace(/\u066A/g, '%')
    .replace(/\s+/g, ' ')
    .trim();
}

function digitClass(digit: string): string {
  return `[${digit}${AR_DIGITS[Number(digit)] ?? ''}${FA_DIGITS[Number(digit)] ?? ''}]`;
}

function numberPattern(value: number): string {
  const [whole = '0', fraction = ''] = String(Math.abs(value)).split('.');
  // Digits in either script, with optional thousands separators.
  const groups: string[] = [];
  for (let i = whole.length; i > 0; i -= 3) groups.unshift(whole.slice(Math.max(0, i - 3), i));
  const wholePattern = groups.map((g) => [...g].map(digitClass).join('')).join('[,\u066C]?');
  const trimmed = fraction.replace(/0+$/, '');
  const fractionPattern = trimmed ? `[.\u066B]${[...trimmed].map(digitClass).join('')}[0\u0660\u06F0]*` : `(?:[.\u066B][0\u0660\u06F0]+)?`;
  return `${value < 0 ? `[-\u2212]${GAP}` : ''}${wholePattern}${fractionPattern}`;
}

function unitPattern(unit: string): string {
  const wanted = unit.trim().toLowerCase();
  const group = UNIT_GROUPS.find((g) => g.some((name) => name.toLowerCase() === wanted));
  const names = group ?? [unit.trim()];
  return unitNames(names);
}

/** A unit is a whole word: "SR" is not the beginning of another one. */
const unitNames = (names: readonly string[]): string =>
  `(?:${names.map((name) => `${/^\p{L}/u.test(name) ? `(?<![${LETTERS}])` : ''}${escapeRegExp(name)}${/\p{L}$/u.test(name) ? `(?![${LETTERS}])` : ''}`).join('|')})`;

/** The canonical name of a unit ("ريال" and "SAR" are the same unit), or the unit itself. */
export function canonicalUnit(unit: string): string {
  const wanted = unit.trim().toLowerCase();
  return UNIT_GROUPS.find((g) => g.some((name) => name.toLowerCase() === wanted))?.[0] ?? unit.trim();
}

export function isKnownUnit(word: string): boolean {
  const wanted = word.trim().toLowerCase();
  return UNIT_GROUPS.some((g) => g.some((name) => name.toLowerCase() === wanted));
}

/** A text to look for, whatever script its digits are in and however its quotes are drawn. */
const textPattern = (text: string): string =>
  escapeRegExp(plainText(text))
    .replace(/\s+/g, '\\s+')
    .replace(/\d/g, digitClass)
    .replace(/'/g, "['\u2018\u2019\u02BC]")
    .replace(/"/g, '["\u201C\u201D]')
    .replace(/%/g, '[%\u066A]');

/** Regular-expression source that the whole "label + value" text must match. Case-insensitive. */
export function valuePattern(label: string, expected: ValueSpec): string {
  const head = `^${GAP}${escapeRegExp(label.trim().replace(/\s*[:\uFF1A]$/, '')).replace(/\s+/g, '\\s+')}${GAP}[:\uFF1A]?${GAP}`;
  if (expected.number !== undefined) {
    const n = numberPattern(expected.number);
    // A minus that belongs to the number makes it another number; one with a space after it only separates,
    // unless a unit stands between them ("-SAR 105").
    const plain = expected.number < 0 ? '' : `(?<![-\u2212][^\\s${DIGITS}]{0,4})(?<![-\u2212](?:SAR|SR|USD)\\s)`;
    const u = expected.unit ? unitPattern(expected.unit) : '';
    const amount = u ? `(?:${plain}${n}${GAP}${u}|${plain}${u}${GAP}${n})` : `${plain}${n}`;
    // Words may stand around the value, and a remark in brackets may hold a number of its own ("(incl. 15% VAT)").
    // No other number may be part of the value.
    const words = `(?:[^${DIGITS}(]|\\([^()]*\\)|\\((?![^()]*\\)))*`;
    return `${head}(?:[^${DIGITS}]*|${words})${amount}${words}$`;
  }
  return `${head}${textPattern(expected.text ?? '')}${GAP}$`;
}

export function valueMatches(wholeText: string, label: string, expected: ValueSpec): boolean {
  return new RegExp(valuePattern(label, expected), 'i').test(wholeText);
}

/** Is the wanted text there? A number at its edge counts only as a whole number: "Total 105" is not in "Total 1050". */
export function textHolds(text: string, wanted: string): boolean {
  const plain = plainText(wanted);
  const starts = /^\d/.test(plain) ? '(?<!\\d)(?<!\\d[.,])' : '';
  const ends = /\d$/.test(plain) ? '(?!\\d)(?![.,]\\d)' : '';
  return new RegExp(`${starts}${escapeRegExp(plain)}${ends}`, 'i').test(plainText(text));
}

/** Does this value stand anywhere in the text, under whatever name? A number counts only as a whole number: 105 is not in 1050. */
export function valueShows(text: string, expected: ValueSpec): boolean {
  if (expected.number !== undefined) {
    return new RegExp(`(?<![${DIGITS}])(?<![${DIGITS}][.,\u066B\u066C])${numberPattern(expected.number)}(?![${DIGITS}])(?![.,\u066B\u066C][${DIGITS}])`, 'i').test(text);
  }
  const wanted = plainText(expected.text ?? '').toLowerCase();
  return wanted !== '' && plainText(text).toLowerCase().includes(wanted);
}

export function describeValue(expected: ValueSpec): string {
  if (expected.number !== undefined) return expected.unit ? `${expected.number} ${expected.unit}` : String(expected.number);
  return expected.text ?? '';
}
