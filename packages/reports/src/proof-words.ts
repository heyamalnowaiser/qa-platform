import type { Locale, Step, TestCase } from '@qa/core';
import { AT_START, isCurrent, type Fault, type FaultResult, type Proof, type ProofOutcome } from '@qa/proof';
import { fill, pick, reasonText, resultLabel, type Pair } from './words';

/** "Prove it can fail" in words, as [English, Arabic]: one wording for every place that shows it. */

/** `none`: never tried. `old`: tried, but the test was changed since. */
export type ProofState = ProofOutcome | 'none' | 'old';

export const proofState = (test: TestCase, proof: Proof | undefined): ProofState => (!proof ? 'none' : isCurrent(proof, test) ? proof.outcome : 'old');

const LABEL: Record<ProofState, Pair> = {
  proven: ['Can fail: proven', 'مثبت إنه يفشل وقت الخطأ'],
  weak: ['Weak', 'ضعيف'],
  'not-proven': ['Not proven', 'غير مثبت'],
  none: ['Not tried yet', 'ما انجرّب'],
  old: ['Changed since: try again', 'تغيّر بعدها: أعيدي التجربة'],
};
export const proofLabel = (locale: Locale, state: ProofState): string => pick(LABEL[state], locale);

const SUMMARY: Record<ProofOutcome, Pair> = {
  proven: ['I broke the app on purpose, and the test failed where it should. Broken ways tried: {n}. Noticed: {caught}.', 'خرّبت التطبيق عمداً، والاختبار فشل في المكان الصح. طرق التخريب اللي جربتها: {n}. اللي لاحظها: {caught}.'],
  weak: ['I broke the app on purpose and the test still passed. Its "Passed" can hide a real bug. Broken ways tried: {n}. Not noticed: {missed}.', 'خرّبت التطبيق عمداً والاختبار طلع ناجح برضه. يعني كلمة "ناجح" منه ممكن تخفي خطأ حقيقي. طرق التخريب اللي جربتها: {n}. اللي ما لاحظها: {missed}.'],
  'not-proven': ['Nothing is proven, in either direction.', 'ما ثبت شيء، لا إنه قوي ولا إنه ضعيف.'],
};
const WHY: Record<NonNullable<Proof['why']>, Pair> = {
  'no-checks': ['The test checks nothing, so nothing could make it fail. Add a check.', 'الاختبار ما يتحقق من شيء، فما فيه شيء يخليه يفشل. أضيفي تحقق.'],
  'not-passing': ['Without any fault, the test did not pass just now ({result}). A test that already does not pass proves nothing when it fails, so I did not go on.', 'بدون أي تخريب، الاختبار ما نجح الحين ({result}). والاختبار اللي ما ينجح أصلاً ما يثبت شيء لو فشل، فوقفت هنا.'],
  'no-fault': ['None of the faults I know fits this test, so I do not guess.', 'ولا طريقة تخريب أعرفها تناسب هذا الاختبار، فما أخمّن.'],
  'all-unclear': ['I broke the app, but the test stopped or could not tell before any check gave a clear answer. That is not proof.', 'خرّبت التطبيق، بس الاختبار توقف أو ما قدر يحكم قبل ما يعطي أي تحقق جواب واضح. وهذا مو إثبات.'],
};
const LEFT: Pair = ['{n} more places were not tried: one go tries 8 at most.', 'باقي {n} أماكن ما جربتها: المرة الواحدة أقصاها 8.'];
const UNCHECKED: Pair = ['Nothing is checked after this step, so the test would not notice if it stopped working: {steps}', 'ما فيه تحقق بعد هذي الخطوة، فالاختبار ما راح يلاحظ لو خربت: {steps}'];

const FAULT: Record<Fault['kind'] | 'typed', Pair> = {
  ignored: ['The app did not do what this press asks: {step}', 'التطبيق ما نفّذ هذي الضغطة: {step}'],
  typed: ['The app did not take in what was typed: {step}', 'التطبيق ما استقبل اللي انكتب: {step}'],
  stayed: ['The page did not open; the one before it stayed: {step}', 'الصفحة ما فتحت، وبقت الصفحة اللي قبلها: {step}'],
  'error-page': ['The page showed only an error message: {step}', 'الصفحة عرضت رسالة خطأ بس: {step}'],
};
const START: Pair = ['the first page', 'أول صفحة'];

const CAUGHT: Pair = ['Noticed. This check failed, as it should: {check}', 'لاحظها. هذا التحقق فشل مثل ما المفروض: {check}'];
const MISSED: Pair = ['Not noticed: the whole test still passed.', 'ما لاحظها: الاختبار كله طلع ناجح.'];
const UNCLEAR: Record<NonNullable<FaultResult['why']>, Pair> = {
  stopped: ['No proof: the test could not go on, so its check was not what noticed. It stopped at: {step}', 'مو إثبات: الاختبار ما قدر يكمل، يعني مو التحقق اللي لاحظ. وقف عند: {step}'],
  undecided: ['No proof: the run had no clear result.', 'مو إثبات: التشغيل ما طلع له نتيجة واضحة.'],
  elsewhere: ['No proof: it failed, but at another check than the ones right after the fault: {step}', 'مو إثبات: فشل، بس عند تحقق ثاني غير اللي بعد التخريب مباشرة: {step}'],
  'not-placed': ['No proof: the fault did not take hold in the page.', 'مو إثبات: التخريب ما ثبت في الصفحة.'],
};
const SILENT: Pair = ['This check noticed nothing: {check}', 'هذا التحقق ما لاحظ شيء: {check}'];

const ADVICE = {
  ignored: ['What to add: a check for something that appears only after this step, such as a message or a new number.', 'وش تضيفين: تحقق من شيء ما يظهر إلا بعد هذي الخطوة، مثل رسالة أو رقم جديد.'],
  stayed: ['What to add: a check for something that only this page shows. What is checked now is on the page before it too.', 'وش تضيفين: تحقق من شيء ما يظهر إلا في هذي الصفحة. اللي تتحققين منه الحين موجود في الصفحة اللي قبلها بعد.'],
  hidden: ['What to add: a check for something that must be visible. "Not visible" is also true when nothing works at all.', 'وش تضيفين: تحقق من شيء لازم يكون ظاهر. لأن "غير ظاهر" تصح حتى لو ما اشتغل شيء أبداً.'],
} as const satisfies Record<string, Pair>;

export interface FaultWords {
  what: string;
  result: string;
  /** Checks that held while the app was broken. */
  silent: string[];
  advice?: string;
}
export interface ProofWords {
  state: ProofState;
  label: string;
  /** The answer in a sentence or two. */
  summary: string[];
  faults: FaultWords[];
}

/** `say` words a step the way the place that shows it does; it must not print what is typed into a secret field. */
export function proofWords(locale: Locale, test: TestCase, proof: Proof, say: (step: Step) => string): ProofWords {
  const state = proofState(test, proof);
  const label = proofLabel(locale, state);
  // The steps it speaks of may be gone. The old answer is not shown as if it still held.
  if (state === 'old') return { state, label, summary: [], faults: [] };
  const w = (pair: Pair, params: Record<string, string | number> = {}): string => fill(pick(pair, locale), params);
  const step = (id: string | undefined): string => {
    const found = test.steps.find((one) => one.id === id);
    return found ? say(found) : pick(START, locale);
  };
  const count = (outcome: FaultResult['outcome']): number => proof.faults.filter((f) => f.outcome === outcome).length;
  const summary = [w(SUMMARY[proof.outcome], { n: proof.faults.length, caught: count('caught'), missed: count('missed') })];
  if (proof.why) {
    summary.push(w(WHY[proof.why], { result: proof.first ? resultLabel(locale, proof.first.result) : '' }));
    if (proof.first && proof.first.result !== 'failed') summary.push(reasonText(locale, proof.first.reason));
  }
  if (proof.left > 0) summary.push(w(LEFT, { n: proof.left }));
  if (proof.unchecked.length > 0) summary.push(w(UNCHECKED, { steps: proof.unchecked.map(step).join(locale === 'ar' ? '، ' : ', ') }));
  return {
    state,
    label,
    summary,
    faults: proof.faults.map((fault) => {
      const at = test.steps.find((one) => one.id === fault.stepId);
      const out: FaultWords = {
        what: w(FAULT[fault.kind === 'ignored' && at?.kind === 'fill' ? 'typed' : fault.kind], { step: fault.stepId === AT_START ? pick(START, locale) : step(fault.stepId) }),
        result: fault.outcome === 'caught' ? w(CAUGHT, { check: step(fault.endedAt) }) : fault.outcome === 'missed' ? w(MISSED) : w(UNCLEAR[fault.why ?? 'undecided'], { step: step(fault.endedAt) }),
        silent: fault.silent.map((id) => w(SILENT, { check: step(id) })),
      };
      if (fault.outcome === 'missed') {
        const onlyHidden = fault.checks.every((id) => test.steps.find((one) => one.id === id)?.kind === 'expectHidden');
        out.advice = w(onlyHidden || fault.kind === 'error-page' ? ADVICE.hidden : ADVICE[fault.kind]);
      }
      return out;
    }),
  };
}
