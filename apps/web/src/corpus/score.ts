import type { Locale } from '@qa/core';
import { lexiconFromMap, signature, understand } from '@qa/language';
import { profileById, shippedMap } from '../profiles';
import type { DevSentence } from './dev-sentences';

export interface SentenceOutcome {
  locale: Locale;
  text: string;
  expected: string;
  got: string;
  pass: boolean;
  /**
   * "asked": the engine asked a question where steps were expected (safe, but annoying).
   * "misread": the engine produced different steps than expected (the dangerous kind).
   */
  failure?: 'asked' | 'misread';
}

export interface LanguageScore {
  total: number;
  passed: number;
  asked: number;
  misread: number;
  rate: number;
}

export function scoreSentences(sentences: readonly DevSentence[], appId: string): SentenceOutcome[] {
  const profile = profileById(appId);
  return sentences.map((sentence) => {
    const map = shippedMap(appId, sentence.locale);
    const context = map ? { profile, lexicon: lexiconFromMap(map), locale: sentence.locale } : { profile, locale: sentence.locale };
    const got = signature(understand(sentence.text, context));
    const outcome: SentenceOutcome = { locale: sentence.locale, text: sentence.text, expected: sentence.expected, got, pass: got === sentence.expected };
    if (!outcome.pass) outcome.failure = got.includes('ask:') && !sentence.expected.includes('ask:') ? 'asked' : 'misread';
    return outcome;
  });
}

export function summarise(outcomes: readonly SentenceOutcome[], locale: Locale): LanguageScore {
  const mine = outcomes.filter((o) => o.locale === locale);
  const passed = mine.filter((o) => o.pass).length;
  return {
    total: mine.length,
    passed,
    asked: mine.filter((o) => o.failure === 'asked').length,
    misread: mine.filter((o) => o.failure === 'misread').length,
    rate: mine.length === 0 ? 0 : Math.round((passed / mine.length) * 1000) / 10,
  };
}
