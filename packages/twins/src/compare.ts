import type { Locale } from '@qa/core';
import { pairPages } from './match';
import { TEXT_MAX, type Difference } from './model';
import type { TwinNode, TwinPage } from './page';

const ARABIC = /[\u0620-\u064A\u0671-\u06D3]/g;
const LATIN = /[A-Za-z]/g;
const count = (text: string, letters: RegExp): number => (text.match(letters) ?? []).length;
const short = (text: string): string => (text.length > TEXT_MAX ? `${text.slice(0, TEXT_MAX - 3)}...` : text);
const all = (node: TwinNode): TwinNode[] => [node, ...node.kids.flatMap(all)];

/** The language most of a page's words are written in. */
export function languageOf(page: TwinPage): Locale | null {
  const words = all(page.body).map((node) => node.text).join(' ');
  const [arabic, latin] = [count(words, ARABIC), count(words, LATIN)];
  if (arabic + latin < 3) return null;
  return arabic > latin ? 'ar' : 'en';
}

const LANGUAGE_NAME = /^(?:english|arabic|en|ar|\u0627\u0644\u0639\u0631\u0628\u064A\u0629|\u0639\u0631\u0628\u064A|\u0639|\u0627\u0644\u0625\u0646\u062C\u0644\u064A\u0632\u064A\u0629|\u0625\u0646\u062C\u0644\u064A\u0632\u064A)$/i;

/** Is this text in the wrong language for its page? Names, addresses and codes are the same in every language. */
function foreign(node: TwinNode, locale: Locale, same: ReadonlySet<string>): boolean {
  const text = node.text.trim();
  if (node.keep || same.has(text.toLowerCase()) || LANGUAGE_NAME.test(text)) return false;
  const [arabic, latin] = [count(text, ARABIC), count(text, LATIN)];
  if (locale === 'en') return arabic >= 3 && latin === 0;
  if (arabic > 0) return false;
  const words = text.replace(/\S+@\S+|(?:https?:\/\/|www\.)\S+|\S+\.(?:com|sa|net|org|io|test)\b/gi, ' ').match(/[A-Za-z][A-Za-z'\u2019]*/g) ?? [];
  return words.some((word) => word.length >= 3 && word !== word.toUpperCase());
}

export interface Compared {
  differences: Difference[];
  texts: number;
}

/** `typed`: what the test wrote into fields, which an app may show again as it is. */
export function comparePages(first: TwinPage, second: TwinPage, from: Locale, to: Locale, typed: readonly string[] = []): Compared {
  const out: Difference[] = [];
  const { pairs, onlyFirst, onlySecond } = pairPages(first.body, second.body);
  const add = (kind: Difference['kind'], where: Locale, text: string, other?: string): void => {
    out.push({ kind, in: where, text: short(text), ...(other === undefined ? {} : { other: short(other) }), url: where === from ? first.url : second.url });
  };
  const said = (node: TwinNode): string => node.whole || node.name || node.tag;
  // Missing in one language: named by what the other language shows there.
  for (const node of onlyFirst) add('missing', to, said(node));
  for (const node of onlySecond) add('missing', from, said(node));

  // A name that stands in the title of both pages is a brand.
  const brands = [first.title, second.title].map((title) => title.toLowerCase().split(/[\s|:,\-\u2013\u2014]+/));
  const same = new Set([...typed.map((value) => value.trim().toLowerCase()), ...(brands[0] ?? []).filter((word) => word !== '' && brands[1]?.includes(word))]);
  for (const [locale, page] of [[from, first], [to, second]] as const) {
    const twin = new Map(locale === from ? [...pairs].map(([path, node]) => [path, node.text] as const) : all(first.body).flatMap((node) => { const pair = pairs.get(node.path); return pair ? [[pair.path, node.text] as const] : []; }));
    for (const node of all(page.body)) if (node.text && foreign(node, locale, same)) add('untranslated', locale, node.text, twin.get(node.path));
  }

  const mirrored = first.dir !== second.dir;
  if (!mirrored) {
    const wrong = first.dir === (from === 'ar' ? 'rtl' : 'ltr') ? to : from;
    add('direction', wrong, wrong === from ? first.dir : second.dir, wrong === from ? second.dir : first.dir);
  }
  let texts = 0;
  for (const node of all(first.body)) {
    const pair = pairs.get(node.path);
    if (!pair) continue;
    if (node.text && pair.text) texts++;
    if (!!node.cut !== !!pair.cut) add('cut', node.cut ? from : to, node.cut ? said(node) : said(pair), node.cut ? said(pair) : said(node));
  }

  // Pushed to the very same side in both languages: one of them did not turn round. Things that stand in one row
  // turn round together, so a row is said once, at its outermost, and its first thing says which language is wrong:
  // a price at the end of a row is on the right because the row reads from the left.
  const sideOf = (node: TwinNode): 'left' | 'right' | null => {
    const pair = pairs.get(node.path);
    if (!pair || count(pair.whole, ARABIC) + count(pair.whole, LATIN) === 0) return null;
    return node.words && node.words === pair.words ? node.words : node.box && node.box === pair.box ? node.box : null;
  };
  const look = (node: TwinNode): void => {
    const still = node.kids.filter((kid) => sideOf(kid) !== null);
    const [head] = still;
    if (head) {
      const wrong = (sideOf(head) === 'left') === (first.dir === 'ltr') ? to : from;
      const whole = still.length > 1 ? node : head;
      const pair = pairs.get(whole.path) ?? head;
      add('not-mirrored', wrong, said(wrong === from ? whole : pair), said(wrong === from ? pair : whole));
    }
    for (const kid of node.kids) if (!still.includes(kid)) look(kid);
  };
  if (mirrored) look(first.body);
  return { differences: out, texts };
}
