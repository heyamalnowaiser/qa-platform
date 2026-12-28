import type { Locale } from '@qa/core';

const QUOTED = /"[^"\n]*"|\u201C[^\u201D\n]*\u201D|\u00AB[^\u00BB\n]*\u00BB|\u201E[^\u201C\n]*\u201C/g;
const LETTER = /[\u0600-\u06FF]|[A-Za-z]/;

/**
 * The language a sentence is written in: the one it starts in. A long address or an English name inside an
 * Arabic sentence does not make it an English one, and what stands in quotes belongs to the app, not to the
 * sentence. With no letter to go by it is the language of the interface.
 */
export function sentenceLocale(text: string, otherwise: Locale): Locale {
  const letter = LETTER.exec(text.replace(QUOTED, ' '))?.[0] ?? LETTER.exec(text)?.[0];
  return letter === undefined ? otherwise : /[A-Za-z]/.test(letter) ? 'en' : 'ar';
}
