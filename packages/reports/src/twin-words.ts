import type { Locale, Step, TestCase } from '@qa/core';
import { differencesIn, twinState, type Difference, type DifferenceKind, type NotCompared, type NoTwin, type TwinReport, type TwinState } from '@qa/twins';
import type { SavedTest } from '@qa/workspace';
import { fill, pick, trialReasonText, resultLabel, type Pair } from './words';

/** A twin run in plain words, for every place that shows one. */

const STATE: Record<TwinState, Pair> = {
  same: ['No difference seen', 'ما شفنا فرق'],
  differs: ['The languages differ', 'فيه فرق بين اللغتين'],
  part: ['No difference in the part we compared', 'ما فيه فرق في الجزء اللي قارنّاه'],
  none: ['Not compared', 'ما قارنّا'],
  old: ['The test has changed since', 'الاختبار تغيّر من بعدها'],
};
const LANGUAGE: Record<Locale, Pair> = { en: ['English', 'الإنجليزي'], ar: ['Arabic', 'العربي'] };
const KIND: Record<DifferenceKind, Pair> = {
  verdict: ['Another result', 'نتيجة ثانية'],
  missing: ['Missing', 'ناقص'],
  untranslated: ['Not translated', 'مو مترجم'],
  cut: ['Cut off', 'مقصوص'],
  direction: ['Page direction', 'اتجاه الصفحة'],
  'not-mirrored': ['Not mirrored', 'ما انعكس'],
};
const WHAT: Record<DifferenceKind, Pair> = {
  verdict: ['The same test passed in {other}. In {in} the result is: {result}. {reason}', 'نفس الاختبار نجح في {other}. وفي {in} النتيجة: {result}. {reason}'],
  missing: ['In {in} there is nothing in the place where {other} shows "{text}".', 'في {in} ما فيه شي في المكان اللي {other} يعرض فيه "{text}".'],
  untranslated: ['The {in} page shows "{text}".{pair}', 'صفحة {in} تعرض "{text}".{pair}'],
  cut: ['The words do not fit in {in}: "{text}".{pair}', 'الكلام ما يكفيه المكان في {in}: "{text}".{pair}'],
  direction: ['The {in} page is laid out in the same direction as the {other} one.', 'صفحة {in} مرتبة بنفس اتجاه صفحة {other}.'],
  'not-mirrored': ['In {in} this stays on the same side as in {other}: "{text}".', 'في {in} هذا باقي في نفس الجهة اللي في {other}: "{text}".'],
};
const NONE: Record<NoTwin, Pair> = {
  'no-steps': ['This test has no steps.', 'هذا الاختبار ما فيه خطوات.'],
  'not-passing': ['The ordinary run just before did not pass ({result}), so there was nothing to compare with.', 'التشغيل العادي قبلها ما نجح ({result})، فما كان فيه شي نقارن معه.'],
  'no-address': ['I do not know how this website opens in the other language. The address must say the language (like /en/ or ?lang=en), or the page must name its other language in its code (hreflang).', 'ما أعرف كيف ينفتح هذا الموقع باللغة الثانية. لازم العنوان يذكر اللغة (مثل /en/ أو ?lang=en)، أو الصفحة تذكر لغتها الثانية في كودها (hreflang).'],
  'same-language': ['The address for the other language showed the same language again.', 'عنوان اللغة الثانية عرض نفس اللغة مرة ثانية.'],
  held: ['A press that sends something was held back on this website, so the test did not go to its end.', 'ضغطة ترسل شي انوقفت في هذا الموقع، فالاختبار ما وصل لآخره.'],
};
const OPEN: Record<NotCompared, Pair> = {
  absence: ['checks that something is not there. Its words in the other language are not known.', 'يتحقق إن شي مو موجود. وكلماته باللغة الثانية مو معروفة.'],
  'value-words': ['checks a value written in words, not in numbers.', 'يتحقق من قيمة مكتوبة بالكلام، مو بالأرقام.'],
  'same-name': ['two things have the same name in the other language, so I stopped there.', 'فيه شيئين لهم نفس الاسم باللغة الثانية، فوقفت هنا.'],
  'never-reached': ['was not reached in the other language.', 'ما وصلنا لها باللغة الثانية.'],
};
const W = {
  looked: ['Compared: {screens} screens and {texts} texts, {from} beside {to}.', 'قارنّا: {screens} شاشة و{texts} نص، {from} جنب {to}.'],
  unsure: ['Seen once and not again, so not counted as a difference: {n}.', 'انشاف مرة وما تكرر، فما حسبناه فرق: {n}.'],
  more: ['{n} more differences were found and are not listed here.', 'وفيه {n} فرق زيادة ما انكتبت هنا.'],
  open: ['Not compared: {step}: {why}', 'ما انقارن: {step}: {why}'],
  pair: [' In the other language: "{other}".', ' وباللغة الثانية: "{other}".'],
  at: ['After: {step}', 'بعد: {step}'],
  start: ['When the page opened', 'أول ما انفتحت الصفحة'],
  brief: ['{label}: {n}', '{label}: {n}'],
} as const satisfies Record<string, Pair>;

export const twinLabel = (locale: Locale, state: TwinState): string => pick(STATE[state], locale);
export const differenceName = (locale: Locale, kind: DifferenceKind): string => pick(KIND[kind], locale);

export interface TwinLine {
  kind: DifferenceKind;
  in: Locale;
  name: string;
  what: string;
  where: string;
}
export interface TwinWords {
  state: TwinState;
  label: string;
  summary: string[];
  lines: TwinLine[];
  open: string[];
}

/** `say` words a step the way the place that shows it does; it must not print what is typed into a secret field. */
export function twinWords(locale: Locale, test: TestCase, report: TwinReport, say: (step: Step) => string): TwinWords {
  const state = twinState(report, test);
  const label = twinLabel(locale, state);
  if (state === 'old') return { state, label, summary: [], lines: [], open: [] };
  const w = (pair: Pair, params: Record<string, string | number> = {}): string => fill(pick(pair, locale), params);
  const language = (one: Locale): string => pick(LANGUAGE[one], locale);
  const sayAt = (id: string | undefined): string => { const step = test.steps.find((one) => one.id === id); return step ? say(step) : ''; };
  const summary: string[] = [];
  if (report.why) {
    summary.push(w(NONE[report.why], { result: report.first ? resultLabel(locale, report.first.result) : '' }));
    if (report.why === 'not-passing' && report.first && report.first.result !== 'failed') summary.push(trialReasonText(locale, report.first.reason));
  } else {
    summary.push(w(W.looked, { screens: report.screens, texts: report.texts, from: language(report.from), to: language(report.to) }));
    if (report.unsure > 0) summary.push(w(W.unsure, { n: report.unsure }));
    if (report.more) summary.push(w(W.more, { n: report.more }));
  }
  const line = (one: Difference): TwinLine => ({
    kind: one.kind,
    in: one.in,
    name: `${differenceName(locale, one.kind)}${locale === 'ar' ? '\u060C' : ','} ${language(one.in)}`,
    what: w(WHAT[one.kind], {
      in: language(one.in), other: language(one.in === 'ar' ? 'en' : 'ar'), text: one.text, pair: one.other ? w(W.pair, { other: one.other }) : '',
      result: one.kind === 'verdict' && report.twin ? resultLabel(locale, report.twin.result) : '', reason: one.kind === 'verdict' && report.twin ? trialReasonText(locale, report.twin.reason) : '',
    }).trim(),
    where: one.stepId ? w(W.at, { step: sayAt(one.stepId) }) : w(W.start),
  });
  return { state, label, summary, lines: report.differences.map(line), open: report.open.map((one) => w(W.open, { step: sayAt(one.stepId), why: pick(OPEN[one.why], locale) })) };
}

/** The kept report of a test, when it still speaks for its steps. */
export const twinsOf = (saved: SavedTest): TwinReport | null => (saved.twins && twinState(saved.twins, saved.test) !== 'old' ? saved.twins : null);

/** For a table cell and the report in short. */
export function twinBrief(locale: Locale, saved: SavedTest): string[] {
  const report = twinsOf(saved);
  if (!report) return [];
  const words = twinWords(locale, saved.test, report, () => '');
  if (report.why) return [words.label, ...words.summary.slice(0, 1)];
  return [differencesIn(report) > 0 ? fill(pick(W.brief, locale), { label: words.label, n: differencesIn(report) }) : words.label, ...words.lines.map((one) => `${one.name}: ${one.what}`)];
}

/** The report as lines of text, for the command line and MCP. */
export function twinLines(locale: Locale, test: TestCase, report: TwinReport, say: (step: Step) => string): string[] {
  const words = twinWords(locale, test, report, say);
  return [words.label, ...words.summary.map((line) => `  ${line}`), ...words.lines.flatMap((one) => [`  - ${one.name}: ${one.what}`, `    ${one.where}`]), ...words.open.map((line) => `  ${line}`)];
}
