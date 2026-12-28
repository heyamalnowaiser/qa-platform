import type { Locale } from '@qa/core';

const QUOTED = /"[^"\n]*"|\u201C[^\u201D\n]*\u201D|\u00AB[^\u00BB\n]*\u00BB|\u201E[^\u201C\n]*\u201C/g;
const LETTER = /[\u0600-\u06FF]|[A-Za-z]/;

/**
 * The language a sentence is written in: the one it starts in. A long address or an English name inside an
 * Arabic sentence does not make it an English one, and what stands in quotes belongs to the app, not to the
 * sentence. An Arabic sentence may also begin with an English word ("Login وتأكد إن المجموع 105"): then most of
 * its words decide. With no letter to go by it is the language of the interface.
 */
export function sentenceLocale(text: string, otherwise: Locale): Locale {
  const own = text.replace(QUOTED, ' ');
  const said = LETTER.test(own) ? own : text;
  const letter = LETTER.exec(said)?.[0];
  if (letter === undefined) return otherwise;
  if (!/[A-Za-z]/.test(letter)) return 'ar';
  const count = (word: RegExp): number => said.match(word)?.length ?? 0;
  return count(/[\u0600-\u06FF]+/g) > count(/[A-Za-z]+/g) ? 'ar' : 'en';
}
