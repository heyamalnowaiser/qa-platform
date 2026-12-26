import type { Locale, Result } from '@qa/core';
import { noteText, resultLabel, t, type StringKey } from './i18n';
import { h } from './ui';

/** The Android page and the iOS page: recorded runs of a small demo app on an emulator or simulator in the cloud. Nothing here runs in the browser. */
export type PhoneKind = 'android' | 'ios';

type Pair = readonly [en: string, ar: string];
interface Share {
  met: number;
  of: number;
  kinds: number;
}
interface PhoneTest {
  key: string;
  locale: Locale;
  title: string;
  skill: string;
  purpose: 'correct' | 'bug' | 'rule';
  bug?: string;
  expected: Result;
  videoLeftOut?: boolean;
  results: string[];
  met: number;
  detail?: string;
}
interface PhoneResults {
  recordedAt: string;
  commit: string;
  runUrl: string;
  device: Record<string, string>;
  measures: Record<'correct' | 'bugs' | 'rules' | 'code' | 'codeBugs', Share>;
  rounds: Array<{ round: number; jobs: number; met: number; of: number; minutes: number; restarts: string[] }>;
  unexpected: Array<{ round: number; kind: 'test' | 'code' | 'job'; key: string; title?: string; expected?: string; result?: string; reason?: string; failedStep?: string; said?: string; detail?: string }>;
  tests: PhoneTest[];
  code: Array<{ key: string; bug?: string; expected: string; results: string[]; met: number }>;
}
interface PhoneStep {
  id: string;
  source: string;
  status: string;
  note: { code: string; params: Record<string, string> };
  ms: number;
  structure: string;
  shot?: string;
  pictureLeftOut?: boolean;
}
interface PhoneDetail {
  tries: Array<{ number: number; result: Result; reason: string; steps: PhoneStep[] }>;
  log: string;
  video?: string;
  videoLeftOut?: boolean;
  code?: string;
}

const SAFE_PATH = /^r\d{1,2}\/(?:shots|video|runs)\/[\w+-]+\.(?:webp|mp4|json)$/;
const SAFE_RUN = /^https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/actions\/runs\/\d+$/;
const REPO = 'https://github.com/heyamalnowaiser/qa-platform';

const SKILL: Record<string, Pair> = {
  taps: ['Taps', 'الضغط'],
  gestures: ['Gestures: long press, swipe, scroll', 'الحركات: ضغط مطوّل، سحب، تمرير'],
  keyboard: ['Keyboard', 'لوحة المفاتيح'],
  rotation: ['Turning the phone', 'تدوير الجوال'],
  background: ['Leaving the app and coming back', 'الخروج من التطبيق والرجوع'],
  'deep-links': ['Links that open a page inside the app', 'روابط تفتح صفحة داخل التطبيق'],
  offline: ['No network', 'بدون شبكة'],
  'arabic-rtl': ['Arabic, right to left', 'العربي من اليمين لليسار'],
  secrets: ['Signing in, with a hidden password', 'الدخول، مع إخفاء كلمة المرور'],
  rules: ['The verdict rules, not the app', 'قواعد الحكم، مو التطبيق'],
};
const BUG: Record<string, Pair> = {
  'total-ignores-seats': ['the total ignores the number of seats', 'الإجمالي يتجاهل عدد المقاعد'],
  'wrong-password-accepted': ['any password is accepted', 'أي كلمة مرور تنقبل'],
  'offline-says-confirmed': ['says "confirmed" without a network', 'يقول "تم التأكيد" بدون شبكة'],
  'rotate-loses-name': ['turning the phone loses the typed name', 'تدوير الجوال يضيّع الاسم المكتوب'],
  'resume-resets-seats': ['coming back resets the seats', 'الرجوع للتطبيق يصفّر المقاعد'],
  'link-opens-list': ['the link opens the list, not the trip', 'الرابط يفتح القائمة بدل الرحلة'],
  'search-key-ignored': ['the Search key does nothing', 'زر البحث ما يسوي شيء'],
  'long-press-silent': ['the long press does nothing', 'الضغط المطوّل ما يسوي شيء'],
  'swipe-cancels-other': ['the swipe cancels another booking', 'السحب يلغي حجز ثاني'],
  'list-cut-short': ['the last trips are missing', 'آخر الرحلات ناقصة'],
  'arabic-not-mirrored': ['the Arabic screen is not mirrored', 'الشاشة العربية مو معكوسة'],
  'arabic-shows-english': ['an English message in the Arabic app', 'رسالة إنجليزية في التطبيق العربي'],
};
const MEASURES: Array<[keyof PhoneResults['measures'], StringKey]> = [
  ['correct', 'anCorrect'],
  ['bugs', 'anBugs'],
  ['rules', 'anRules'],
  ['code', 'anCode'],
  ['codeBugs', 'anCodeBugs'],
];
/** What the two pages say differently. */
interface Say {
  title: StringKey;
  intro: StringKey;
  recorded: StringKey;
  empty: StringKey;
  device: StringKey;
  stabilityIntro: StringKey;
  rules: StringKey;
  limits: readonly StringKey[];
}
const SAY: Record<PhoneKind, Say> = {
  android: { title: 'anTitle', intro: 'anIntro', recorded: 'anRecorded', empty: 'anEmpty', device: 'anDeviceValue', stabilityIntro: 'anStabilityIntro', rules: 'anRules', limits: ['anLimit1', 'anLimit2', 'anLimit3', 'anLimit4', 'anLimit5', 'anLimit6'] },
  ios: { title: 'ioTitle', intro: 'ioIntro', recorded: 'ioRecorded', empty: 'ioEmpty', device: 'ioDeviceValue', stabilityIntro: 'ioStabilityIntro', rules: 'ioRules', limits: ['ioLimit1', 'ioLimit2', 'anLimit3', 'ioLimit4', 'ioLimit5', 'anLimit5', 'ioLimit6'] },
};

function isResults(value: unknown): value is PhoneResults {
  const v = value as Partial<PhoneResults> | null;
  return typeof v === 'object' && v !== null && typeof v.recordedAt === 'string' && typeof v.commit === 'string' && typeof v.measures === 'object' && Array.isArray(v.tests) && Array.isArray(v.rounds) && Array.isArray(v.unexpected);
}
const isResult = (value: string): value is Result => ['passed', 'failed', 'inconclusive', 'blocked'].includes(value);

async function load(url: string): Promise<unknown> {
  const response = await fetch(url, { cache: 'no-store' });
  if (!response.ok || !(response.headers.get('content-type') ?? '').includes('json')) return null;
  return (await response.json()) as unknown;
}

export function phonePage(locale: Locale, base: string, phone: PhoneKind): HTMLElement {
  const say = SAY[phone];
  const tr = (key: StringKey, params?: Record<string, string | number>): string => t(locale, key, params);
  const at = locale === 'ar' ? 1 : 0;
  const pill = (result: string): HTMLElement => h('span', { class: `pill ${isResult(result) ? result : 'inconclusive'}` }, isResult(result) ? resultLabel(locale, result) : result === 'broken' ? tr('anBroken') : result);
  const table = (id: string, label: string, head: string[], rows: HTMLElement[]): HTMLElement =>
    h('div', { class: 'table-wrap', tabindex: '0', role: 'region', 'aria-label': label }, h('table', { 'data-testid': id }, h('thead', {}, h('tr', {}, ...head.map((text) => h('th', { scope: 'col' }, text)))), h('tbody', {}, ...rows)));
  const fold = (title: string, text: string, id: string): HTMLElement => h('details', {}, h('summary', {}, title), h('pre', { class: 'android-text', dir: 'ltr', tabindex: '0', 'data-testid': id }, text));

  const evidence = (test: Pick<PhoneTest, 'locale' | 'title'>, data: PhoneDetail): HTMLElement => {
    const box = h('div', { class: 'android-evidence', 'data-testid': `${phone}-evidence` });
    for (const attempt of data.tries) {
      if (data.tries.length > 1) box.append(h('p', {}, h('strong', {}, tr('anAttempt', { n: attempt.number })), ' ', pill(attempt.result)));
      const steps = h('ol', { class: 'android-steps' });
      for (const step of attempt.steps) {
        const good = step.status === 'ok';
        const item = h('li', {}, h('p', { lang: test.locale, dir: 'auto' }, step.source), h('p', { class: good ? 'muted' : 'android-problem', dir: 'auto' }, noteText(locale, step.note)));
        if (step.shot && SAFE_PATH.test(step.shot)) item.append(h('a', { href: `${base}${phone}/${step.shot}` }, h('img', { src: `${base}${phone}/${step.shot}`, alt: tr('anShotAlt', { step: step.source }), loading: 'lazy', class: 'android-shot' })));
        else if (step.pictureLeftOut) item.append(h('p', { class: 'honest' }, tr('anPictureLeftOut')));
        // Arabic names are set apart, so that they do not reorder the numbers beside them.
        item.append(fold(tr('anStructure'), step.structure.replace(/"([^"\n]*)"/g, '"\u2068$1\u2069"'), `${phone}-structure`));
        steps.append(item);
      }
      box.append(steps);
    }
    if (data.video && SAFE_PATH.test(data.video)) box.append(h('h4', {}, tr('anVideo')), h('video', { src: `${base}${phone}/${data.video}`, controls: true, muted: true, playsinline: true, preload: 'none', class: 'android-shot', 'aria-label': tr('anVideo') }));
    else if (data.videoLeftOut) box.append(h('p', { class: 'honest', 'data-testid': `${phone}-no-video` }, tr('anVideoLeftOut')));
    box.append(fold(tr('anLog'), data.log.trim() || '-', `${phone}-log`));
    if (data.code) box.append(fold(tr('anScript'), data.code, `${phone}-code`));
    return box;
  };

  /** A recorded run that opens in place; its evidence is only fetched then. */
  const recorded = (test: Pick<PhoneTest, 'locale' | 'title' | 'detail'>, heading: Array<Node | string>): HTMLElement => {
    if (!test.detail || !SAFE_PATH.test(test.detail)) return h('p', {}, ...heading);
    const path = test.detail;
    const slot = h('div', {}, h('p', { class: 'state' }, tr('anLoading')));
    const details = h('details', { class: 'android-run' }, h('summary', {}, ...heading), slot);
    details.addEventListener('toggle', () => {
      if (!details.open || details.dataset['loaded']) return;
      details.dataset['loaded'] = 'yes';
      load(`${base}${phone}/${path}`)
        .then((data) => {
          if (typeof data !== 'object' || data === null || !Array.isArray((data as PhoneDetail).tries)) throw new Error('unexpected shape');
          slot.replaceChildren(evidence(test, data as PhoneDetail));
        })
        .catch(() => {
          delete details.dataset['loaded'];
          slot.replaceChildren(h('p', { class: 'state error', role: 'alert' }, tr('runsError')));
        });
    });
    return details;
  };

  const render = (data: PhoneResults): HTMLElement => {
    const date = new Date(data.recordedAt);
    const when = `${new Intl.DateTimeFormat(locale === 'ar' ? 'ar-SA-u-ca-gregory-nu-latn' : 'en-GB', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC' }).format(date)} UTC`;
    const commit = /^[0-9a-f]{40}$/.test(data.commit) ? h('a', { href: `${REPO}/commit/${data.commit}`, rel: 'noopener', 'data-testid': `${phone}-commit` }, data.commit.slice(0, 7)) : data.commit;
    const box = h('div', { class: 'runs' });
    const total = data.rounds.reduce((n, r) => n + r.of, 0);
    const steady = data.rounds.reduce((n, r) => n + r.met, 0);
    box.append(
      h(
        'dl',
        { class: 'meta' },
        h('div', {}, h('dt', {}, tr('runsDate')), h('dd', { 'data-testid': `${phone}-date` }, when)),
        h('div', {}, h('dt', {}, tr('runsCommit')), h('dd', {}, commit)),
        h('div', {}, h('dt', {}, tr('anDevice')), h('dd', {}, tr(say.device, data.device))),
        SAFE_RUN.test(data.runUrl) && h('div', {}, h('dt', {}, tr('anSource')), h('dd', {}, h('a', { href: data.runUrl, rel: 'noopener' }, tr('runsLink')))),
      ),
      h('p', { class: 'totals', 'data-testid': `${phone}-summary` }, tr('anSummary', { met: steady, of: total, rounds: data.rounds.length })),
      table(
        `${phone}-measures`,
        tr('anResults'),
        [tr('qMeasure'), tr('anAsExpected'), tr('qSample')],
        MEASURES.map(([key, label]) => {
          const m = data.measures[key];
          return h('tr', { 'data-measure': key }, h('td', {}, tr(key === 'rules' ? say.rules : label)), h('td', {}, h('strong', {}, `${Math.floor((m.met / Math.max(1, m.of)) * 1000) / 10}%`), ' ', h('span', { class: `pill ${m.met === m.of ? 'passed' : 'failed'}` }, tr('anOf', { met: m.met, of: m.of }))), h('td', {}, tr('anSample', { kinds: m.kinds, rounds: data.rounds.length })));
        }),
      ),
    );

    box.append(h('h2', {}, tr('anStability')), h('p', {}, tr(say.stabilityIntro)));
    box.append(table(`${phone}-rounds`, tr('anStability'), [tr('anRound'), tr('anAsExpected'), tr('anMinutes'), tr('anRestarts')], data.rounds.map((r) => h('tr', {}, h('td', {}, String(r.round)), h('td', {}, h('span', { class: `pill ${r.met === r.of && r.jobs === 2 ? 'passed' : 'failed'}` }, tr('anOf', { met: r.met, of: r.of }))), h('td', {}, String(r.minutes)), h('td', {}, String(r.restarts.length))))));
    box.append(h('h3', {}, tr('anUnexpected')));
    if (data.unexpected.length === 0) box.append(h('p', { 'data-testid': `${phone}-unexpected` }, tr('anUnexpectedNone')));
    else {
      const list = h('ul', { class: 'android-list', 'data-testid': `${phone}-unexpected` });
      for (const one of data.unexpected) {
        const heading: Array<Node | string> = [h('span', { class: 'tag' }, tr('anRoundN', { n: one.round })), h('bdi', {}, one.title ?? one.key), ' '];
        if (one.kind === 'code') heading.push(h('span', { class: 'tag' }, tr('anScriptTag')));
        if (one.result) heading.push(pill(one.result));
        const bug = one.key.split('+')[1];
        if (bug && one.kind !== 'job') heading.push(h('span', { class: 'android-kind' }, tr('anWithBug', { bug: BUG[bug]?.[at] ?? bug })));
        const item = h('li', {}, recorded({ locale: one.key.includes('-ar') ? 'ar' : 'en', title: one.title ?? one.key, ...(one.detail ? { detail: one.detail } : {}) }, heading));
        if (one.failedStep) item.append(h('p', { class: 'muted', dir: 'auto' }, one.failedStep));
        if (one.said) item.append(h('p', { class: 'muted', dir: 'ltr' }, one.said));
        list.append(item);
      }
      box.append(list);
    }

    box.append(h('h2', {}, tr('anTests')), h('p', {}, tr('anTestsIntro')));
    for (const [skill, name] of Object.entries(SKILL)) {
      const mine = data.tests.filter((test) => test.skill === skill);
      if (mine.length === 0) continue;
      const list = h('ul', { class: 'android-list' });
      // The language of the page first; both are always shown.
      for (const test of mine.sort((a, b) => Number(b.locale === locale) - Number(a.locale === locale))) {
        const kind = test.purpose === 'bug' ? tr('anWithBug', { bug: BUG[test.bug ?? '']?.[at] ?? test.bug ?? '' }) : test.purpose === 'rule' ? tr('anRule') : tr('anCorrectApp');
        const heading = [h('span', { class: 'tag' }, tr(test.locale === 'ar' ? 'anArabic' : 'anEnglish')), h('bdi', { lang: test.locale }, test.title), ' ', pill(test.results[0] ?? ''), h('span', { class: 'android-kind' }, `${kind} · ${tr('anTimes', { met: test.met, of: test.results.length })}`)];
        list.append(h('li', { 'data-run': test.key }, recorded(test, heading)));
      }
      box.append(h('h3', {}, name[at]), list);
    }

    const limits = h('ul', { class: 'mini-steps', 'data-testid': `${phone}-limits` });
    for (const key of say.limits) limits.append(h('li', {}, tr(key)));
    box.append(h('h2', {}, tr('anLimits')), limits);
    return box;
  };

  const slot = h('div', { 'aria-live': 'polite' }, h('p', { class: 'state' }, tr('anLoading')));
  load(`${base}${phone}/results.json`)
    .then((data) => {
      if (data === null) slot.replaceChildren(h('p', { class: 'state', 'data-testid': `${phone}-empty` }, tr(say.empty)));
      else if (isResults(data)) slot.replaceChildren(render(data));
      else throw new Error('unexpected shape');
    })
    .catch(() => slot.replaceChildren(h('p', { class: 'state error', role: 'alert' }, tr('runsError'))));
  return h('section', { class: 'page wide', 'aria-labelledby': 'phone-title' }, h('h1', { id: 'phone-title' }, tr(say.title)), h('p', { class: 'lead' }, tr(say.intro)), h('p', { class: 'honest', 'data-testid': `${phone}-recorded` }, tr(say.recorded)), slot);
}
