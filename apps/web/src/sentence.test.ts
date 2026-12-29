import { describe, expect, it } from 'vitest';
import { sentenceLocale } from './sentence';

describe('the language a sentence is written in', () => {
  it.each([
    ['سجل دخول وتأكد أن "أهلاً" ظاهر', 'en', 'ar'],
    ['Log in and check "Welcome"', 'ar', 'en'],
    // What the app is asked to show or type says nothing about the sentence around it.
    ['Check that "أهلاً بك، ديمو" is visible', 'en', 'en'],
    ['تأكد أن "Welcome, Demo" ظاهر', 'en', 'ar'],
    ['اكتب demo@shop.test في Email address', 'ar', 'ar'],
    ['Type سلام in the search box', 'ar', 'en'],
    ['Login وتأكد إن المجموع 105 ريال', 'ar', 'ar'],
    ['Login وتأكد إن المجموع 105 ريال', 'en', 'ar'],
    // Nothing but a quoted text, and nothing at all to go by.
    ['"السلة"', 'en', 'ar'],
    ['105', 'ar', 'ar'],
    ['105', 'en', 'en'],
  ] as const)('%s', (text, interfaceIn, is) => expect(sentenceLocale(text, interfaceIn)).toBe(is));
});
