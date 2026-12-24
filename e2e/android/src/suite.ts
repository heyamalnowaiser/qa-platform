import type { Locale, Result, Step, TestCase } from '@qa/core';

/**
 * The Android suite: what is tested, on which version of the app, and which verdict is expected.
 * Every seeded bug is run with the test that targets it; the same test must pass on the correct app.
 */

export const APP = { id: 'demo.rihla', activity: '.MainActivity' } as const;

export type Skill = 'taps' | 'gestures' | 'keyboard' | 'rotation' | 'background' | 'deep-links' | 'offline' | 'arabic-rtl' | 'secrets';

type Draft = Step extends infer S ? (S extends Step ? Omit<S, 'id' | 'source'> : never) : never;
type Line = [en: string, ar: string, step: (say: (en: string, ar: string) => string, locale: Locale) => Draft];

interface Scenario {
  id: string;
  title: readonly [string, string];
  skill: Skill;
  /** Link the app is opened with. */
  start: string;
  steps: Line[];
  /** Seeded bugs this test must catch. */
  bugs: string[];
  only?: Locale;
}

const TRIP1 = ['Riyadh to Jeddah', 'الرياض إلى جدة'] as const;
const TRIP2 = ['Riyadh to Dammam', 'الرياض إلى الدمام'] as const;
const LAST = ['Abha to Najran', 'أبها إلى نجران'] as const;

const open = (path: string, en: string, ar: string): Line => [en, ar, () => ({ kind: 'open', pageId: path, path: `rihla://app/${path}` })];
const click = (en: string, ar: string): Line => [`Tap "${en}"`, `اضغط "${ar}"`, (say) => ({ kind: 'click', target: { name: say(en, ar) } })];
const see = (en: string, ar: string): Line => [`Check that "${en}" is visible`, `تحقق أن "${ar}" ظاهر`, (say) => ({ kind: 'expectVisible', text: say(en, ar) })];
const notSee = (en: string, ar: string): Line => [`Check that "${en}" is not visible`, `تحقق أن "${ar}" غير ظاهر`, (say) => ({ kind: 'expectHidden', text: say(en, ar) })];
const fill = (en: string, ar: string, valueEn: string, valueAr: string): Line => [`Type "${valueEn}" in "${en}"`, `اكتب "${valueAr}" في "${ar}"`, (say) => ({ kind: 'fill', target: { name: say(en, ar) }, value: say(valueEn, valueAr) })];
const secret = (value: string): Line => ['Type a hidden value in "Password"', 'اكتب قيمة مخفية في "كلمة المرور"', (say) => ({ kind: 'fill', target: { name: say('Password', 'كلمة المرور') }, value, secret: 'dummy' })];
const money = (en: string, ar: string, amount: number): Line => [`Check that the ${en} is ${amount} SAR`, `تحقق أن ${ar} ${amount} ريال`, (say) => ({ kind: 'expectValue', label: say(en, ar), expected: { number: amount, unit: say('SAR', 'ريال') } })];
const seats = (n: number): Line => [`Check that the Seats are ${n}`, `تحقق أن المقاعد ${n}`, (say) => ({ kind: 'expectValue', label: say('Seats', 'المقاعد'), expected: { number: n } })];
const back: Line = ["Close the keyboard with the phone's Back", 'سكّر لوحة المفاتيح بزر الرجوع', () => ({ kind: 'pressKey', key: 'back' })];
const network = (online: boolean): Line => [online ? 'Bring the network back' : 'Cut the network', online ? 'رجّع الشبكة' : 'اقطع الشبكة', () => ({ kind: 'network', online })];

/** The demo account's password, and a wrong one. Both are made up and open nothing real. */
const RIGHT = 'demo1234';
const WRONG = 'hunter2-demo';

export const SCENARIOS: Scenario[] = [
  {
    id: 'seats-total',
    title: ['Adding seats raises the total', 'زيادة المقاعد ترفع الإجمالي'],
    skill: 'taps',
    start: 'trips',
    steps: [open('trips', 'Open the trips', 'افتح الرحلات'), click(...TRIP1), money('Total', 'الإجمالي', 120), click('Add a seat', 'زد مقعد'), click('Add a seat', 'زد مقعد'), seats(3), money('Total', 'الإجمالي', 360)],
    bugs: ['total-ignores-seats'],
  },
  {
    id: 'book-online',
    title: ['Booking says it is confirmed, in the language of the app', 'الحجز يقول تم التأكيد بلغة التطبيق'],
    skill: 'arabic-rtl',
    start: 'trip/2',
    steps: [open('trip/2', 'Open the trip to Dammam', 'افتح رحلة الدمام'), click('Book', 'احجز'), see('Booking confirmed', 'تم تأكيد الحجز')],
    bugs: ['arabic-shows-english'],
  },
  {
    id: 'reading-order',
    title: ['Labels start on the reading side', 'العناوين تبدأ من جهة القراءة'],
    skill: 'arabic-rtl',
    start: 'trip/1',
    steps: [
      open('trip/1', 'Open the trip to Jeddah', 'افتح رحلة جدة'),
      // With two seats the price and the total differ, so "120 SAR" is on the screen once.
      click('Add a seat', 'زد مقعد'),
      ['Check that "Price" comes before "120 SAR" from left to right', 'تحقق أن "السعر" يجي قبل "120 ريال" من اليمين لليسار', (say, locale) => ({ kind: 'expectOrder', first: say('Price', 'السعر'), second: say('120 SAR', '120 ريال'), direction: locale === 'ar' ? 'rtl' : 'ltr' })],
      ['Check that "Rihla" comes before "Trips" from left to right', 'تحقق أن "رحلة" تجي قبل "الرحلات" من اليمين لليسار', (say, locale) => ({ kind: 'expectOrder', first: say('Rihla', 'رحلة'), second: say('Trips', 'الرحلات'), direction: locale === 'ar' ? 'rtl' : 'ltr' })],
    ],
    bugs: ['arabic-not-mirrored'],
  },
  {
    id: 'keyboard-search',
    title: ['The Search key of the keyboard finds the city', 'زر البحث في لوحة المفاتيح يلقى المدينة'],
    skill: 'keyboard',
    start: 'trips',
    steps: [
      open('trips', 'Open the trips', 'افتح الرحلات'),
      fill('Search for a city', 'ابحث عن مدينة', 'Najran', 'نجران'),
      ['Check that the keyboard is shown', 'تحقق أن لوحة المفاتيح ظاهرة', () => ({ kind: 'expectKeyboard', shown: true })],
      ['Press Search on the keyboard', 'اضغط بحث في لوحة المفاتيح', () => ({ kind: 'pressKey', key: 'search' })],
      notSee(...TRIP1),
      see(...LAST),
    ],
    bugs: ['search-key-ignored'],
  },
  {
    id: 'long-press-favourite',
    title: ['A long press saves the trip to favourites', 'الضغط المطوّل يحفظ الرحلة في المفضلة'],
    skill: 'gestures',
    start: 'trips',
    steps: [
      open('trips', 'Open the trips', 'افتح الرحلات'),
      [`Press and hold "${TRIP2[0]}"`, `اضغط مطوّل على "${TRIP2[1]}"`, (say) => ({ kind: 'longPress', target: { name: say(...TRIP2) } })],
      see('Saved to favourites', 'انحفظت في المفضلة'),
    ],
    bugs: ['long-press-silent'],
  },
  {
    id: 'swipe-cancel',
    title: ['Swiping a booking away cancels that booking only', 'سحب الحجز يلغي هذا الحجز بس'],
    skill: 'gestures',
    start: 'trip/1',
    steps: [
      open('trip/1', 'Open the trip to Jeddah', 'افتح رحلة جدة'),
      click('Book', 'احجز'),
      open('trip/2', 'Open the trip to Dammam', 'افتح رحلة الدمام'),
      click('Book', 'احجز'),
      click('My trips', 'حجوزاتي'),
      [`Swipe "${TRIP1[0]}" to the left`, `اسحب "${TRIP1[1]}" لليمين`, (say, locale) => ({ kind: 'swipe', target: { name: say(...TRIP1) }, direction: locale === 'ar' ? 'right' : 'left' })],
      see('The booking was cancelled', 'تم إلغاء الحجز'),
      notSee(...TRIP1),
      see(...TRIP2),
    ],
    bugs: ['swipe-cancels-other'],
  },
  {
    id: 'scroll-to-last',
    title: ['Scrolling reaches the last trip', 'التمرير يوصل لآخر رحلة'],
    skill: 'gestures',
    start: 'trips',
    steps: [open('trips', 'Open the trips', 'افتح الرحلات'), ['Scroll to the end', 'مرّر للآخر', () => ({ kind: 'scroll', to: 'end' })], see(...LAST), click(...LAST), money('Price', 'السعر', 90)],
    bugs: ['list-cut-short'],
  },
  {
    id: 'rotate-keeps-name',
    title: ['Turning the phone keeps what was typed', 'تدوير الجوال ما يضيّع اللي انكتب'],
    skill: 'rotation',
    start: 'trip/1',
    steps: [
      open('trip/1', 'Open the trip to Jeddah', 'افتح رحلة جدة'),
      fill('Passenger name', 'اسم المسافر', 'Noura Ali', 'نورة علي'),
      back,
      ['Turn the phone on its side', 'دوّر الجوال بالعرض', () => ({ kind: 'rotate', to: 'landscape' })],
      see('Noura Ali', 'نورة علي'),
      ['Turn the phone upright', 'رجّع الجوال بالطول', () => ({ kind: 'rotate', to: 'portrait' })],
      see('Noura Ali', 'نورة علي'),
    ],
    bugs: ['rotate-loses-name'],
  },
  {
    id: 'resume-keeps-seats',
    title: ['Leaving the app and coming back keeps the seats', 'الخروج من التطبيق والرجوع له يبقي المقاعد'],
    skill: 'background',
    start: 'trip/2',
    steps: [open('trip/2', 'Open the trip to Dammam', 'افتح رحلة الدمام'), click('Add a seat', 'زد مقعد'), seats(2), ['Leave the app for 3 seconds and come back', 'اطلع من التطبيق 3 ثواني وارجع', () => ({ kind: 'background', seconds: 3 })], seats(2), money('Total', 'الإجمالي', 160)],
    bugs: ['resume-resets-seats'],
  },
  {
    id: 'link-opens-trip',
    title: ['A link opens the trip it names', 'الرابط يفتح الرحلة اللي فيه'],
    skill: 'deep-links',
    start: 'bookings',
    steps: [open('bookings', 'Open my trips', 'افتح حجوزاتي'), see('No bookings yet', 'ما فيه حجوزات'), open('trip/9', 'Open the link of trip 9', 'افتح رابط الرحلة 9'), see('Add a seat', 'زد مقعد'), see('Yanbu to Umluj', 'ينبع إلى أملج'), money('Price', 'السعر', 45)],
    bugs: ['link-opens-list'],
  },
  {
    id: 'book-offline',
    title: ['Booking without a network is saved, not confirmed', 'الحجز بدون شبكة ينحفظ وما يقول تم التأكيد'],
    skill: 'offline',
    start: 'trip/1',
    steps: [open('trip/1', 'Open the trip to Jeddah', 'افتح رحلة جدة'), network(false), click('Book', 'احجز'), notSee('Booking confirmed', 'تم تأكيد الحجز'), see('You are offline', 'أنت غير متصل')],
    bugs: ['offline-says-confirmed'],
  },
  {
    id: 'offline-then-online',
    title: ['A booking made offline is sent when the network is back', 'الحجز بدون شبكة ينرسل لما ترجع الشبكة'],
    skill: 'offline',
    start: 'trip/1',
    steps: [open('trip/1', 'Open the trip to Jeddah', 'افتح رحلة جدة'), network(false), click('Book', 'احجز'), click('My trips', 'حجوزاتي'), see('Waiting to be sent', 'بانتظار الإرسال'), network(true), see('Confirmed', 'مؤكد'), notSee('Waiting to be sent', 'بانتظار الإرسال')],
    bugs: [],
  },
  {
    id: 'wrong-password',
    title: ['A wrong password is refused', 'كلمة المرور الغلط تنرفض'],
    skill: 'secrets',
    start: 'login',
    steps: [open('login', 'Open the sign-in page', 'افتح صفحة الدخول'), fill('User name', 'اسم المستخدم', 'sara', 'sara'), secret(WRONG), back, click('Continue', 'متابعة'), see('Wrong user name or password', 'اسم المستخدم أو كلمة المرور غير صحيحة')],
    bugs: ['wrong-password-accepted'],
  },
  {
    id: 'shown-password',
    title: ['Signing in works, and a password the app shows is still hidden in the evidence', 'الدخول يشتغل، وكلمة المرور اللي يعرضها التطبيق تبقى مخفية في الأدلة'],
    skill: 'secrets',
    start: 'login',
    steps: [open('login', 'Open the sign-in page', 'افتح صفحة الدخول'), fill('User name', 'اسم المستخدم', 'sara', 'sara'), secret(RIGHT), back, click('Show password', 'أظهر كلمة المرور'), click('Continue', 'متابعة'), see('Welcome, Sara', 'مرحباً سارة')],
    bugs: [],
  },
];

export type Purpose = 'correct' | 'bug' | 'rule';

export interface PlannedRun {
  key: string;
  test: TestCase;
  skill: Skill | 'rules';
  purpose: Purpose;
  bug?: string;
  expected: Result;
  /** For a rule: the exact reason the verdict must give. */
  reason?: string;
  /** Break the tool on purpose before this step. */
  breakAt?: string;
}

function build(scenario: Pick<Scenario, 'id' | 'title' | 'start' | 'steps'>, locale: Locale, bug: string): TestCase {
  const say = (en: string, ar: string): string => (locale === 'ar' ? ar : en);
  const query = `?lang=${locale}&bugs=${bug}`;
  const steps = scenario.steps.map(([en, ar, make], i) => {
    const draft = make(say, locale);
    if (draft.kind === 'open' && draft.path.startsWith('rihla://')) draft.path += query;
    return { ...draft, id: `s${i + 1}`, source: say(en, ar) } as Step;
  });
  return {
    id: `${scenario.id}-${locale}`,
    title: say(...scenario.title),
    locale,
    appId: APP.id,
    startPath: scenario.start.includes('/demo/') ? scenario.start.slice(1) : `rihla://app/${scenario.start}${query}`,
    source: steps.map((step) => step.source).join('\n'),
    steps,
  };
}

const ONLY_ARABIC = ['arabic-shows-english', 'arabic-not-mirrored'];

/** Not about the app: these show that the verdict rules hold on Android as well. */
const RULES: Array<{ scenario: Pick<Scenario, 'id' | 'title' | 'start' | 'steps'>; expected: Result; reason: string; breakAt?: string; bug?: string }> = [
  {
    scenario: { id: 'rule-missing-control', title: ['A control that is not there is never replaced by another', 'زر غير موجود ما ينستبدل بزر ثاني'], start: 'trip/1', steps: [open('trip/1', 'Open the trip to Jeddah', 'افتح رحلة جدة'), click('Book now', 'احجز الآن'), see('Booking confirmed', 'تم تأكيد الحجز')] },
    expected: 'blocked',
    reason: 'element-not-found',
  },
  {
    scenario: { id: 'rule-no-checks', title: ['A test that checks nothing never passes', 'اختبار ما يتحقق من شيء ما ينجح'], start: 'trip/1', steps: [open('trip/1', 'Open the trip to Jeddah', 'افتح رحلة جدة'), click('Book', 'احجز')] },
    expected: 'inconclusive',
    reason: 'no-checks',
  },
  {
    scenario: { id: 'rule-web-test', title: ['A test of a website is reported as unsupported on Android', 'اختبار موقع ويب ينكتب إنه غير مدعوم على أندرويد'], start: '/demo/shop/?lang=en#/login', steps: [['Open the login page of the shop website', 'افتح صفحة دخول موقع المتجر', () => ({ kind: 'open', pageId: 'login', path: 'demo/shop/?lang=en#/login' })], see('Login', 'تسجيل الدخول')] },
    expected: 'blocked',
    reason: 'step-unsupported',
  },
  {
    scenario: { id: 'rule-broken-tool', title: ['When the test tool breaks, the app is not blamed', 'إذا خربت أداة الاختبار ما ينلام التطبيق'], start: 'trip/1', steps: [open('trip/1', 'Open the trip to Jeddah', 'افتح رحلة جدة'), click('Add a seat', 'زد مقعد'), seats(2)] },
    expected: 'blocked',
    reason: 'driver-error',
    breakAt: 's2',
  },
  {
    scenario: { id: 'rule-app-crashes', title: ['When the app crashes, "not visible" is not a pass', 'إذا انهار التطبيق، "غير ظاهر" ما ينحسب نجاح'], start: 'trip/1', steps: [open('trip/1', 'Open the trip to Jeddah', 'افتح رحلة جدة'), click('Book', 'احجز'), notSee('No bookings yet', 'ما فيه حجوزات')] },
    expected: 'inconclusive',
    reason: 'app-not-in-front',
    bug: 'crash-on-book',
  },
];

export function plan(): PlannedRun[] {
  const out: PlannedRun[] = [];
  for (const locale of ['ar', 'en'] as const) {
    for (const scenario of SCENARIOS) {
      const test = build(scenario, locale, 'none');
      out.push({ key: test.id, test, skill: scenario.skill, purpose: 'correct', expected: 'passed' });
      for (const bug of scenario.bugs) {
        if (locale === 'en' && ONLY_ARABIC.includes(bug)) continue;
        out.push({ key: `${test.id}+${bug}`, test: build(scenario, locale, bug), skill: scenario.skill, purpose: 'bug', bug, expected: 'failed' });
      }
    }
    for (const { scenario, expected, reason, breakAt, bug } of RULES) {
      const test = build(scenario, locale, bug ?? 'none');
      out.push({ key: test.id, test, skill: 'rules', purpose: 'rule', expected, reason, ...(breakAt ? { breakAt } : {}) });
    }
  }
  return out;
}

/** The secrets of the whole suite, for the last look over everything that is kept. */
export const SECRETS = [RIGHT, WRONG];
