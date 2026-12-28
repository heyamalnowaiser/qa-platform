import type { Locale, Step, TestCase } from '@qa/core';
import { FAILURES, failureState, wordFor, type FailureKind, type FailureOutcome, type FailureReport, type FailureResult, type FailureState, type FailureWhy, type NotBegun } from '@qa/failures';
import type { SavedTest } from '@qa/workspace';
import { fill, noteText, pick, trialReasonText, resultLabel, type Pair } from './words';

/**
 * What the failure simulation found, in plain words: the same sentences on the page, in the report, in the
 * files, in the command line and over MCP. They say what was made to go wrong and what the app then showed.
 */

const NAME: Record<FailureKind, Pair> = {
  slow: ['Slow network', 'نت بطيء'],
  offline: ['Offline', 'بدون نت'],
  session: ['Session expired', 'انتهت الجلسة'],
  api: ['Server error', 'خطأ من السيرفر'],
  double: ['Double click', 'ضغطة مزدوجة'],
};
const DID: Record<FailureKind, Pair> = {
  slow: ['The answer to this press was held up for four seconds: {step}', 'أخّرت جواب هذي الضغطة أربع ثواني: {step}'],
  offline: ['The connection was cut just before: {step}', 'قطعت الاتصال قبل: {step}'],
  session: ['The sign-in was made invalid just before: {step}', 'أنهيت تسجيل الدخول قبل: {step}'],
  api: ['The server answered this press with an error: {step}', 'خليت السيرفر يرد على هذي الضغطة بخطأ: {step}'],
  double: ['Pressed twice quickly: {step}', 'ضغطت مرتين بسرعة: {step}'],
};
const STATE: Record<FailureState, Pair> = {
  well: ['Handled well', 'تعامل معه زين'],
  bad: ['Handled badly', 'تعامل معه غلط'],
  undecided: ['Could not decide', 'ما قدرت أحكم'],
  'not-tried': ['Not tried', 'ما انجرّب'],
  old: ['Out of date', 'قديم'],
};
const WHY: Record<FailureWhy, Pair> = {
  'said-so': ['The app said that it did not work, and lost nothing that was typed.', 'التطبيق قال إنها ما ضبطت، وما ضاع شي من المكتوب.'],
  'asks-sign-in': ['The app asked to sign in again.', 'التطبيق طلب تسجيل الدخول من جديد.'],
  waited: ['The app showed that it was still working, sent nothing twice, and the rest of the test passed.', 'التطبيق بيّن إنه للحين يشتغل، وما أرسل شي مرتين، وباقي الاختبار نجح.'],
  once: ['Nothing was sent twice, and the test passed.', 'ما انرسل شي مرتين، والاختبار نجح.'],
  'said-done': ['The app showed what it shows when all went well, but the server had refused. Seen twice.', 'التطبيق عرض نفس اللي يعرضه إذا مشى كل شي تمام، والسيرفر كان رافض. انشافت مرتين.'],
  endless: ['The app was still showing that it is working when the wait was over. Seen twice.', 'خلص وقت الانتظار والتطبيق للحين يقول إنه يشتغل. انشافت مرتين.'],
  'nothing-said': ['It did not work, and the app said nothing. Seen twice.', 'ما ضبطت، والتطبيق ما قال شي. انشافت مرتين.'],
  'typed-lost': ['What was typed is gone: {lost}. Seen twice.', 'اللي انكتب ضاع: {lost}. انشافت مرتين.'],
  'sent-twice': ['The same thing was sent to the server more than once. Seen twice.', 'نفس الشي انرسل للسيرفر أكثر من مرة. انشافت مرتين.'],
  'no-sign': ['Nothing on the page showed that it was still working. Seen twice.', 'ما فيه شي في الصفحة بيّن إنه للحين يشتغل. انشافت مرتين.'],
  broke: ['After that a check of the test failed, twice.', 'بعدها فشل تحقق من الاختبار، مرتين.'],
  'other-words': ['The app said something new, but not in words I know as "it did not work". Please look.', 'التطبيق قال شي جديد، بس مو بكلام أعرف إنه يعني "ما ضبطت". شوفيها بنفسك.'],
  'as-usual': ['The app looked as it does when all is well. It may keep the work and send it later, or show what it already had.', 'التطبيق طلع مثل ما يطلع إذا كل شي تمام. يمكن يحفظ الشغل ويرسله بعدين، أو يعرض اللي عنده من قبل.'],
  'quiet-press': ['This press changes nothing you can see even when all is well.', 'هذي الضغطة ما تغيّر شي ظاهر حتى لو كل شي تمام.'],
  'only-off': ['The only sign of waiting was a button or field that was switched off.', 'علامة الانتظار الوحيدة كانت زر أو خانة توقفت.'],
  unclear: ['No clear answer, or two tries that disagree.', 'ما فيه جواب واضح، أو محاولتين مختلفتين.'],
  'same-slowly': ['Pressing twice slowly ends the same way, so only a person knows what is meant.', 'حتى لو ضغطتي مرتين على مهل يطلع نفس الشي، فالإنسان بس يعرف وش المقصود.'],
  held: ['It needs something that sends or changes data, and on a real site that is never done here.', 'يحتاج شي يرسل أو يغيّر بيانات، وهذا ما ينعمل هنا أبداً على موقع حقيقي.'],
  stopped: ['The test could not go on to this press.', 'الاختبار ما قدر يوصل لهذي الضغطة.'],
  'no-press': ['The test presses nothing before its last check.', 'الاختبار ما يضغط شي قبل آخر تحقق.'],
  'no-request': ['No press in this test asks the server for anything, so there was nothing to break.', 'ما فيه ضغطة في هذا الاختبار تطلب شي من السيرفر، فما كان فيه شي ينكسر.'],
  'page-load': ['The press opens a whole new page. When that fails, the browser shows a page of its own, not the app\'s.', 'الضغطة تفتح صفحة كاملة جديدة. إذا فشلت، المتصفح يعرض صفحته هو، مو صفحة التطبيق.'],
  'not-signed-in': ['Nobody is signed in when the test does its presses.', 'ما فيه أحد مسجل دخول وقت ضغطات الاختبار.'],
  'not-met': ['The failure was made, but no request met it.', 'سويت العطل، بس ما مر عليه أي طلب.'],
  'not-done': ['Two quick presses did not really happen.', 'الضغطتين السريعتين ما صارت فعلاً.'],
};
const NOT_BEGUN: Record<NotBegun, Pair> = {
  'no-checks': ['This test has no check, so nothing would show whether it went well.', 'هذا الاختبار ما فيه تحقق، فما في شي يبيّن هل مشت صح.'],
  'not-passing': ['The ordinary run just before did not pass ({result}), so I did not go on: a test that does not pass by itself says nothing about a failure.', 'التشغيل العادي قبلها ما نجح ({result})، فما كملت: الاختبار اللي ما ينجح لحاله ما يقول شي عن الأعطال.'],
};
const W = {
  counts: ['Handled well: {well}. Handled badly: {bad}. Could not decide: {open}. Not tried: {not}.', 'تعامل زين: {well}. تعامل غلط: {bad}. ما قدرت أحكم: {open}. ما انجرّب: {not}.'],
  left: ['{n} more presses in this test were not tried.', 'باقي {n} ضغطات في الاختبار ما انجربت.'],
  said: ['The page said: {text}', 'الصفحة قالت: {text}'],
  screen: ['On the screen: "{text}"', 'على الشاشة: "{text}"'],
  after: ['What was seen: {note}', 'اللي انشاف: {note}'],
} as const satisfies Record<string, Pair>;

export const failureName = (locale: Locale, kind: FailureKind): string => pick(NAME[kind], locale);
export const failureLabel = (locale: Locale, state: FailureState): string => pick(STATE[state], locale);

export interface FailureLine {
  kind: FailureKind;
  outcome: FailureOutcome;
  name: string;
  /** What was made to go wrong, and where. Empty when it was not tried. */
  did: string;
  why: string;
  evidence: string[];
}
export interface FailureWords {
  state: FailureState;
  label: string;
  summary: string[];
  lines: FailureLine[];
}

/** `say` words a step the way the place that shows it does; it must not print what is typed into a secret field. */
export function failureWords(locale: Locale, test: TestCase, report: FailureReport, say: (step: Step) => string): FailureWords {
  const state = failureState(report, test);
  const label = failureLabel(locale, state);
  if (state === 'old') return { state, label, summary: [], lines: [] };
  const w = (pair: Pair, params: Record<string, string | number> = {}): string => fill(pick(pair, locale), params);
  const comma = locale === 'ar' ? '، ' : ', ';
  const quoted = (texts: readonly string[]): string => texts.map((text) => `"${text}"`).join(comma);
  const count = (outcome: FailureOutcome): number => report.results.filter((one) => one.outcome === outcome).length;
  const summary: string[] = [];
  if (report.why) {
    summary.push(w(NOT_BEGUN[report.why], { result: report.first ? resultLabel(locale, report.first.result) : '' }));
    if (report.first && report.first.result !== 'failed') summary.push(trialReasonText(locale, report.first.reason));
  } else summary.push(w(W.counts, { well: count('well'), bad: count('bad'), open: count('undecided'), not: count('not-tried') }));
  if (report.left > 0) summary.push(w(W.left, { n: report.left }));
  const line = (one: FailureResult): FailureLine => {
    const step = test.steps.find((each) => each.id === one.stepId);
    const seen = one.outcome === 'bad' || one.outcome === 'undecided';
    return {
      kind: one.kind,
      outcome: one.outcome,
      name: failureName(locale, one.kind),
      did: step ? w(DID[one.kind], { step: say(step) }) : '',
      why: w(WHY[one.why], { lost: quoted(one.lost ?? []) }),
      evidence: [...(one.said.length > 0 && one.outcome !== 'not-tried' ? [w(W.said, { text: quoted(one.said) })] : []), ...(one.after ? [w(W.after, { note: noteText(locale, one.after.note) })] : []), ...(seen && one.screen ? [w(W.screen, { text: one.screen })] : [])],
    };
  };
  return { state, label, summary, lines: report.results.map(line) };
}

/** The kept report of a test, when it still speaks for its steps. */
export const failuresOf = (saved: SavedTest): FailureReport | null => (saved.failures && failureState(saved.failures, saved.test) !== 'old' ? saved.failures : null);

/** One word for each failure: for a table cell and the report in short. "Not tried" is in it. */
export function failureBrief(locale: Locale, saved: SavedTest): string[] {
  const report = failuresOf(saved);
  if (!report) return [];
  if (report.why) return failureWords(locale, saved.test, report, () => '').summary.slice(0, 1);
  return FAILURES.map((kind) => `${failureName(locale, kind)}: ${failureLabel(locale, wordFor(report.results.filter((one) => one.kind === kind)))}`);
}

/** The report as lines of text, for the command line and MCP. */
export function failureLines(locale: Locale, test: TestCase, report: FailureReport, say: (step: Step) => string): string[] {
  const words = failureWords(locale, test, report, say);
  return [
    words.label,
    ...words.summary.map((line) => `  ${line}`),
    ...words.lines.flatMap((one) => [`  - ${one.name}: ${failureLabel(locale, one.outcome)}`, ...(one.did ? [`    ${one.did}`] : []), `    ${one.why}`, ...one.evidence.map((line) => `    ${line}`)]),
  ];
}
