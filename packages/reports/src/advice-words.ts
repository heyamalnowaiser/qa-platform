import { FRESH_DAYS, type Answer, type EvidenceRef, type Reason, type ReasonCode, type ReleaseAdvice, type Weight } from '@qa/advisor';
import type { Locale } from '@qa/core';
import type { Workspace } from '@qa/workspace';
import { issueTitle, stamp } from './tables';
import { fill, pick, type Pair } from './words';

/** The release advice in plain words: the same sentences on Home, in the report, in the files, in the command line and over MCP. */

const ANSWER: Record<Answer, Pair> = {
  go: ['Go', 'انطلقي'],
  'no-go': ['No-go', 'لا تنطلقين'],
  'needs-review': ['Needs review', 'يحتاج مراجعة'],
};
const MEANS: Record<Answer, Pair> = {
  go: ['Everything saved passed lately on this version, and nothing speaks against it. That covers only what the saved tests check.', 'كل المحفوظ نجح قريب على هذا الإصدار، وما فيه شي ضده. وهذا يغطي بس اللي تتحقق منه الاختبارات المحفوظة.'],
  'no-go': ['The saved work shows something that should stop a release.', 'الشغل المحفوظ فيه شي المفروض يوقف الإطلاق.'],
  'needs-review': ['There is not enough to say go. A person has to look at the points marked below first.', 'اللي موجود ما يكفي عشان أقول انطلقي. لازم شخص يشوف النقاط المعلّمة تحت أول.'],
};
const WEIGHT: Record<Weight, Pair> = { 'no-go': ['stops a release', 'يوقف الإطلاق'], review: ['a person has to look', 'لازم شخص يشوف'], note: ['good to know', 'للعلم'] };
const REASON: Record<ReasonCode, Pair> = {
  'nothing-saved': ['Nothing is saved for this app, so nothing was tested.', 'ما فيه شي محفوظ لهذا التطبيق، يعني ما انختبر شي.'],
  'only-by-hand': ['No automated test is saved. A person\'s word alone is not enough for a go.', 'ما فيه اختبار آلي محفوظ. كلام الشخص لحاله ما يكفي عشان أقول انطلقي.'],
  'never-run': ['Saved tests that never ran: {n}', 'اختبارات محفوظة ما اشتغلت أبداً: {n}'],
  'first-manual': ['Ideas to test by hand that nobody has written as a case yet: {n}', 'أفكار للاختبار اليدوي ما انكتبت كحالة للحين: {n}'],
  'case-open': ['Manual cases not done, not finished, or rewritten since: {n}', 'حالات يدوية ما انعملت أو ما اكتملت أو تعدّلت بعدها: {n}'],
  'requirement-bare': ['Requirements that no test or case covers: {n}', 'متطلبات ما يغطيها أي اختبار أو حالة: {n}'],
  'situation-never': ['Situations the tests must reach and never did: {n}', 'حالات لازم توصل لها الاختبارات وما وصلت: {n}'],
  'situation-open': ['Situations that no run has looked for yet, or that cannot be checked: {n}', 'حالات ما دوّر عليها أي تشغيل للحين، أو ما تنفحص: {n}'],
  'version-unknown': ['Which version was tested is not known. The platform cannot see it, and nobody has written it down.', 'ما نعرف أي إصدار انختبر. المنصة ما تقدر تشوفه، وما أحد كتبه.'],
  'other-version': ['Results from before the version "{version}" was named: {n}', 'نتائج من قبل ما ينكتب الإصدار "{version}": {n}'],
  'too-old': ['Results older than {days} days: {n}', 'نتائج أقدم من {days} أيام: {n}'],
  'steps-changed': ['Tests whose steps changed after their last run: {n}', 'اختبارات تغيّرت خطواتها بعد آخر تشغيل: {n}'],
  'no-page-checks': ['No page was checked for layout, accessibility, links or speed.', 'ما انفحصت أي صفحة من ناحية الشكل أو سهولة الوصول أو الروابط أو السرعة.'],
  'no-failures': ['Tests never tried with a bad network, a server error or an expired session: {n}', 'اختبارات ما انجربت مع نت سيئ أو خطأ سيرفر أو جلسة منتهية: {n}'],
  phones: ['Phone apps are not part of this advice.', 'تطبيقات الجوال مو داخلة في هذي النصيحة.'],
  'test-failed': ['Saved tests that failed in their last run: {n}', 'اختبارات محفوظة فشلت في آخر تشغيل: {n}'],
  'issue-open': ['Open issues of high severity, or not rated by anybody: {n}', 'مشاكل مفتوحة خطورتها عالية أو ما أحد حدد خطورتها: {n}'],
  'issue-minor': ['Open issues of medium or low severity: {n}', 'مشاكل مفتوحة خطورتها متوسطة أو منخفضة: {n}'],
  'case-bad': ['Manual cases that a person marked as failed or blocked: {n}', 'حالات يدوية حكم عليها شخص بأنها فاشلة أو متعطلة: {n}'],
  'no-verdict': ['Tests whose last run gave no verdict (inconclusive or blocked): {n}', 'اختبارات آخر تشغيل لها ما أعطى حكم (غير محسوم أو متعطل): {n}'],
  'bug-not-reproduced': ['Bug reports whose test never showed the bug: {n}', 'بلاغات أخطاء ما قدر اختبارها يظهر الخطأ: {n}'],
  'page-check-failed': ['Page checks that failed: {n}', 'فحوص صفحات فشلت: {n}'],
  'page-check-open': ['Page checks without a verdict: {n}', 'فحوص صفحات بدون حكم: {n}'],
  'repair-waiting': ['Proposed repairs that nobody accepted or rejected: {n}', 'إصلاحات مقترحة ما أحد قبلها ولا رفضها: {n}'],
  'repair-not-reviewed': ['Repairs in use that nobody marked as right or wrong: {n}', 'إصلاحات مستخدمة ما أحد حدد هي صح أو غلط: {n}'],
  'repair-wrong': ['Repairs in use that a person called wrong: {n}', 'إصلاحات مستخدمة قال شخص إنها غلط: {n}'],
  'failure-bad': ['Tests where the app handled a failure badly: {n}', 'اختبارات تعامل فيها التطبيق غلط مع عطل: {n}'],
  'twin-differs': ['Tests that show a difference between Arabic and English: {n}', 'اختبارات طلع فيها فرق بين العربي والإنجليزي: {n}'],
  'persona-bug': ['Tests that broke for another kind of user: {n}', 'اختبارات خربت مع نوع ثاني من المستخدمين: {n}'],
  'got-weaker': ['Tests that got weaker, and nobody accepted it: {n}', 'اختبارات ضعفت وما أحد قبل هذا: {n}'],
  'weak-test': ['Tests that passed although the app was broken on purpose: {n}', 'اختبارات نجحت مع إن التطبيق كان مكسور عمداً: {n}'],
};
const W = {
  title: ['Can we release?', 'نقدر نطلق؟'],
  untested: ['Not tested', 'اللي ما انختبر'],
  found: ['What speaks against it', 'اللي ضد الإطلاق'],
  nothingFound: ['Nothing was found in the saved work.', 'ما لقيت شي في الشغل المحفوظ.'],
  passed: ['What speaks for it: {n} test(s) that passed on this version, no older than {days} days, with the steps they have now', 'اللي مع الإطلاق: {n} اختبار نجح على هذا الإصدار، ومو أقدم من {days} أيام، وبنفس خطواته الحالية'],
  counts: ['Counts for it', 'محسوب مع الإطلاق'],
  oldest: ['The oldest result that counts is from {at}.', 'أقدم نتيجة محسوبة من {at}.'],
  version: ['Version, as a person wrote it: {name}, since {at}. The platform did not check it.', 'الإصدار، مثل ما كتبه شخص: {name}، من {at}. المنصة ما تأكدت منه.'],
  noVersion: ['Version: not known.', 'الإصدار: مو معروف.'],
  decides: ['This is advice from the saved work only. The person decides.', 'هذي نصيحة من الشغل المحفوظ بس. القرار للشخص.'],
  more: ['and {n} more', 'و{n} غيرها'],
} as const satisfies Record<string, Pair>;

export const adviceSay = (locale: Locale, key: keyof typeof W, params: Record<string, string | number> = {}): string => fill(pick(W[key], locale), params);
export const answerLabel = (locale: Locale, answer: Answer): string => pick(ANSWER[answer], locale);
export const answerMeans = (locale: Locale, answer: Answer): string => pick(MEANS[answer], locale);
export const weightLabel = (locale: Locale, weight: Weight): string => pick(WEIGHT[weight], locale);
export const adviceReason = (locale: Locale, reason: Reason, advice: ReleaseAdvice): string => fill(pick(REASON[reason.code], locale), { n: reason.evidence.length, days: FRESH_DAYS, version: advice.version?.name ?? '' });
export const versionLine = (locale: Locale, advice: ReleaseAdvice): string => (advice.version ? adviceSay(locale, 'version', { name: advice.version.name, at: stamp(advice.version.at) }) : adviceSay(locale, 'noVersion'));

/** What a piece of evidence is called. An issue is worded in the reader's language, so its title is made here. */
export function evidenceTitle(locale: Locale, ws: Workspace, ref: EvidenceRef): string {
  const issue = ref.kind === 'issue' ? ws.issues.find((one) => one.id === ref.id) : undefined;
  return issue ? issueTitle(locale, issue) : ref.title;
}

/** Evidence of one reason that is written out; the rest is counted. Nothing is left out silently. */
export const EVIDENCE_SHOWN = 10;

/** The advice as lines of text, for the command line, MCP and copying. What was not tested comes first. */
export function adviceLines(locale: Locale, ws: Workspace, advice: ReleaseAdvice): string[] {
  const list = (reasons: readonly Reason[]): string[] =>
    reasons.flatMap((reason) => [
      `  - [${weightLabel(locale, reason.weight)}] ${adviceReason(locale, reason, advice)}`,
      ...reason.evidence.slice(0, EVIDENCE_SHOWN).map((ref) => `      ${ref.kind} ${ref.id}: ${evidenceTitle(locale, ws, ref)}${ref.at === undefined ? '' : ` (${stamp(ref.at)})`}`),
      ...(reason.evidence.length > EVIDENCE_SHOWN ? [`      ${adviceSay(locale, 'more', { n: reason.evidence.length - EVIDENCE_SHOWN })}`] : []),
    ]);
  return [
    `${adviceSay(locale, 'untested')}:`,
    ...list(advice.untested),
    versionLine(locale, advice),
    `${adviceSay(locale, 'title')} ${answerLabel(locale, advice.answer)}`,
    answerMeans(locale, advice.answer),
    `${adviceSay(locale, 'found')}:`,
    ...(advice.found.length > 0 ? list(advice.found) : [`  ${adviceSay(locale, 'nothingFound')}`]),
    adviceSay(locale, 'passed', { n: advice.passed.length, days: FRESH_DAYS }),
    ...advice.passed.slice(0, EVIDENCE_SHOWN).map((ref) => `  - ${ref.id}: ${ref.title}${ref.at === undefined ? '' : ` (${stamp(ref.at)})`}`),
    ...(advice.passed.length > EVIDENCE_SHOWN ? [`    ${adviceSay(locale, 'more', { n: advice.passed.length - EVIDENCE_SHOWN })}`] : []),
    ...(advice.oldest === null ? [] : [adviceSay(locale, 'oldest', { at: stamp(advice.oldest) })]),
    adviceSay(locale, 'decides'),
  ];
}
