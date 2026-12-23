import { toWesternDigits } from './value';

/**
 * Reading the figures an app shows: amounts, the part a labelled amount plays in a summary,
 * numbered menu entries, and buttons that belong to one item of a list. General rules shared by
 * exploring and by scenario suggestions; nothing here knows a specific app.
 */

/** The number inside a text such as "94.5 SAR" or "-10 SAR"; null when it has none. */
export function amountOf(text: string): number | null {
  const match = /-?\d+(?:[.,]\d+)?/.exec(toWesternDigits(text).replace(/(\d),(\d{3})/g, '$1$2'));
  if (!match) return null;
  const sign = /[-\u2212]\s*\d/.test(text) ? -1 : 1;
  return sign * Math.abs(Number(match[0].replace(',', '.')));
}

/** The same text with its number replaced: ("45 SAR", 90) gives "90 SAR". */
export function withAmount(text: string, value: number): string {
  const shown = String(Math.round(value * 100) / 100);
  return toWesternDigits(text).replace(/-?\d+(?:[.,]\d+)?/, shown);
}

const fold = (text: string): string =>
  toWesternDigits(text)
    .toLowerCase()
    .replace(/[\u064B-\u0652\u0640]/g, '')
    .replace(/[\u0623\u0625\u0622]/g, '\u0627')
    .replace(/\u0629/g, '\u0647')
    .replace(/\u0649/g, '\u064A');

export type MoneyRole = 'minus' | 'base' | 'result';

/**
 * Everyday money words, by the part they play in a summary: what is taken off, the amount before
 * it, and what is left to pay. General vocabulary, not any app's own labels.
 */
const ROLE_WORDS: Array<[role: MoneyRole, words: string[]]> = [
  ['minus', ['discount', 'cover', 'coverage', 'covered', 'rebate', 'saving', 'savings', 'deduction', 'خصم', 'الخصم', 'تغطيه', 'تخفيض', 'التخفيض']],
  ['base', ['subtotal', 'sub-total', 'fees', 'fee', 'charges', 'فرعي', 'الفرعي', 'رسوم', 'الرسوم']],
  ['result', ['total', 'due', 'payable', 'اجمالي', 'الاجمالي', 'مطلوب', 'المطلوب', 'مستحق', 'المستحق']],
];

export function moneyRole(label: string): MoneyRole | null {
  const words = fold(label).split(/[^\p{L}\p{N}-]+/u);
  for (const [role, list] of ROLE_WORDS) if (words.some((word) => list.includes(word))) return role;
  return null;
}

/** "Remove: Dates box" is the "Remove" button of the item "Dates box". */
export function familyOf(name: string): { family: string; item: string } | null {
  const at = name.indexOf(': ');
  return at > 0 && at < name.length - 2 ? { family: name.slice(0, at), item: name.slice(at + 2) } : null;
}

/** "Cart (2)" counts 2 of "Cart"; "Cart" alone counts none. */
export function counterOf(name: string): { base: string; count: number } {
  const match = /^(.*?)\s*[(\uFF08]\s*(\d+)\s*[)\uFF09]$/.exec(toWesternDigits(name));
  return match ? { base: (match[1] ?? '').trim(), count: Number(match[2]) } : { base: toWesternDigits(name).trim(), count: 0 };
}

/** A percentage a message states ("10% off" gives 0.1); null when it states none. */
export function rateIn(message: string): number | null {
  const match = /(\d+(?:[.,]\d+)?)\s*[%\u066A]/.exec(toWesternDigits(message));
  return match ? Number((match[1] ?? '').replace(',', '.')) / 100 : null;
}

/**
 * The same value the way people really type it, which an app should not mind: an e-mail in
 * capitals, a long number in groups, a code in small letters, and (optionally) spaces around it.
 */
export function typedVariants(value: string, options: { padded?: boolean } = {}): string[] {
  const out: string[] = [];
  if (value.includes('@') && value !== value.toUpperCase()) out.push(value.toUpperCase());
  if (/^\d{7,}$/.test(value)) out.push(`${value.slice(0, 4)} ${value.slice(4, 7)} ${value.slice(7)}`.trim());
  if (/^[A-Z0-9-]+$/.test(value) && /[A-Z]/.test(value)) out.push(value.toLowerCase());
  if (options.padded) out.push(` ${value} `);
  return out;
}
