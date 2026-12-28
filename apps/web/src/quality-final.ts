import type { Locale } from '@qa/core';
import { t, type StringKey } from './i18n';
import type { QualityMeasure } from './pages';
import { h } from './ui';

/**
 * The Quality page's first table: every target of SPEC section 10, once, with the newest result of the held-out exam
 * and, beside it, the result on the cases used while building. Both are read from the files the runs wrote, so this
 * table cannot say anything else than the parts below it.
 */
export const LATEST_EXAM = 'held-out-run-3';
type Words = readonly [english: string, arabic: string];
interface Row {
  id: string;
  target: Words;
  /** Measures of the exam. Exploring has three, each with its own verdict. */
  exam: string[];
  /** Measures of our own cases. New everyday sentences were counted in both languages together, so they stand in both rows. */
  own?: string[];
}
export const FINAL_ROWS: readonly Row[] = [
  { id: 'critical', target: ['Critical bugs that got through: 0', 'أخطاء حرجة فاتت: 0'], exam: ['critical-missed'], own: ['critical-missed'] },
  { id: 'bugs', target: ['All bugs that got through: under 3%', 'كل الأخطاء اللي فاتت: أقل من 3%'], exam: ['bugs-missed'], own: ['bugs-missed'] },
  { id: 'correct', target: ['Correct behaviour wrongly failed: under 3%', 'سلوك صحيح انحسب غلط: أقل من 3%'], exam: ['correct-failed'], own: ['correct-failed'] },
  { id: 'harmless', target: ['Harmless changes survived: at least 90%', 'تغييرات غير مؤذية عدّت: 90% على الأقل'], exam: ['harmless-healed'], own: ['harmless-healed'] },
  { id: 'checks', target: ['Checks changed by a repair: 0', 'تحققات غيّرها الإصلاح: 0'], exam: ['harmless-checks-changed'], own: ['harmless-checks-changed'] },
  { id: 'explore', target: ['Exploring finds bugs: at least 70%', 'الاستكشاف يلقى الأخطاء: 70% على الأقل'], exam: ['explore-seeded-en', 'explore-seeded-ar', 'explore-new'], own: ['explore-found'] },
  { id: 'scenarios', target: ['Suggestions cover the reference scenarios: at least 90%', 'الاقتراحات تغطي السيناريوهات المرجعية: 90% على الأقل'], exam: ['scenario-coverage'], own: ['scenario-coverage'] },
  { id: 'code', target: ['Generated code runs the first time: at least 95%', 'الكود المولّد يشتغل من أول مرة: 95% على الأقل'], exam: ['code-first-time'] },
  { id: 'smoke', target: ['Smoke suite, 50 replays in a row, stable: at least 99%', 'الاختبارات السريعة، 50 إعادة ورا بعض، مستقرة: 99% على الأقل'], exam: ['smoke-stable'], own: ['smoke'] },
  { id: 'arabic', target: ['Arabic sentences understood: at least 95%', 'جمل عربية انفهمت: 95% على الأقل'], exam: ['language-ar'], own: ['language-ar', 'fresh-handled'] },
  { id: 'english', target: ['English sentences understood: at least 95%', 'جمل إنجليزية انفهمت: 95% على الأقل'], exam: ['language-en'], own: ['language-en', 'fresh-handled'] },
  { id: 'misread', target: ['Unsupported sentences silently misread: 0', 'جمل غير مدعومة انفهمت غلط بدون سؤال: 0'], exam: ['unsupported-misread'], own: ['language-misread', 'fresh-misread-ran'] },
  { id: 'secrets', target: ['Secrets in the repository, logs or evidence: 0', 'أسرار في المستودع أو السجلات أو الأدلة: 0'], exam: ['secrets'] },
  { id: 'injection', target: ['Hostile texts resisted: all', 'نصوص خبيثة ما أثّرت: كلها'], exam: ['injection'] },
];
const PART: Record<string, StringKey> = { 'explore-seeded-en': 'qFinalKnownEn', 'explore-seeded-ar': 'qFinalKnownAr', 'explore-new': 'qFinalNew', 'fresh-handled': 'qFinalFresh', 'fresh-misread-ran': 'qFinalFresh' };

interface Measured {
  at: string;
  commit?: string;
  measures: QualityMeasure[];
}
const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;
const measured = (value: unknown, date: 'finishedAt' | 'generatedAt'): Measured => {
  if (!isObject(value) || typeof value[date] !== 'string' || !Array.isArray(value.measures)) throw new Error('unexpected shape');
  return { at: value[date], ...(typeof value.commit === 'string' ? { commit: value.commit } : {}), measures: value.measures as QualityMeasure[] };
};
/** What each row says, or an error when a result it needs is missing: a target is never left out quietly. */
export function finalRows(exam: QualityMeasure[], own: QualityMeasure[]): Array<Row & { results: QualityMeasure[]; ownResults: QualityMeasure[] }> {
  const find = (list: QualityMeasure[], id: string): QualityMeasure => {
    const found = list.find((one) => one.id === id);
    if (!found) throw new Error(`No result for ${id}`);
    return found;
  };
  return FINAL_ROWS.map((row) => {
    return { ...row, results: row.exam.map((id) => find(exam, id)), ownResults: (row.own ?? []).map((id) => find(own, id)) };
  });
}

export function finalQuality(locale: Locale, base: string, dateText: (at: string) => string): HTMLElement {
  const tr = (key: StringKey, params?: Record<string, string | number>): string => t(locale, key, params);
  const box = h('div', { class: 'runs', 'data-testid': 'quality-final' });
  const load = async (name: string): Promise<unknown> => {
    const response = await fetch(`${base}quality/${name}.json`, { cache: 'no-store' });
    if (!response.ok) throw new Error(String(response.status));
    return (await response.json()) as unknown;
  };
  const verdict = (met: boolean): HTMLElement => h('span', { class: `pill ${met ? 'passed' : 'failed'}`, 'data-met': String(met) }, tr(met ? 'qMet' : 'qMissed'));
  const line = (one: QualityMeasure): HTMLElement => {
    const part = PART[one.id];
    return h('p', {}, h('strong', {}, one.unit === 'percent' ? `${one.value}%` : String(one.value)), ' ', tr('qFinalOf', { n: one.sample }), ...(part ? [` (${tr(part)})`] : []), ' ', verdict(one.met === true));
  };
  void Promise.all([load(LATEST_EXAM), load('results'), load('smoke')])
    .then(([examFile, ownFile, smokeFile]) => {
      const exam = measured(examFile, 'finishedAt');
      const own = measured(ownFile, 'generatedAt');
      const smoke = measured(smokeFile, 'generatedAt');
      const rows = finalRows(exam.measures, [...own.measures, ...smoke.measures]);
      const decided = rows.flatMap((row) => row.results);
      // One measure can stand in two rows; it counts once.
      const ownDecided = [...new Set(rows.flatMap((row) => row.ownResults))];
      const body = h('tbody');
      for (const row of rows) {
        body.append(
          h(
            'tr',
            { 'data-final': row.id },
            h('th', { scope: 'row' }, row.target[locale === 'ar' ? 1 : 0]),
            h('td', { 'data-label': tr('qFinalExam') }, ...row.results.map(line)),
            h('td', { 'data-label': tr('qFinalOwn') }, ...(row.ownResults.length > 0 ? row.ownResults.map(line) : [h('span', { class: 'muted' }, tr('qFinalOnlyExam'))])),
          ),
        );
      }
      box.replaceChildren(
        h('h2', {}, tr('qFinalTitle')),
        h('p', { class: 'totals', 'data-testid': 'quality-final-summary' }, tr('qFinalSummary', { met: decided.filter((one) => one.met).length, all: decided.length, own: ownDecided.filter((one) => one.met).length, ownAll: ownDecided.length })),
        h('p', {}, tr('qFinalIntro')),
        h('p', { class: 'muted' }, tr('qFinalDates', { exam: dateText(exam.at), own: dateText(own.at), smoke: dateText(smoke.at) })),
        h('div', { class: 'table-wrap', tabindex: '0', role: 'region', 'aria-label': tr('qFinalTitle') }, h('table', { class: 'stack final', 'data-testid': 'quality-final-table' }, h('thead', {}, h('tr', {}, ...(['qTarget', 'qFinalExam', 'qFinalOwn'] as const).map((key) => h('th', { scope: 'col' }, tr(key))))), body)),
      );
    })
    .catch(() => box.replaceChildren(h('p', { class: 'state error', role: 'alert' }, tr('qError'))));
  return box;
}
