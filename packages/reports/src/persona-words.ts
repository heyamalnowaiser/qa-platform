import type { Locale, Step, TestCase } from '@qa/core';
import { PERSONAS, stateOf, type Advice, type AdviceCode, type HardCode, type MomentResult, type NotStarted, type Persona, type PersonaReport, type PersonaState, type UndecidedWhy, type Way } from '@qa/personas';
import type { SavedTest } from '@qa/workspace';
import { fill, noteText, pick, trialReasonText, resultLabel, type Pair } from './words';

/**
 * What a tester personality found, in plain words: the same sentences on the page, in the report, in the
 * files, in the command line and over MCP. They say what was done and what was seen; a personality has
 * no feelings and gives no opinion.
 */

const NAME: Record<Persona, Pair> = {
  new: ['New user', 'مستخدم جديد'],
  impatient: ['Impatient user', 'مستخدم مستعجل'],
  keyboard: ['Keyboard only', 'كيبورد فقط'],
};
const DOES: Record<Persona, Pair> = {
  new: ['Does not know any address: goes to every page by a link that can be seen. Presses the button of each form once before filling it in, then does it right. Notes buttons and fields the screen does not name.', 'ما يعرف أي عنوان: يوصل لكل صفحة من رابط ظاهر. يضغط زر كل نموذج مرة قبل ما يعبّيه، وبعدها يعبّيه صح. ويسجّل الأزرار والخانات اللي الشاشة ما تسميها.'],
  impatient: ['Presses twice quickly, does the next thing without waiting, loads the page again mid-way and starts over, goes back and forward mid-way. One of these at a time.', 'يضغط مرتين بسرعة، ويسوي اللي بعده بدون ما ينتظر، ويحدّث الصفحة بنص الشغل ويبدأ من جديد، ويرجع ورا ويقدّم بنص الشغل. كل مرة وحدة منها.'],
  keyboard: ['No mouse at all: real Tab presses until the control has the focus, then Enter or Space, and typing with keys.', 'بدون ماوس أبداً: ضغطات Tab حقيقية لين يوصل للزر، بعدها Enter أو المسافة، والكتابة بالمفاتيح.'],
};
const STATE: Record<PersonaState, Pair> = {
  bug: ['Bug found', 'لقى خطأ'],
  fine: ['Nothing went wrong', 'ما صار غلط'],
  undecided: ['Could not decide', 'ما قدر يحكم'],
  old: ['The test changed since', 'الاختبار تغيّر بعدها'],
};
const DID: Record<Way, Pair> = {
  links: ['Went to every page by a link on the screen, not by its address', 'راح لكل صفحة من رابط على الشاشة، مو من عنوانها'],
  early: ['Pressed too early, before anything was filled in, then did it right: {step}', 'ضغط بدري قبل ما يعبّي شي، وبعدها عبّى صح: {step}'],
  double: ['Pressed twice, quickly: {step}', 'ضغط مرتين بسرعة: {step}'],
  hurry: ['Did not wait for the answer, and did the next step at once: {step}', 'ما انتظر الرد وسوّى الخطوة اللي بعدها على طول: {step}'],
  reload: ['Loaded the page again before it answered, then did everything again from the start: {step}', 'حدّث الصفحة قبل ما ترد، وبعدها عاد كل شي من البداية: {step}'],
  back: ['Went back and forward again before the page answered: {step}', 'رجع ورا وقدّم قبل ما ترد الصفحة: {step}'],
  keys: ['Did the whole test without a mouse', 'سوّى الاختبار كله بدون ماوس'],
};
const CANNOT: Record<Way, Pair> = { ...DID, back: ['going back and forward mid-way', 'الرجوع والتقديم بنص الشغل'], keys: ['using only the keyboard', 'استخدام الكيبورد فقط'] };
const FINE: Pair = ['It went well: the test passed this way too.', 'مشت تمام: الاختبار نجح بهذي الطريقة بعد.'];
const BUG: Pair = ['A bug. The test failed twice this way, and passed when the same was done in the ordinary way right after. It failed at: {step}', 'خطأ في التطبيق. الاختبار فشل مرتين بهذي الطريقة، ونجح لما انعاد بالطريقة العادية بعدها على طول. فشل عند: {step}'];
const HARD: Record<HardCode, Pair> = {
  unreachable: ['A bug. Tab went round the whole page and never came to "{name}", twice. With a mouse it works.', 'خطأ في التطبيق. زر Tab لف الصفحة كلها وما وصل "{name}" أبداً، مرتين. بالماوس يشتغل.'],
  trapped: ['A bug. Tab gets stuck in one place on the page and never comes to "{name}", twice. With a mouse it works.', 'خطأ في التطبيق. زر Tab يعلق في مكان واحد وما يوصل "{name}"، مرتين. بالماوس يشتغل.'],
  'keys-dead': ['A bug. "{name}" can have the focus, but Enter and Space do nothing, twice. With a mouse it works.', 'خطأ في التطبيق. توصل "{name}" بالكيبورد، بس Enter والمسافة ما يسوون شي، مرتين. بالماوس يشتغل.'],
  'dead-link': ['A bug. The link "{name}" was pressed and nothing happened, twice. The page opens by its address.', 'خطأ في التطبيق. ضغط رابط "{name}" وما صار شي، مرتين. الصفحة تفتح من عنوانها.'],
};
const WHY: Record<UndecidedWhy, Pair> = {
  'same-slowly': ['Could not decide. The same things done slowly end the same way, so it is not about being quick. Only you know whether the app should do this. It ended at: {step}', 'ما قدرت أحكم. نفس الشي لما انعمل على مهل انتهى بنفس النتيجة، يعني السبب مو الاستعجال. أنتِ اللي تعرفين هل التطبيق المفروض يسوي كذا. وقف عند: {step}'],
  held: ['Not tried to the end. It needs a press that sends or changes data, and a personality never does that outside our demo apps.', 'ما كمّلت التجربة. تحتاج ضغطة ترسل أو تغيّر بيانات، والشخصيات ما تسويها أبداً برا تطبيقاتنا التجريبية.'],
  stopped: ['Could not decide: the test could not go on. It stopped at: {step}', 'ما قدرت أحكم: الاختبار ما قدر يكمل. وقف عند: {step}'],
  unclear: ['Could not decide: there was no clear result, or two tries did not agree.', 'ما قدرت أحكم: ما طلعت نتيجة واضحة، أو محاولتين ما اتفقت.'],
  'not-done': ['Could not decide: this could not really be done here. The page left no place for it, or the computer was too busy to be quick.', 'ما قدرت أحكم: ما انعملت فعلاً هنا. الصفحة ما عطت مجال، أو الجهاز كان مشغول وما لحق يصير سريع.'],
};
const ADVICE: Record<AdviceCode, Pair> = {
  'no-focus-sign': ['Nothing shows that "{name}" has the focus: two pictures of it, with and without, are exactly the same. Someone without a mouse cannot see where they are.', 'ما في شي يبيّن إن الكيبورد واقف على "{name}": صورتين له، مع وبدون، متطابقة تماماً. اللي ما عنده ماوس ما يشوف وينه.'],
  'no-way': ['On that screen no visible link leads to the page "{page}". The test opens it by its address. Menus that open with a press were not searched.', 'على ذيك الشاشة ما في رابط ظاهر يودّي لصفحة "{page}". الاختبار يفتحها من عنوانها. القوائم اللي تفتح بضغطة ما انبحث فيها.'],
  'no-answer': ['"{name}" was pressed with nothing filled in, and nothing changed on the screen: no message says what is missing.', 'انضغط "{name}" والخانات فاضية، وما تغيّر شي على الشاشة: ما في رسالة تقول وش الناقص.'],
  'no-words': ['The button "{name}" shows no words, only a sign or a picture. Its name is there for screen readers only.', 'زر "{name}" ما عليه كلام، بس رمز أو صورة. اسمه موجود لقارئ الشاشة بس.'],
  'no-label': ['Nothing on the screen says what the field "{name}" is for. Its name is there for screen readers only.', 'ما في شي على الشاشة يقول وش خانة "{name}". اسمها موجود لقارئ الشاشة بس.'],
};
const NOT_STARTED: Record<NotStarted, Pair> = {
  'no-checks': ['This test has no check, so nothing would show whether it went well.', 'هذا الاختبار ما فيه تحقق، فما في شي يبيّن هل مشت صح.'],
  'not-passing': ['The ordinary run just before did not pass ({result}), so I did not go on: a test that does not pass by itself says nothing about a personality.', 'التشغيل العادي قبلها ما نجح ({result})، فما كملت: الاختبار اللي ما ينجح لحاله ما يقول شي عن الشخصية.'],
  'nothing-to-do': ['This test has no place where this personality would do anything else.', 'هذا الاختبار ما فيه مكان تسوي فيه هذي الشخصية شي مختلف.'],
};
const W = {
  counts: ['Tried: {n}. Went well: {fine}. Bugs: {bugs}. Could not decide: {open}. Advice: {advice}.', 'جرّبت: {n}. مشت تمام: {fine}. أخطاء: {bugs}. ما قدرت أحكم: {open}. نصايح: {advice}.'],
  left: ['{n} more places in this test were not tried.', 'باقي {n} أماكن في الاختبار ما انجربت.'],
  tabs: ['Tab presses in the whole test: {n}.', 'عدد ضغطات Tab في الاختبار كله: {n}.'],
  cannot: ['Not done here: {what}. It needs a real browser, on a website added in the local app.', 'ما انعمل هنا: {what}. يحتاج متصفح حقيقي، على موقع مضاف في التطبيق المحلي.'],
  saw: ['What was seen: {note}', 'اللي انشاف: {note}'],
  screen: ['On the screen: "{text}"', 'على الشاشة: "{text}"'],
  advice: ['Advice, not a bug. {text}', 'نصيحة، مو خطأ. {text}'],
  keysGroup: ['"{name}" sits in a group that is moved through with the arrow keys, and I did not get there.', '"{name}" داخل مجموعة تتحركين فيها بالأسهم، وما وصلت له.'],
  keysOther: ['The keyboard part of "{name}" is of a kind I do not know how to use.', 'طريقة الكيبورد في "{name}" من نوع ما أعرف أستخدمه.'],
  keysLong: ['There are too many stops on this page before "{name}", so I did not go round to the end.', 'في الصفحة وقفات كثيرة قبل "{name}"، فما كملت اللفة لآخرها.'],
} as const satisfies Record<string, Pair>;

export const personaName = (locale: Locale, persona: Persona): string => pick(NAME[persona], locale);
export const personaDoes = (locale: Locale, persona: Persona): string => pick(DOES[persona], locale);
export const personaState = (locale: Locale, state: PersonaState): string => pick(STATE[state], locale);
export const cannotHere = (locale: Locale, ways: readonly Way[]): string => fill(pick(W.cannot, locale), { what: ways.map((way) => pick(CANNOT[way], locale)).join(locale === 'ar' ? '، ' : ', ') });

export interface MomentWords {
  outcome: MomentResult['outcome'];
  did: string;
  said: string;
  /** What was seen when it did not go well. */
  evidence: string[];
}
export interface PersonaWords {
  state: PersonaState;
  label: string;
  summary: string[];
  moments: MomentWords[];
  advice: string[];
}

function seenText(locale: Locale, moment: MomentResult): string[] {
  const { saw, fact } = moment;
  if (!saw) return [];
  const w = (pair: Pair, params: Record<string, string>): string => fill(pick(pair, locale), params);
  if (saw.note.code === 'keys-unable') return [w(saw.note.params.why === 'group' ? W.keysGroup : saw.note.params.why === 'long' ? W.keysLong : W.keysOther, saw.note.params)];
  return [...(fact ? [] : [w(W.saw, { note: noteText(locale, saw.note) })]), ...(saw.screen ? [w(W.screen, { text: saw.screen })] : [])];
}

/** `say` words a step the way the place that shows it does; it must not print what is typed into a secret field. */
export function personaWords(locale: Locale, test: TestCase, report: PersonaReport, say: (step: Step) => string): PersonaWords {
  const state = stateOf(report, test);
  const label = personaState(locale, state);
  if (state === 'old') return { state, label, summary: [], moments: [], advice: [] };
  const w = (pair: Pair, params: Record<string, string | number> = {}): string => fill(pick(pair, locale), params);
  const step = (id: string | undefined): string => {
    const found = test.steps.find((one) => one.id === id);
    return found ? say(found) : '';
  };
  const count = (outcome: MomentResult['outcome']): number => report.moments.filter((one) => one.outcome === outcome).length;
  const summary: string[] = [];
  if (report.why) {
    summary.push(w(NOT_STARTED[report.why], { result: report.first ? resultLabel(locale, report.first.result) : '' }));
    if (report.first && report.first.result !== 'failed') summary.push(trialReasonText(locale, report.first.reason));
  } else summary.push(w(W.counts, { n: report.moments.length, fine: count('fine'), bugs: count('bug'), open: count('undecided'), advice: report.advice.length }));
  if (report.tabs) summary.push(w(W.tabs, { n: report.tabs }));
  if (report.left > 0) summary.push(w(W.left, { n: report.left }));
  if (report.cannot.length > 0) summary.push(cannotHere(locale, report.cannot));
  return {
    state,
    label,
    summary,
    moments: report.moments.map((one) => ({
      outcome: one.outcome,
      did: w(DID[one.way], { step: step(one.stepId) }),
      said: one.outcome === 'fine' ? w(FINE) : one.outcome === 'bug' ? (one.fact ? w(HARD[one.fact.code as HardCode], one.fact.params) : w(BUG, { step: step(one.saw?.stepId) })) : w(WHY[one.why ?? 'unclear'], { step: step(one.saw?.stepId) }),
      evidence: one.outcome === 'fine' ? [] : seenText(locale, one),
    })),
    advice: report.advice.map((one: Advice) => w(W.advice, { text: w(ADVICE[one.code], one.code === 'no-way' ? { page: (test.steps.find((s) => s.id === one.stepId && s.kind === 'open') ? step(one.stepId) : '') || (one.params.page ?? '') } : one.params) })),
  };
}

/** The kept reports of a test that still speak for its steps, in a fixed order. */
export const personasOf = (saved: SavedTest): PersonaReport[] => PERSONAS.flatMap((persona) => (saved.personas ?? []).filter((one) => one.persona === persona && stateOf(one, saved.test) !== 'old'));

/** What every personality said about a saved test, one short line each: for a table cell and the report in short. */
export const personaBrief = (locale: Locale, saved: SavedTest): string[] =>
  personasOf(saved).map((one) => {
    const { label, summary } = personaWords(locale, saved.test, one, () => '');
    return `${personaName(locale, one.persona)}: ${label}. ${summary[0] ?? ''}`.trim();
  });

/** One report as lines of text, for the files, the command line and MCP. */
export function personaLines(locale: Locale, test: TestCase, report: PersonaReport, say: (step: Step) => string): string[] {
  const words = personaWords(locale, test, report, say);
  return [
    `${personaName(locale, report.persona)}: ${words.label}`,
    ...words.summary.map((line) => `  ${line}`),
    ...words.moments.flatMap((one) => [`  - ${one.did}`, `    ${one.said}`, ...one.evidence.map((line) => `    ${line}`)]),
    ...words.advice.map((line) => `  - ${line}`),
  ];
}
