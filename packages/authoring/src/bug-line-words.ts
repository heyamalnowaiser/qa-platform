import type { Locale } from '@qa/core';
import type { LineAsk, LineRole, ReportLine } from './from-bug';
import { questionText } from './questions';

/** How the reading of a bug report is told, as [English, Arabic]: the same on the page, in a terminal and over MCP. */
type Pair = readonly [string, string];
const ROLE: Record<LineRole, Pair> = {
  step: ['A step', 'خطوة'],
  before: ['Has to be true first', 'لازم يكون قبل البدء'],
  expected: ['What should happen', 'وش المفروض يصير'],
  actual: ['What happened (the bug)', 'وش صار (المشكلة)'],
  title: ['The title', 'العنوان'],
  info: ['About the report', 'عن البلاغ نفسه'],
};
const ASK: Record<Exclude<LineAsk, 'words'>, Pair> = {
  confirm: ['I matched this by a close guess, or put a missing step in front. Is this right?', 'هذي طابقتها بتخمين قريب، أو حطيت قبلها خطوة ناقصة. صح كذا؟'],
  'which-result': ['This line states a result. Is it what should happen, or is it the bug?', 'هذا السطر يذكر نتيجة. هي اللي المفروض تصير، أو هي المشكلة؟'],
  vague: ['I cannot check this as it is written. Which exact text or value should be on the screen?', 'ما أقدر أتحقق من هذا مثل ما هو مكتوب. أي نص أو قيمة بالضبط المفروض تظهر على الشاشة؟'],
  'same-as-actual': ['This is the same text the report calls the bug. What should appear instead?', 'هذا نفس النص اللي يقول البلاغ إنه المشكلة. وش المفروض يظهر بداله؟'],
  'has-action': ['This mixes a result with something to do that no step does. Write only the result here.', 'هنا نتيجة ومعها شيء ينعمل وما هو في الخطوات. اكتبي النتيجة لحالها.'],
  hidden: ['A hidden value stands in this line, so I cannot check for it. Write what else should appear.', 'فيه قيمة مخفية في هذا السطر، فما أقدر أتحقق منها. اكتبي شيء ثاني المفروض يظهر.'],
};
const NOTED: Record<'repeats' | 'looks' | 'dropped' | 'actual' | 'title' | 'info' | 'left-out', Pair> = {
  repeats: ['The line before already does this.', 'السطر اللي قبله يسوي هذا.'],
  looks: ['It only says to look. Nothing to do or to check.', 'يقول شوفي بس. ما فيه شيء ينعمل أو ينتحقق منه.'],
  dropped: ['The result in it is the bug, so it is not checked.', 'النتيجة اللي فيه هي المشكلة، فما أتحقق منها.'],
  actual: ['Kept apart: the test never checks for this.', 'مفصول: الاختبار ما يتحقق من هذا أبداً.'],
  title: ['Used as the name of the test.', 'اسم الاختبار.'],
  info: ['Not something to do or to check.', 'مو شيء ينعمل أو ينتحقق منه.'],
  'left-out': ['You left this out.', 'أنتِ تركتيه.'],
};
const pick = (pair: Pair, locale: Locale): string => pair[locale === 'ar' ? 1 : 0];

export const roleLabel = (locale: Locale, role: LineRole): string => pick(ROLE[role], locale);

/** What is asked about a line. */
export function askText(locale: Locale, line: ReportLine): string {
  if (line.ask !== 'words') return pick(ASK[line.ask ?? 'vague'], locale);
  // A question about nothing in particular helps nobody: then the whole line was not understood.
  return line.question?.term.trim() ? questionText(locale, line.question.code, line.question.term, line.question.detail) : questionText(locale, 'no-action', line.said);
}

/** Why a line that is not a step is not one. Null when there is nothing to add. */
export function noteOfLine(locale: Locale, line: ReportLine): string | null {
  if (line.state === 'left-out') return pick(NOTED['left-out'], locale);
  if (line.repeats) return pick(NOTED.repeats, locale);
  if (line.looks) return pick(NOTED.looks, locale);
  if (line.dropped) return pick(NOTED.dropped, locale);
  if (line.state === 'noted' && (line.role === 'actual' || line.role === 'title' || line.role === 'info')) return pick(NOTED[line.role], locale);
  return null;
}

export const missingText = (locale: Locale, what: 'steps' | 'expected'): string =>
  pick(what === 'steps' ? ['No step was found. Mark at least one line as a step.', 'ما لقيت ولا خطوة. حددي سطر واحد على الأقل كخطوة.'] : ['The report does not say what should happen, and I do not make it up. Write it:', 'البلاغ ما يقول وش المفروض يصير، وأنا ما أخترع. اكتبيه:'], locale);
