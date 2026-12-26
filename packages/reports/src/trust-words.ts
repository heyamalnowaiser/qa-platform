import type { Locale } from '@qa/core';
import { ENOUGH_RUNS } from './stats';
import { TRUST_CAPS, TRUST_WEIGHTS, type Trust, type TrustCap, type TrustFacts, type TrustNext, type TrustPart } from './trust';
import { pick, type Pair } from './words';

/** The Trust Score in words, once for every place that shows it. */

const PART: Record<TrustPart, Pair> = {
  proof: ['Proof that it can fail', 'إثبات إنه يقدر يفشل'],
  evidence: ['Quality of its evidence', 'جودة الدليل'],
  steady: ['Same answer every time', 'ثبات الجواب'],
  repairs: ['Repairs in it', 'الإصلاحات اللي فيه'],
};
const LEVEL: Record<'high' | 'medium' | 'low', Pair> = { high: ['High', 'عالية'], medium: ['Medium', 'متوسطة'], low: ['Low', 'منخفضة'] };
const NOT_ENOUGH: Pair = ['Not enough data', 'البيانات ما تكفي'];

const NEXT: Record<TrustNext, Pair> = {
  'run-more': ['Run it {missing} more time(s). Below {least} runs of the test as it is now, a score would be a guess.', 'شغّليه {missing} مرات بعد. بأقل من {least} تشغيلات للاختبار بشكله الحالي تكون الدرجة تخمين.'],
  prove: ['Press "Prove it can fail". Until then nobody knows whether it would notice a bug.', 'اضغطي "أثبتي إنه يفشل". قبلها ما أحد يدري هل بيلاحظ الخطأ.'],
  'fix-weak': ['Add the check that "Prove it can fail" asks for, then prove it again. A changed test needs {least} new runs.', 'أضيفي التحقق اللي يطلبه "أثبتي إنه يفشل"، وبعدها أثبتيه مرة ثانية. الاختبار اللي يتغير يحتاج {least} تشغيلات جديدة.'],
  'make-provable': ['Open "Why?" under "Can it fail?" and settle what stopped the proof.', 'افتحي "ليش؟" تحت "يقدر يفشل؟" وحلّي اللي وقّف الإثبات.'],
  'more-proof': ['Some breaks gave no clear answer. Open "Why?" under "Can it fail?" to see which.', 'بعض طرق التخريب ما عطت جواب واضح. افتحي "ليش؟" تحت "يقدر يفشل؟" وشوفي أي وحدة.'],
  'undo-repair': ['Put the old name back: you said that a repair in this test uses the wrong element.', 'رجّعي الاسم القديم: أنتِ قلتي إن فيه إصلاح في هذا الاختبار يستخدم عنصر غلط.'],
  'review-repair': ['Say whether the repair in this test found the right element (Library, "Repairs in your tests").', 'قولي هل الإصلاح اللي في هذا الاختبار لقى العنصر الصحيح (المكتبة، "الإصلاحات في اختباراتك").'],
  steady: ['Find out why its answer keeps changing: compare a run that passed with one that failed.', 'اعرفي ليش جوابه يتغير: قارني تشغيل ناجح مع تشغيل فاشل.'],
  decide: ['Settle what blocks it or leaves it undecided in some runs.', 'حلّي اللي يوقفه أو يخليه غير محسوم في بعض التشغيلات.'],
  'new-check': ['Check for something that appears only after the press. One of its checks was true before it already.', 'تحققي من شيء ما يطلع إلا بعد الضغطة. واحد من تحققاته كان صحيح قبلها أصلاً.'],
  'check-last': ['Add a check after the last press. Nothing shows whether that press worked.', 'أضيفي تحقق بعد آخر ضغطة. ما فيه شيء يبيّن إنها اشتغلت.'],
  nothing: ['Nothing: every part is full. Prove it again after the next change of the test.', 'ولا شيء: كل الأجزاء كاملة. أثبتيه مرة ثانية بعد أي تغيير فيه.'],
};

const CAP: Record<TrustCap, Pair> = {
  weak: ['A weak test cannot get more than {cap}.', 'الاختبار الضعيف ما ياخذ أكثر من {cap}.'],
  'wrong-repair': ['A test that uses a wrong element cannot get more than {cap}.', 'الاختبار اللي يستخدم عنصر غلط ما ياخذ أكثر من {cap}.'],
  'no-verdict': ['A test that mostly ends without a verdict cannot get more than {cap}.', 'الاختبار اللي أغلب تشغيلاته بدون حكم ما ياخذ أكثر من {cap}.'],
  unproven: ['A test that was never proven cannot get more than {cap}.', 'الاختبار اللي ما انثبت ما ياخذ أكثر من {cap}.'],
};

const fill = (text: string, values: Record<string, string | number>): string => text.replace(/\{(\w+)\}/g, (_all, key: string) => String(values[key] ?? ''));

function why(part: TrustPart, f: TrustFacts): Pair {
  if (part === 'proof') {
    if (f.proof === 'proven') return f.caught < f.tried ? ['Proven, but only {caught} of {tried} breaks gave a clear "noticed".', 'مثبت، بس {caught} من {tried} طرق تخريب بس انلاحظت بوضوح.'] : ['Proven: it noticed every break that was tried ({tried}).', 'مثبت: لاحظ كل طرق التخريب اللي انجربت ({tried}).'];
    if (f.proof === 'weak') return ['Weak: the app was broken and it still passed.', 'ضعيف: انخرّب التطبيق والاختبار ظل ناجح.'];
    if (f.proof === 'not-proven') return ['Tried, but not proven.', 'انجرّب، بس ما انثبت.'];
    return f.proof === 'old' ? ['The test was changed after its proof, so the proof does not count.', 'الاختبار تغيّر بعد إثباته، فالإثبات ما ينحسب.'] : ['Never tried.', 'ما انجرّب.'];
  }
  if (part === 'repairs') return { none: ['It uses no repair.', 'ما يستخدم أي إصلاح.'], right: ['It uses a repair, and a person said it is right.', 'يستخدم إصلاح، وقال شخص إنه صحيح.'], 'not-reviewed': ['It uses a repair that nobody has reviewed.', 'يستخدم إصلاح ما راجعه أحد.'], wrong: ['It uses a repair that a person called wrong.', 'يستخدم إصلاح قال شخص إنه غلط.'] }[f.repair] as unknown as Pair;
  if (part === 'steady') {
    if (f.runs < ENOUGH_RUNS) return f.uncounted > 0 ? ['{runs} run(s) of the test as it is now; at least {least} are needed. {uncounted} older ones are not counted: they are from before a change or from an older version.', '{runs} تشغيل للاختبار بشكله الحالي؛ المطلوب {least} على الأقل. وفيه {uncounted} أقدم ما تنحسب: من قبل تغييره أو من إصدار أقدم.'] : ['{runs} run(s) kept; at least {least} are needed.', '{runs} تشغيل محفوظ؛ المطلوب {least} على الأقل.'];
    return ['Last {runs} runs: two tries disagreed in {disagreed}; passed and failed took turns {turns} time(s).', 'آخر {runs} تشغيلات: محاولتين اختلفوا في {disagreed}؛ وتناوب ناجح وفاشل {turns} مرة.'];
  }
  if (f.checks === 0) return ['It checks nothing.', 'ما يتحقق من شيء.'];
  return ['Runs that reached a verdict: {decided} of {runs}. Checks that were true before the press already: {weakChecks} of {checks}. Steps after the last check: {unchecked}.', 'تشغيلات وصلت لحكم: {decided} من {runs}. تحققات كانت صحيحة قبل الضغطة أصلاً: {weakChecks} من {checks}. خطوات بعد آخر تحقق: {unchecked}.'];
}

export interface TrustWords {
  /** "82 of 100, High", or "Not enough data". */
  label: string;
  parts: Array<{ part: TrustPart; name: string; points: string; why: string }>;
  /** Why the sum of the parts is not the score, when it is not. */
  cap?: string;
  next: string;
}

export function trustWords(locale: Locale, trust: Trust): TrustWords {
  const { facts, points } = trust;
  const values = { ...facts, least: ENOUGH_RUNS, missing: trust.missing };
  const say = (pair: Pair): string => fill(pick(pair, locale), values);
  const out: TrustWords = {
    label: trust.score === undefined || !trust.level ? pick(NOT_ENOUGH, locale) : `${pick([`${trust.score} of 100`, `${trust.score} من 100`], locale)}${locale === 'ar' ? '، ' : ', '}${pick(LEVEL[trust.level], locale)}`,
    parts: (Object.keys(TRUST_WEIGHTS) as TrustPart[]).map((part) => ({ part, name: pick(PART[part], locale), points: points ? pick([`${points[part]} of ${TRUST_WEIGHTS[part]}`, `${points[part]} من ${TRUST_WEIGHTS[part]}`], locale) : '', why: say(why(part, facts)) })),
    next: say(NEXT[trust.next]),
  };
  if (trust.capped) out.cap = fill(pick(CAP[trust.capped], locale), { cap: TRUST_CAPS[trust.capped] });
  return out;
}

export const TRUST_ABOUT: Pair = ['The score is about the test, not about your app: it says how far the answers of this test can be relied on. Even 100 does not mean that it would notice every bug.', 'الدرجة عن الاختبار، مو عن تطبيقك: تقول قد إيش نقدر نعتمد على جوابه. وحتى 100 ما تعني إنه بيلاحظ كل خطأ.'];
