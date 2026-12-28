import { hideSecrets, type AppProfile } from '@qa/core';
import { normalize, tokenize, understand, type DraftStep, type UnderstandContext } from '@qa/language';
import { SITUATION_MAX, type Condition, type Unread } from './model';

/** From words to something that can be looked for. The same rules read a test; nothing is guessed. */
export type Read = { condition: Condition } | { why: Unread };

const isCheck = (step: DraftStep): boolean => step.kind === 'expectVisible' || step.kind === 'expectHidden' || step.kind === 'expectValue';

export function pageCondition(profile: AppProfile, pageId: string, name: string): Condition | null {
  const page = profile.pages.find((one) => one.id === pageId);
  if (!page) return null;
  const [before = '', hash] = page.route.split('#');
  return { kind: 'page', name, path: `${profile.basePath}${before.split('?')[0] ?? ''}`, ...(hash === undefined ? {} : { hash: hash.split('?')[0] ?? '' }) };
}

const AROUND: Record<'en' | 'ar', RegExp[]> = {
  en: [/^(?:the user |someone |we |i )?(?:must |should )?(?:reach(?:es|ed)?|gets? to|open(?:s|ed)?|visits?|sees?|is on|are on|on) /, /^the /, / (?:is |was )?(?:open|opened|shown|visible|reached|visited)$/, / (?:page|screen)$/],
  ar: [/^(?:نوصل|يوصل|توصل|اوصل|وصلنا|نفتح|افتح|يفتح|تفتح|فتح|زياره|نزور) (?:الي |ل)?/, / (?:مفتوحه|ظاهره|تفتح|تظهر)$/, /^(?:صفحه|شاشه) /],
};

/** "The cart page", "we reach the cart page", "صفحة السلة": nothing but a page of the app, by one of its known names. */
function pageNamed(words: string, context: UnderstandContext): Condition | null {
  if (/["\u201C\u201D\u00AB\u00BB]/.test(words)) return null;
  const locale = context.locale === 'ar' ? 'ar' : 'en';
  let rest = normalize(words).replace(/[.!\u060C]+$/, '');
  const said = locale === 'ar' ? /(?:^|\s)(?:صفحه|شاشه)\s/.test(rest) : /\s(?:page|screen)(?:\s|$)/.test(rest);
  if (!said) return null;
  for (const part of AROUND[locale]) rest = rest.replace(part, '').trim();
  const page = context.profile.pages.find((one) => one.names[locale].some((name) => normalize(name) === rest));
  return page ? pageCondition(context.profile, page.id, words) : null;
}

/**
 * A name nobody quoted and exploring never saw is a guess. Looking for it would end in "never reached",
 * which would sound like a finding about the tests, so it is "not understood" instead.
 */
function stands(name: string, words: string, seen: readonly string[]): boolean {
  const quoted = tokenize(words).some((token) => token.quote && normalize(token.raw) === normalize(name));
  return quoted || seen.some((one) => normalize(one) === normalize(name));
}

const losesNumber = (words: string, name: string): boolean => /\d/.test(normalize(words).replace(normalize(name), ''));

function readOnce(words: string, context: UnderstandContext): Read | null {
  const u = understand(words, context);
  if (u.kind !== 'test' || u.parts.length === 0) return null;
  if (u.parts.some((part) => part.status === 'question')) return null;
  if (u.parts.some((part) => part.status === 'ok' && part.observe)) return { why: 'judgement' };
  // Steps put in front only to bring a test to the right page are not part of the situation.
  const steps = u.parts.flatMap((part) => (part.status === 'ok' ? part.steps.slice(part.reachSteps ?? 0) : []));
  if (steps.some((step) => step.kind === 'click' || step.kind === 'fill')) return u.needsConfirm ? null : { why: 'action' };
  // A text that is only close to the words is a guess: a test asks for a yes first, and here nobody is asked.
  if (u.needsConfirm) return null;
  const checks = steps.filter(isCheck);
  if (checks.length > 1) return { why: 'several' };
  const [check] = checks;
  if (check?.kind === 'expectHidden') return { why: 'absence' };
  if (check?.kind === 'expectVisible' && stands(check.text, words, [...(context.lexicon?.texts ?? []), ...(context.lexicon?.buttons ?? [])])) {
    // "Total" is 150: a number that would be lost makes this something else than a look for the name alone.
    return losesNumber(words, check.text) ? null : { condition: { kind: 'text', text: check.text } };
  }
  if (check?.kind === 'expectValue' && stands(check.label, words, context.lexicon?.valueLabels ?? [])) return { condition: { kind: 'value', label: check.label, expected: check.expected } };
  return null;
}

/** `hidden`: values that may not be written down, such as passwords the saved tests type. */
export function readSituation(text: string, context: UnderstandContext, hidden: readonly string[] = []): Read {
  const words = text.replace(/\s+/g, ' ').trim();
  if (words === '' || words.length > SITUATION_MAX) return { why: 'not-understood' };
  if (hideSecrets(words, hidden) !== words) return { why: 'secret' };
  const page = pageNamed(words, context);
  if (page) return { condition: page };
  const first = readOnce(words, context);
  if (first) return first;
  // "The total is 150" may have no verb of a test in front. Put one there and read once more.
  const again = (said: string): Read | null => readOnce(context.locale === 'ar' ? `تحقق أن ${said}` : `Check that ${said}`, context);
  return again(words) ?? again(words.replace(/["\u201C\u201D\u00AB\u00BB]/g, '')) ?? { why: 'not-understood' };
}
