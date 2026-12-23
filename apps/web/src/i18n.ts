import type { Cause, Locale, Note, ReasonCode, Result, Step } from '@qa/core';
import type { UnsupportedReason } from '@qa/language';

/** Every visible string, as [English, Arabic]. */
const S = {
  skip: ['Skip to the lab', 'انتقل إلى المعمل'],
  navLab: ['Lab', 'المعمل'],
  navRuns: ['Cloud runs', 'تشغيل السحابة'],
  navLater: ['Coming later', 'قريباً'],
  navLabel: ['Main', 'الرئيسية'],
  langSwitch: ['العربية', 'English'],
  langSwitchLabel: ['التبديل إلى العربية', 'Switch to English'],
  themeDark: ['Dark', 'داكن'],
  themeLight: ['Light', 'فاتح'],
  themeLabel: ['Switch colour theme', 'تبديل المظهر'],
  honest: [
    'The live lab tests the demo apps on this site, right in your browser. Real sites are tested from a computer; that part is not connected yet.',
    'المعمل الحي يختبر التطبيقات التجريبية الموجودة في هذا الموقع، داخل متصفحك. المواقع الحقيقية تُختبر من الكمبيوتر، وهذا الجزء لم يُربط بعد.',
  ],
  offline: ['Rule-based engine. No AI is used.', 'محرك يعمل بالقواعد. لا يُستخدم ذكاء اصطناعي.'],
  chatTitle: ['Conversation', 'المحادثة'],
  intro: [
    'Tell me what to test on the demo shop, in plain English or Arabic. I will run it on the app beside us and show you my evidence.',
    'قولي لي وش أختبر في المتجر التجريبي، بالعربي أو بالإنجليزي. بشغّله على التطبيق اللي جنبنا وأوريك الدليل.',
  ],
  introHow: [
    'Put names and texts in "quotes": Click "Apply", Check that "Order placed" is visible.',
    'حطي الأسماء والنصوص بين "علامتي تنصيص": اضغط "تطبيق"، تحقق أن "تم استلام طلبك" ظاهر.',
  ],
  examples: ['Try an example', 'جرّبي مثال'],
  inputLabel: ['Describe a test', 'اكتبي الاختبار'],
  inputPlaceholder: ['Example: Open the cart and check that "Your cart is empty" is visible', 'مثال: افتح السلة وتحقق أن "سلتك فارغة" ظاهر'],
  run: ['Test this', 'اختبر هذا'],
  running: ['Running...', 'جاري التشغيل...'],
  inputHint: ['Ctrl + Enter to run', 'Ctrl + Enter للتشغيل'],
  you: ['You', 'أنتِ'],
  assistant: ['QA Platform', 'منصة الجودة'],
  understood: ['I understood this as {n} steps:', 'فهمتها كـ {n} خطوات:'],
  notUnderstoodTitle: ['I did not understand part of this, so I did not run anything.', 'ما فهمت جزء من الجملة، فما شغّلت شيء.'],
  notUnderstoodClause: ['Not understood:', 'غير مفهوم:'],
  closest: ['Closest wording I support:', 'أقرب صياغة أدعمها:'],
  useThis: ['Use this wording', 'استخدمي هذه الصياغة'],
  appTitle: ['App under test', 'التطبيق تحت الاختبار'],
  appFrameTitle: ['Demo shop (live)', 'المتجر التجريبي (حي)'],
  tabsLabel: ['Run details', 'تفاصيل التشغيل'],
  tabSteps: ['Steps', 'الخطوات'],
  tabCode: ['Code', 'الكود'],
  tabEvidence: ['Evidence', 'الأدلة'],
  stepsEmpty: ['Run a test to see each step here as it happens.', 'شغّلي اختبار وتظهر كل خطوة هنا وهي تتنفذ.'],
  codeEmpty: ['Code appears here after a test passes. A passing test becomes a Playwright script that replays without AI.', 'يظهر الكود هنا بعد نجاح الاختبار. الاختبار الناجح يتحول إلى سكربت Playwright يعيد التشغيل بدون ذكاء اصطناعي.'],
  codeNotPassed: ['No code for this run: only a passing test is turned into a replay script.', 'ما فيه كود لهذا التشغيل: فقط الاختبار الناجح يتحول إلى سكربت.'],
  codeTitle: ['Playwright (TypeScript)', 'Playwright (TypeScript)'],
  copy: ['Copy', 'نسخ'],
  copied: ['Copied', 'تم النسخ'],
  download: ['Download', 'تنزيل'],
  evidenceEmpty: ['Pick a step to see what was recorded for it.', 'اختاري خطوة عشان تشوفين اللي تسجّل لها.'],
  evidenceFor: ['Evidence for step {n}', 'دليل الخطوة {n}'],
  evAttempt: ['Attempt', 'المحاولة'],
  evUrl: ['Address', 'العنوان'],
  evTime: ['Recorded at', 'وقت التسجيل'],
  evFound: ['Found by', 'طريقة الإيجاد'],
  evDuration: ['Took', 'المدة'],
  evSnapshot: ['Page snapshot right after this step', 'لقطة الصفحة مباشرة بعد هذه الخطوة'],
  evSnapshotNone: ['No snapshot was recorded for this step.', 'ما تسجّلت لقطة لهذه الخطوة.'],
  evText: ['Visible text recorded', 'النص الظاهر المسجّل'],
  evNote: ['Screenshots and video come from cloud runs; in the browser the evidence is a page snapshot.', 'الصور والفيديو تجي من تشغيل السحابة؛ داخل المتصفح الدليل هو لقطة للصفحة.'],
  viewEvidence: ['View evidence', 'عرض الدليل'],
  stepN: ['Step {n}', 'الخطوة {n}'],
  ms: ['{n} ms', '{n} مللي ثانية'],
  statusPending: ['Waiting', 'بالانتظار'],
  statusRunning: ['Running', 'يتنفذ'],
  statusOk: ['Done', 'تم'],
  statusCheckFailed: ['Check failed', 'فشل التحقق'],
  statusNotFound: ['Not found', 'غير موجود'],
  statusError: ['Error', 'خطأ'],
  statusSkipped: ['Not reached', 'لم يُنفذ'],
  verdict: ['Verdict', 'الحكم'],
  cause: ['Likely cause', 'السبب المرجّح'],
  expectations: ['Expectations and their evidence', 'التوقعات وأدلتها'],
  expMet: ['Held', 'تحقق'],
  expNotMet: ['Did not hold', 'لم يتحقق'],
  expNotEvaluated: ['Not evaluated', 'لم يُقيَّم'],
  citeSteps: ['evidence: step {list}', 'الدليل: الخطوة {list}'],
  noEvidence: ['no evidence recorded', 'لا يوجد دليل مسجّل'],
  attemptsOne: ['1 attempt', 'محاولة واحدة'],
  attemptsTwo: ['2 attempts (re-run once before calling it a bug)', 'محاولتان (أُعيد التشغيل مرة قبل اعتباره خطأ)'],
  seeCode: ['Write the code', 'اكتب الكود'],
  liveStatusIdle: ['Ready', 'جاهز'],
  liveAttempt: ['Attempt {n}', 'المحاولة {n}'],
  runsTitle: ['Cloud runs', 'تشغيل السحابة'],
  runsIntro: [
    'GitHub Actions runs the real Playwright suite against this site, including code generated by the Lab, and publishes the result here.',
    'GitHub Actions يشغّل اختبارات Playwright الحقيقية على هذا الموقع، ومنها الكود اللي يولّده المعمل، وينشر النتيجة هنا.',
  ],
  runsLoading: ['Loading the latest published run...', 'جاري تحميل آخر تشغيل منشور...'],
  runsEmpty: ['No cloud run has been published for this copy of the site yet.', 'ما انتشر أي تشغيل سحابي لهذه النسخة من الموقع إلى الآن.'],
  runsError: ['The published results could not be loaded.', 'تعذّر تحميل النتائج المنشورة.'],
  runsDate: ['Run date', 'تاريخ التشغيل'],
  runsCommit: ['Commit', 'الإيداع'],
  runsLink: ['Open the run on GitHub', 'افتحي التشغيل في GitHub'],
  runsTotals: ['{passed} passed, {failed} failed, {other} other, out of {total}', '{passed} ناجح، {failed} فاشل، {other} غير ذلك، من أصل {total}'],
  runsTest: ['Test', 'الاختبار'],
  runsResult: ['Result', 'النتيجة'],
  runsTime: ['Time', 'المدة'],
  runsScreenshot: ['Screenshot', 'لقطة'],
  runsGenerated: ['Generated by the Lab', 'مولّد من المعمل'],
  runsWebOnly: ['Web only for now. Android and iOS results will be reported here separately.', 'ويب فقط حالياً. نتائج أندرويد و iOS بتنعرض هنا بشكل منفصل.'],
  laterTitle: ['Coming later', 'قريباً'],
  laterIntro: [
    'These parts are planned but not connected yet. Nothing on this page works today, and nothing else in the site pretends to.',
    'هذي الأجزاء مخطط لها لكنها غير مربوطة إلى الآن. لا شيء في هذه الصفحة يشتغل اليوم، ولا شيء في باقي الموقع يدّعي ذلك.',
  ],
  laterStage: ['Stage {n}', 'المرحلة {n}'],
  footer: ['Open source. Built and tested in public.', 'مفتوح المصدر. يُبنى ويُختبر علناً.'],
  footerRepo: ['Source code', 'الكود المصدري'],
} as const satisfies Record<string, readonly [string, string]>;

export type StringKey = keyof typeof S;

export function t(locale: Locale, key: StringKey, params: Record<string, string | number> = {}): string {
  const text: string = S[key][locale === 'ar' ? 1 : 0];
  return text.replace(/\{(\w+)\}/g, (_m, name: string) => String(params[name] ?? ''));
}

const RESULT: Record<Result, readonly [string, string]> = {
  passed: ['Passed', 'ناجح'],
  failed: ['Failed', 'فاشل'],
  inconclusive: ['Inconclusive', 'غير محسوم'],
  blocked: ['Blocked', 'متعطل'],
};
const CAUSE: Record<Cause, readonly [string, string]> = {
  'product-bug': ['Product bug', 'خطأ في المنتج'],
  'test-problem': ['Test problem', 'مشكلة في الاختبار'],
  'environment-problem': ['Environment problem', 'مشكلة في البيئة'],
  'test-data-problem': ['Test-data problem', 'مشكلة في بيانات الاختبار'],
};
const REASON: Record<ReasonCode, readonly [string, string]> = {
  'all-checks-held': ['Every check held, and each one cites recorded steps.', 'كل التحققات صحّت، وكل واحد منها يستند إلى خطوات مسجّلة.'],
  'check-failed': ['A check did not hold, in both attempts. The app did not show what the test expects.', 'تحقق ما صحّ في المحاولتين. التطبيق ما عرض اللي يتوقعه الاختبار.'],
  'no-checks': ['The steps ran, but the test checks nothing, so there is no evidence to pass it on. Add a check.', 'الخطوات تنفذت، لكن الاختبار ما يتحقق من شيء، فما فيه دليل ينجّحه. أضيفي تحقق.'],
  'element-not-found': ['An element the test needs could not be found, so the test could not continue. The name may be wrong, or the element may really be missing.', 'عنصر يحتاجه الاختبار ما انوجد، فما قدر يكمل. يمكن الاسم غلط، ويمكن العنصر فعلاً ناقص.'],
  'driver-error': ['The page could not be driven (it did not load or stopped responding).', 'تعذّر التحكم بالصفحة (ما حمّلت أو توقفت عن الاستجابة).'],
  'attempts-disagree': ['The two attempts gave different results, so this is not reported as a bug.', 'المحاولتان أعطت نتيجتين مختلفتين، فما ينحسب خطأ.'],
};
const UNSUPPORTED: Record<UnsupportedReason, readonly [string, string]> = {
  'unknown-wording': ['I do not have a rule for this wording.', 'ما عندي قاعدة لهذه الصياغة.'],
  'needs-quotes': [
    'I cannot judge words like "clear" or "correct". Tell me the exact text to look for, in quotes.',
    'ما أقدر أحكم على كلمات مثل "واضح" أو "صحيح". اكتبي النص المطلوب بالضبط بين علامتي تنصيص.',
  ],
  'unknown-page': ['I do not know a page called "{detail}" in this app.', 'ما أعرف صفحة باسم "{detail}" في هذا التطبيق.'],
  'count-out-of-range': ['This app profile supports 1 to {detail} here.', 'ملف هذا التطبيق يدعم من 1 إلى {detail} هنا.'],
  empty: ['There is nothing to run yet.', 'ما فيه شيء أشغّله.'],
};
const NOTE: Record<string, readonly [string, string]> = {
  opened: ['Opened {path}', 'انفتح {path}'],
  clicked: ['Clicked "{name}"', 'انضغط "{name}"'],
  filled: ['Typed "{value}" in "{name}"', 'انكتب "{value}" في "{name}"'],
  'filled-secret': ['Typed a hidden value in "{name}"', 'انكتبت قيمة مخفية في "{name}"'],
  'text-seen': ['"{text}" was visible on the page', '"{text}" كان ظاهر في الصفحة'],
  'text-absent': ['"{text}" was not on the page, as expected', '"{text}" ما كان في الصفحة، كما هو متوقع'],
  'text-not-seen': ['"{text}" never became visible', '"{text}" ما ظهر أبداً'],
  'text-seen-unexpectedly': ['"{text}" was visible but should not be', '"{text}" ظاهر والمفروض ما يظهر'],
  'clickable-not-found': ['No button or link named "{name}" was found', 'ما انوجد زر أو رابط باسم "{name}"'],
  'field-not-found': ['No field named "{name}" was found', 'ما انوجد حقل باسم "{name}"'],
  'reset-failed': ['The app could not be loaded: {message}', 'تعذّر تحميل التطبيق: {message}'],
  'driver-threw': ['The step could not run: {message}', 'تعذّر تنفيذ الخطوة: {message}'],
};

const pick = (pair: readonly [string, string], locale: Locale): string => pair[locale === 'ar' ? 1 : 0];
const fill = (text: string, params: Record<string, string>): string => text.replace(/\{(\w+)\}/g, (_m, name: string) => params[name] ?? '');

export const resultLabel = (locale: Locale, result: Result): string => pick(RESULT[result], locale);
export const causeLabel = (locale: Locale, cause: Cause): string => pick(CAUSE[cause], locale);
export const reasonText = (locale: Locale, reason: ReasonCode): string => pick(REASON[reason], locale);
export const unsupportedText = (locale: Locale, reason: UnsupportedReason, detail = ''): string => fill(pick(UNSUPPORTED[reason], locale), { detail });
export function noteText(locale: Locale, note: Note): string {
  const pair = NOTE[note.code];
  return pair ? fill(pick(pair, locale), note.params) : note.code;
}

const MASK = '\u2022\u2022\u2022\u2022\u2022\u2022';

/** A step in the reader's language. Secret values are never printed. */
export function describeStep(locale: Locale, step: Step, secret = false): string {
  const ar = locale === 'ar';
  switch (step.kind) {
    case 'open':
      return ar ? `افتح: ${step.path}` : `Open: ${step.path}`;
    case 'click':
      return ar ? `اضغط "${step.target.name}"` : `Click "${step.target.name}"`;
    case 'fill': {
      const value = secret ? MASK : step.value;
      return ar ? `اكتب "${value}" في "${step.target.name}"` : `Type "${value}" in "${step.target.name}"`;
    }
    case 'expectVisible':
      return ar ? `تحقق أن "${step.text}" ظاهر` : `Check that "${step.text}" is visible`;
    case 'expectHidden':
      return ar ? `تحقق أن "${step.text}" غير ظاهر` : `Check that "${step.text}" is not visible`;
  }
}

/** Not connected yet. Shown on one page, never as a dead button. */
export const LATER: ReadonlyArray<{ stage: number; en: string; ar: string }> = [
  { stage: 2, en: 'Explore an app and map its screens and flows', ar: 'استكشاف التطبيق ورسم شاشاته ومساراته' },
  { stage: 2, en: 'Scenario suggestions (manual, automation, first run manual only)', ar: 'اقتراح السيناريوهات (يدوي، أتمتة، أول تشغيل يدوي فقط)' },
  { stage: 2, en: 'Edit the code and keep it in sync with the plain-language test', ar: 'تعديل الكود ومزامنته مع الاختبار المكتوب بلغة عادية' },
  { stage: 2, en: 'Test library, issues list, replay and self-healing with a diff', ar: 'مكتبة الاختبارات، قائمة المشاكل، إعادة التشغيل، والإصلاح الذاتي مع عرض الفرق' },
  { stage: 2, en: 'Save, export, import and reset your work', ar: 'حفظ عملك وتصديره واستيراده وتصفيره' },
  { stage: 2, en: 'Home summary: what is broken, what needs you, can we release', ar: 'ملخص الرئيسية: وش خربان، وش يحتاجك، هل نقدر نطلق' },
  { stage: 2, en: 'Benchmark numbers on a Quality page', ar: 'أرقام القياس في صفحة الجودة' },
  { stage: 4, en: 'Android app testing on an emulator', ar: 'اختبار تطبيقات أندرويد على محاكي' },
  { stage: 5, en: 'iOS app testing on a simulator', ar: 'اختبار تطبيقات iOS على محاكي' },
  { stage: 6, en: 'Testing real sites from a computer (local engine, CLI and MCP server)', ar: 'اختبار المواقع الحقيقية من الكمبيوتر (المحرك المحلي، سطر الأوامر، وخادم MCP)' },
  { stage: 6, en: 'Manual testing: test cases, checklists, bug reports, Excel and CSV export', ar: 'الاختبار اليدوي: حالات الاختبار، القوائم، تقارير الأخطاء، وتصدير Excel و CSV' },
  { stage: 6, en: 'API, accessibility, visual, performance, console, broken-link and Arabic-quality checks', ar: 'فحوصات الـ API وسهولة الوصول والمظهر والأداء والكونسول والروابط المكسورة وجودة العربية' },
  { stage: 7, en: 'Trust Score, prove-it-can-fail and false-heal rate', ar: 'درجة الثقة، إثبات أن الاختبار يقدر يفشل، ومعدل الإصلاح الخاطئ' },
  { stage: 8, en: 'Requirement critic, bug report to test, tester personalities', ar: 'ناقد المتطلبات، تحويل تقرير الخطأ إلى اختبار، وشخصيات المختبرين' },
  { stage: 9, en: 'Failure simulation, change-aware testing, release advisor, coding-agent loop', ar: 'محاكاة الأعطال، الاختبار حسب التغيير، مستشار الإطلاق، وحلقة وكيل البرمجة' },
  { stage: 10, en: 'Real AI models (off until a key is added; the interface is tested with a fake model)', ar: 'نماذج ذكاء اصطناعي حقيقية (مقفلة إلى أن يُضاف مفتاح)' },
];
