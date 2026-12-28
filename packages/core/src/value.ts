import type { ValueSpec } from './model';

/**
 * One definition of "the value next to this label is X". The in-page driver
 * and the generated Playwright code both test the text of the label's parent
 * element against this exact pattern, so they cannot disagree.
 */

const AR_DIGITS = '\u0660\u0661\u0662\u0663\u0664\u0665\u0666\u0667\u0668\u0669';

/** Names for the same unit. The first entry is the canonical one. */
const UNIT_GROUPS: string[][] = [
  ['SAR', 'SR', 'ريال', 'ر.س', 'ريال سعودي', 'riyal', 'riyals'],
  ['USD', '$', 'دولار', 'dollar', 'dollars'],
  ['%', 'percent', 'بالمئة', 'بالمية', 'في المئة'],
];

export function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');
}

export function toWesternDigits(text: string): string {
  return text.replace(/[\u0660-\u0669]/g, (d) => String(AR_DIGITS.indexOf(d)));
}

function digitClass(digit: string): string {
  return `[${digit}${AR_DIGITS[Number(digit)] ?? ''}]`;
}

function numberPattern(value: number): string {
  const [whole = '0', fraction = ''] = String(Math.abs(value)).split('.');
  // Digits in either script, with optional thousands separators.
  const groups: string[] = [];
  for (let i = whole.length; i > 0; i -= 3) groups.unshift(whole.slice(Math.max(0, i - 3), i));
  const wholePattern = groups.map((g) => [...g].map(digitClass).join('')).join('[,\u066C]?');
  const trimmed = fraction.replace(/0+$/, '');
  const fractionPattern = trimmed ? `[.\u066B]${[...trimmed].map(digitClass).join('')}[0\u0660]*` : `(?:[.\u066B][0\u0660]+)?`;
  return `${value < 0 ? '[-\u2212]\\s*' : ''}${wholePattern}${fractionPattern}`;
}

function unitPattern(unit: string): string {
  const wanted = unit.trim().toLowerCase();
  const group = UNIT_GROUPS.find((g) => g.some((name) => name.toLowerCase() === wanted));
  const names = group ?? [unit.trim()];
  return `(?:${names.map(escapeRegExp).join('|')})`;
}

/** The canonical name of a unit ("ريال" and "SAR" are the same unit), or the unit itself. */
export function canonicalUnit(unit: string): string {
  const wanted = unit.trim().toLowerCase();
  return UNIT_GROUPS.find((g) => g.some((name) => name.toLowerCase() === wanted))?.[0] ?? unit.trim();
}

export function isKnownUnit(word: string): boolean {
  const wanted = word.trim().toLowerCase();
  return UNIT_GROUPS.some((g) => g.some((name) => name.toLowerCase() === wanted));
}

/** Regular-expression source that the whole "label + value" text must match. Case-insensitive. */
export function valuePattern(label: string, expected: ValueSpec): string {
  const head = `^\\s*${escapeRegExp(label.trim()).replace(/\s+/g, '\\s+')}\\s*[:\uFF1A]?\\s*`;
  if (expected.number !== undefined) {
    const n = numberPattern(expected.number);
    const digits = `\\d${AR_DIGITS}`;
    if (expected.unit) {
      const u = unitPattern(expected.unit);
      return `${head}(?:${n}\\s*${u}|${u}\\s*${n})\\s*$`;
    }
    // No unit given: any unit is fine, but no other number may be part of the value.
    // A minus that belongs to the number makes it another number; one with a space after it only separates.
    const plain = expected.number < 0 ? '' : `(?<![-\u2212][^\\s${digits}]{0,4})`;
    return `${head}[^${digits}]*${plain}${n}[^${digits}]*$`;
  }
  return `${head}${escapeRegExp((expected.text ?? '').trim()).replace(/\s+/g, '\\s+')}\\s*$`;
}

export function valueMatches(wholeText: string, label: string, expected: ValueSpec): boolean {
  return new RegExp(valuePattern(label, expected), 'i').test(wholeText);
}

/** Is the wanted text there? A number at its edge counts only as a whole number: "Total 105" is not in "Total 1050". */
export function textHolds(text: string, wanted: string): boolean {
  const digits = `\\d${AR_DIGITS}`;
  const starts = new RegExp(`^[${digits}]`).test(wanted) ? `(?<![${digits}])(?<![${digits}][.,\u066B\u066C])` : '';
  const ends = new RegExp(`[${digits}]$`).test(wanted) ? `(?![${digits}])(?![.,\u066B\u066C][${digits}])` : '';
  return new RegExp(`${starts}${escapeRegExp(wanted)}${ends}`, 'i').test(text);
}

/** Does this value stand anywhere in the text, under whatever name? A number counts only as a whole number: 105 is not in 1050. */
export function valueShows(text: string, expected: ValueSpec): boolean {
  if (expected.number !== undefined) {
    const digits = `\\d${AR_DIGITS}`;
    return new RegExp(`(?<![${digits}])(?<![${digits}][.,\u066B\u066C])${numberPattern(expected.number)}(?![${digits}])(?![.,\u066B\u066C][${digits}])`, 'i').test(text);
  }
  const wanted = (expected.text ?? '').trim().replace(/\s+/g, ' ').toLowerCase();
  return wanted !== '' && text.replace(/\s+/g, ' ').toLowerCase().includes(wanted);
}

export function describeValue(expected: ValueSpec): string {
  if (expected.number !== undefined) return expected.unit ? `${expected.number} ${expected.unit}` : String(expected.number);
  return expected.text ?? '';
}
