import type { Selection, Why } from '@qa/changes';
import type { Locale } from '@qa/core';
import { fill, pick, type Pair } from './words';

/** Which tests a code change can affect, in plain words: the same on the page, in the command line and over MCP. */

const DETAIL: Record<Extract<Why, { code: 'cannot-map' }>['detail'], Pair> = {
  shared: ['it is not the file of one page, so any page may use it', 'مو ملف صفحة وحدة، فممكن أي صفحة تستخدمه'],
  'no-page': ['no page that the tests were on belongs to it', 'ما فيه صفحة مرّت عليها الاختبارات تتبعه'],
  exports: ['the change is in a part that other files may use', 'التغيير في جزء ممكن تستخدمه ملفات ثانية'],
  binary: ['its content cannot be read', 'محتواه ما ينقرأ'],
};
const W = {
  title: ['What does a code change touch?', 'وش يتأثر بتغيير الكود؟'],
  chosen: ['Run these: {n} of {all}', 'شغّلي هذي: {n} من {all}'],
  skipped: ['Skipped: {n} of {all}', 'ما تحتاج تشغيل: {n} من {all}'],
  none: ['None.', 'ولا واحد.'],
  everything: ['All tests are chosen, because part of the change could not be tied to a page.', 'اخترت كل الاختبارات، لأن جزء من التغيير ما قدرت أربطه بصفحة.'],
  'cannot-map': ['{file}: {detail}', '{file}: {detail}'],
  'not-a-diff': ['This could not be read as a whole code difference, so nothing can be ruled out.', 'ما قدرت أقرأه كفرق كود كامل، فما أقدر أستبعد شي.'],
  page: ['It was on the page {route}, which {file} changes.', 'مرّ على الصفحة {route}، و{file} يغيّرها.'],
  word: ['It uses "{word}", which stands in the changed lines of {file}.', 'يستخدم "{word}"، وهذا موجود في السطور المتغيرة في {file}.'],
  'not-recorded': ['Its pages are not recorded: it has not passed yet with the steps it has now.', 'صفحاته مو مسجلة: ما نجح للحين بخطواته الحالية.'],
  'other-pages': ['The change is on pages it was not on.', 'التغيير في صفحات ما مرّ عليها.'],
  'nothing-runs': ['Nothing in the change is part of the running app.', 'التغيير ما فيه شي من التطبيق اللي يشتغل.'],
  limits: ['Decided from file names, the changed lines and the pages of the last passing run. The project itself is not read, so a page that quietly uses the file of another page can be missed. Run everything before a release.', 'القرار من أسماء الملفات والسطور المتغيرة وصفحات آخر تشغيل ناجح. المشروع نفسه ما ينقرأ، فممكن تفوت صفحة تستخدم ملف صفحة ثانية بدون ما يبان. شغّلي كل الاختبارات قبل الإطلاق.'],
} as const satisfies Record<string, Pair>;

export const changeSay = (locale: Locale, key: keyof typeof W, params: Record<string, string | number> = {}): string => fill(pick(W[key], locale), params);

export function whyChosen(locale: Locale, why: Why): string {
  if (why.code === 'cannot-map') return changeSay(locale, 'cannot-map', { file: why.file, detail: pick(DETAIL[why.detail], locale) });
  if (why.code === 'page') return changeSay(locale, 'page', { file: why.file, route: `/${why.route}` });
  if (why.code === 'word') return changeSay(locale, 'word', { file: why.file, word: why.word });
  return changeSay(locale, why.code);
}

export function changeLines(locale: Locale, selection: Selection): string[] {
  const all = selection.selected.length + selection.skipped.length;
  const none = (list: readonly unknown[]): string[] => (list.length === 0 ? [changeSay(locale, 'none')] : []);
  return [
    ...(selection.everything ? [changeSay(locale, 'everything')] : []),
    changeSay(locale, 'chosen', { n: selection.selected.length, all }),
    ...selection.selected.flatMap((one) => [`- ${one.id}: ${one.title}`, ...one.why.map((why) => `    ${whyChosen(locale, why)}`)]),
    ...none(selection.selected),
    changeSay(locale, 'skipped', { n: selection.skipped.length, all }),
    ...selection.skipped.flatMap((one) => [`- ${one.id}: ${one.title}`, `    ${changeSay(locale, one.why)}`]),
    ...none(selection.skipped),
    changeSay(locale, 'limits'),
  ];
}
