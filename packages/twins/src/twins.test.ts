import type { Step, StepObservation, TestCase } from '@qa/core';
import { stepsMark } from '@qa/proof';
import { describe, expect, it } from 'vitest';
import { comparePages, languageOf, otherAddress, pairPages, parseTwins, tryTwins, twinState, type Site, type TwinNode, type TwinPage, type TwinReport } from './index';

describe('the address in the other language', () => {
  it.each<[string, 'en' | 'ar', string | null]>([
    ['demo/shop/?lang=en#/cart', 'en', 'demo/shop/?lang=ar#/cart'],
    ['?bugs=none&lang=ar', 'ar', '?bugs=none&lang=en'],
    ['en/about?x=1', 'en', 'ar/about?x=1'],
    ['/en-US/about', 'en', '/ar/about'],
    ['shop/ar/list#top', 'ar', 'shop/en/list#top'],
    ['about', 'en', null],
    ['items/arrow?sort=en', 'en', null],
    ['?lang=fr', 'en', null],
    ['', 'en', null],
  ])('%s', (path, from, other) => expect(otherAddress(path, from, from === 'en' ? 'ar' : 'en')).toBe(other));
});

/* ---------- Pages made by hand ---------- */

type Rest = Partial<Pick<TwinNode, 'mark' | 'name' | 'cut' | 'keep' | 'words' | 'box'>>;
type Made = [tag: string, text: string, rest?: Rest, ...kids: Made[]];
const node = ([tag, text, rest = {}, ...kids]: Made, path = ''): TwinNode => {
  const inside = kids.map((kid, i) => node(kid, path === '' ? String(i) : `${path}/${i}`));
  return { path, tag, mark: '', text, whole: [text, ...inside.map((one) => one.whole)].filter(Boolean).join(' '), ...rest, kids: inside };
};
const page = (dir: 'ltr' | 'rtl', ...kids: Made[]): TwinPage => ({ url: '/', title: dir === 'ltr' ? 'Nawa shop' : 'متجر Nawa', lang: dir === 'ltr' ? 'en' : 'ar', dir, body: node(['body', '', {}, ...kids]) });
const kinds = (en: TwinPage, ar: TwinPage, typed: string[] = []): string[] => comparePages(en, ar, 'en', 'ar', typed).differences.map((one) => `${one.kind} ${one.in} ${one.text}`);

describe('pairing two pages', () => {
  it('finds the one that is missing between others of the same kind, by the numbers they hold', () => {
    const row = (name: string, price: string): Made => ['li', '', {}, ['b', name], ['i', price]];
    const out = pairPages(page('ltr', row('Coffee', '45'), row('Dates', '60'), row('Saffron', '120')).body, page('rtl', row('قهوة', '٤٥'), row('زعفران', '120')).body);
    expect(out.onlyFirst.map((one) => one.whole)).toEqual(['Dates 60']);
    expect(out.pairs.get('2/0')?.text).toBe('زعفران');
    expect(out.onlySecond).toEqual([]);
  });
  it('keeps the rest in step when something is added in front', () => {
    const out = pairPages(page('ltr', ['h1', 'Cart'], ['p', 'Empty']).body, page('rtl', ['p', 'تنبيه', { mark: '.msg' }], ['h1', 'السلة'], ['p', 'فارغة']).body);
    expect(out.onlySecond.map((one) => one.text)).toEqual(['تنبيه']);
    expect(out.pairs.get('1')?.text).toBe('فارغة');
  });
});

describe('what differs', () => {
  it('is nothing when the page is the same in other words, mirrored', () => {
    expect(kinds(page('ltr', ['h1', 'Your cart', { words: 'left' }], ['p', 'SAVE10'], ['a', 'me@shop.test'], ['b', '45 SAR']), page('rtl', ['h1', 'سلتك', { words: 'right' }], ['p', 'SAVE10'], ['a', 'me@shop.test'], ['b', '45 ريال']))).toEqual([]);
  });
  it('is a text in the wrong language, but not a brand, a language name, what was typed, or what the page marks as foreign', () => {
    expect(kinds(page('ltr', ['p', 'Order now']), page('rtl', ['p', 'Order now']))).toEqual(['untranslated ar Order now']);
    expect(kinds(page('ltr', ['p', 'اطلب الآن']), page('rtl', ['p', 'اطلب الآن']))).toEqual(['untranslated en اطلب الآن']);
    expect(kinds(page('ltr', ['p', 'Nawa'], ['a', 'العربية'], ['p', 'Sara Ahmed'], ['p', 'Bonjour', { keep: true }]), page('rtl', ['p', 'Nawa'], ['a', 'English'], ['p', 'Sara Ahmed'], ['p', 'Bonjour', { keep: true }]), ['Sara Ahmed'])).toEqual([]);
  });
  it('is something that is missing, on either side', () => {
    expect(kinds(page('ltr', ['h1', 'Cart'], ['button', 'Pay']), page('rtl', ['h1', 'السلة']))).toEqual(['missing ar Pay']);
    expect(kinds(page('ltr', ['h1', 'Cart']), page('rtl', ['h1', 'السلة'], ['button', 'ادفع']))).toEqual(['missing en ادفع']);
  });
  it('is a text that is cut in one language only', () => {
    expect(kinds(page('ltr', ['p', 'Discount', { cut: true }]), page('rtl', ['p', 'خصم']))).toEqual(['cut en Discount']);
    expect(kinds(page('ltr', ['p', 'Discount', { cut: true }]), page('rtl', ['p', 'خصم', { cut: true }]))).toEqual([]);
  });
  it('is a side that did not change, in the language whose direction says otherwise', () => {
    expect(kinds(page('ltr', ['p', 'Hello', { words: 'left' }]), page('rtl', ['p', 'أهلاً', { words: 'left' }]))).toEqual(['not-mirrored ar أهلاً']);
    expect(kinds(page('ltr', ['p', 'Hello', { words: 'right' }]), page('rtl', ['p', 'أهلاً', { words: 'right' }]))).toEqual(['not-mirrored en Hello']);
  });
  it('is a row that stayed as it was: said once, and the price at its end does not blame the other language', () => {
    const row = (label: string, price: string, first: 'left' | 'right'): Made => ['div', '', {}, ['span', label, { box: first }], ['span', price, { box: first === 'left' ? 'right' : 'left' }]];
    expect(kinds(page('ltr', row('Total', '45 SAR', 'left')), page('rtl', row('المجموع', '45 ريال', 'left')))).toEqual(['not-mirrored ar المجموع 45 ريال']);
    expect(kinds(page('ltr', row('Total', '45 SAR', 'right')), page('rtl', row('المجموع', '45 ريال', 'right')))).toEqual(['not-mirrored en Total 45 SAR']);
    expect(kinds(page('ltr', row('Total', '45 SAR', 'left')), page('rtl', row('المجموع', '45 ريال', 'right')))).toEqual([]);
  });
  it('is the direction of the whole page, said once and not for every line', () => {
    expect(kinds(page('ltr', ['p', 'Hello', { words: 'left' }]), { ...page('rtl', ['p', 'أهلاً', { words: 'left' }]), dir: 'ltr' })).toEqual(['direction ar ltr']);
  });
  it('knows the language of a page by its words', () => {
    expect([languageOf(page('ltr', ['p', 'Hello'])), languageOf(page('rtl', ['p', 'أهلاً'])), languageOf(page('ltr', ['p', '45']))]).toEqual(['en', 'ar', null]);
  });
});

/* ---------- The whole run, on an engine made by hand ---------- */

const test: TestCase = {
  id: 't', title: 'T', locale: 'en', appId: 'x', startPath: 'en/', source: '',
  steps: [{ id: 's1', kind: 'click', source: '', target: { name: 'Add' } }, { id: 's2', kind: 'expectVisible', source: '', text: 'Added' }, { id: 's3', kind: 'expectHidden', source: '', text: 'Sorry' }],
} as unknown as TestCase;
interface Made2 { en: Made[]; ar: Made[]; enAfter: Made[]; arAfter: Made[] }
const engine = (pages: Made2, changes: Partial<Site> = {}): { site: Site; asked: string[] } => {
  let locale: 'en' | 'ar' = 'en';
  let pressed = false;
  const asked: string[] = [];
  const now = (): TwinPage => page(locale === 'en' ? 'ltr' : 'rtl', ...(locale === 'en' ? (pressed ? pages.enAfter : pages.en) : pressed ? pages.arAfter : pages.ar));
  const all = (one: TwinNode): TwinNode[] => [one, ...one.kids.flatMap(all)];
  const find = (step: Step): string | null => (step.kind === 'click' ? all(now().body).find((one) => one.name === step.target.name) : step.kind === 'expectVisible' ? all(now().body).find((one) => one.text === step.text) : undefined)?.path ?? null;
  const site = {
    kind: 'in-page',
    reset: (path: string) => { asked.push(path); locale = path.startsWith('ar') ? 'ar' : 'en'; pressed = false; return Promise.resolve(); },
    perform: (step: Step): Promise<StepObservation> => {
      if (step.kind === 'click') { asked.push(`press ${step.target.name}`); if (find(step) === null) return Promise.resolve({ status: 'not-found', note: { code: 'clickable-not-found', params: { name: step.target.name } } }); pressed = true; }
      if (step.kind === 'expectVisible' && find(step) === null) return Promise.resolve({ status: 'check-failed', note: { code: 'text-not-seen', params: { text: step.text } } });
      return Promise.resolve({ status: 'ok', note: { code: 'text-seen', params: {} } });
    },
    capture: () => Promise.resolve({ takenAt: 1, url: '/', title: '', visibleText: '' }),
    twin: () => Promise.resolve(now()),
    twinOf: (step: Step) => Promise.resolve(find(step)),
    otherPage: () => Promise.resolve(null),
    ...changes,
  } as unknown as Site;
  return { site, asked };
};
const timing = { waitMs: 20, pollMs: 5 };
const pages: Made2 = { en: [['button', 'Add', { name: 'Add' }]], ar: [['button', 'أضف', { name: 'أضف' }]], enAfter: [['p', 'Added'], ['button', 'Add', { name: 'Add' }]], arAfter: [['p', 'تمت الإضافة'], ['button', 'أضف', { name: 'أضف' }]] };

describe('a twin run', () => {
  it('presses the same thing by its other name, and says "the same" when nothing differs', async () => {
    const { site, asked } = engine(pages);
    const report = await tryTwins(test, site, { timing, now: () => 7 });
    expect(asked).toEqual(['en/', 'press Add', 'ar/', 'ar/', 'press أضف']);
    expect(report).toMatchObject({ at: 7, from: 'en', to: 'ar', first: { result: 'passed' }, twin: { result: 'passed' }, differences: [], open: [{ stepId: 's3', why: 'absence' }] });
    expect(twinState(report as TwinReport, test)).toBe('same');
  });
  it('says another result, and what is missing, when the message never comes', async () => {
    const report = await tryTwins(test, engine({ ...pages, arAfter: pages.ar }).site, { timing });
    expect(report?.differences.map((one) => [one.kind, one.in, one.stepId])).toEqual([['verdict', 'ar', 's2'], ['missing', 'ar', 's1']]);
    expect(report?.twin?.result).toBe('failed');
  });
  it('does not press when two things have the same name there', async () => {
    const twice = (list: Made[]): Made[] => [['a', 'أضف', { name: 'أضف' }], ...list];
    const { site, asked } = engine({ ...pages, en: [['a', 'More', { name: 'More' }], ...pages.en], enAfter: [['a', 'More', { name: 'More' }], ...pages.enAfter], ar: twice(pages.ar), arAfter: twice(pages.arAfter) });
    const report = await tryTwins(test, site, { timing });
    expect(asked).not.toContain('press أضف');
    expect(report?.differences).toEqual([]);
    expect(twinState(report as TwinReport, test)).toBe('part');
    expect(report?.open).toEqual([{ stepId: 's1', why: 'same-name' }, { stepId: 's2', why: 'never-reached' }, { stepId: 's3', why: 'never-reached' }]);
  });
  it('counts what was seen only once, and does not call it a difference', async () => {
    let looks = 0;
    const { site } = engine(pages);
    const twin = site.twin.bind(site);
    site.twin = async () => { const now = await twin(); return now.dir === 'rtl' && ++looks <= 2 ? { ...now, body: node(['body', '', {}, ...pages.ar, ['p', 'عرض اليوم']]) } : now; };
    const report = await tryTwins(test, site, { timing });
    expect(report).toMatchObject({ differences: [], unsure: 1 });
  });
  it.each<[string, Partial<TestCase>, Partial<Site>, string]>([
    ['the address does not say the language', { startPath: 'home' }, {}, 'no-address'],
    ['the test does not pass by itself', { steps: [{ id: 's2', kind: 'expectVisible', source: '', text: 'Nope' } as Step] }, {}, 'not-passing'],
    ['a press was held back', {}, { heldBack: () => true }, 'held'],
    ['there is nothing to do', { steps: [] }, {}, 'no-steps'],
  ])('compares nothing, and says so, when %s', async (_name, more, changes, why) => {
    const report = await tryTwins({ ...test, ...more }, engine(pages, changes).site, { timing });
    expect(report).toMatchObject({ why, differences: [] });
    expect(twinState(report as TwinReport, { ...test, ...more })).toBe('none');
  });
  it('sees that the other address shows the same language again', async () => {
    const { site } = engine(pages);
    site.twin = () => Promise.resolve(page('ltr', ['button', 'Add', { name: 'Add' }]));
    expect(await tryTwins(test, site, { timing })).toMatchObject({ why: 'same-language' });
  });
  it('keeps nothing when it was stopped', async () => expect(await tryTwins(test, engine(pages).site, { timing, stopped: () => true })).toBeNull());
});

describe('a kept report', () => {
  const report: TwinReport = { at: 1, steps: stepsMark(test), engine: 'in-page', from: 'en', to: 'ar', first: { result: 'passed', reason: 'all-checks-held' }, twin: { result: 'passed', reason: 'all-checks-held' }, differences: [{ kind: 'cut', in: 'ar', stepId: 's1', text: 'x', other: 'y', url: '/' }], unsure: 0, open: [{ stepId: 's3', why: 'absence' }], screens: 2, texts: 3 } as TwinReport;
  it('is read back as it was, and never as "the same" when a part cannot be read', () => {
    expect(parseTwins(JSON.parse(JSON.stringify(report)))).toEqual(report);
    expect(parseTwins({ ...report, differences: [{ kind: 'odd', in: 'ar', text: 'x' }] })).toBeNull();
    expect(parseTwins({ ...report, twin: undefined })).toBeNull();
    expect(parseTwins({ ...report, to: 'en' })).toBeNull();
  });
  it('is old when the steps changed', () => expect(twinState(report, { ...test, steps: test.steps.slice(1) })).toBe('old'));
});
