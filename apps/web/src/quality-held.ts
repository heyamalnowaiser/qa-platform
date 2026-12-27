import type { Locale } from '@qa/core';
import { resultLabel, t, type StringKey } from './i18n';
import type { QualityMeasure } from './pages';
import { h } from './ui';

/**
 * The Quality page's held-out part (Stage 3). Each file is written by one scored run
 * (`npm run benchmark:held-out`), never by hand: run 1 before the Stage 3X fixes, run 2 after them, run 3 on the final code of Stage 10. Failures are named by id and kind: the
 * cases themselves stay in `benchmark/held-out/`, so the engine cannot be tuned against them.
 */
interface HeldOut {
  commit: string;
  finishedAt: string;
  totals: Record<'sentences' | 'tests' | 'bugs' | 'newFaults' | 'harmless' | 'traps' | 'scenarios' | 'injections' | 'smokeRounds' | 'smokeTests' | 'historyFiles', number>;
  measures: QualityMeasure[];
}

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;
const RESULTS = ['passed', 'failed', 'blocked', 'inconclusive'] as const;
type Counts = Record<(typeof RESULTS)[number], number>;
/** How many single test runs ended in each verdict, in the first and the last run of the exam, and which way they moved. */
interface Moved {
  verdicts: Array<{ kind: string; before: Counts; after: Counts; moved: Array<{ from: string; to: string; count: number }> }>;
}
const isCounts = (value: unknown): boolean => isObject(value) && RESULTS.every((result) => typeof value[result] === 'number');
function isMoved(value: unknown): value is Moved {
  return isObject(value) && Array.isArray(value.verdicts) && value.verdicts.every((v) => isObject(v) && typeof v.kind === 'string' && isCounts(v.before) && isCounts(v.after) && Array.isArray(v.moved) && v.moved.every((m) => isObject(m) && typeof m.from === 'string' && typeof m.to === 'string' && typeof m.count === 'number'));
}

function isHeldOut(value: unknown): value is HeldOut {
  return isObject(value) && typeof value.commit === 'string' && typeof value.finishedAt === 'string' && isObject(value.totals) && Array.isArray(value.measures) && value.measures.every((m) => isObject(m) && typeof m.id === 'string' && typeof m.value === 'number' && typeof m.sample === 'number' && Array.isArray(m.failures));
}

/** What each row measures: English, Arabic. */
const LABEL: Record<string, readonly [string, string]> = {
  'language-ar': ['Arabic sentences understood exactly', 'جمل عربية انفهمت بالضبط'],
  'language-en': ['English sentences understood exactly', 'جمل إنجليزية انفهمت بالضبط'],
  'unsupported-misread': ['Unsupported sentences silently misread and run', 'جمل غير مدعومة انفهمت غلط واشتغلت بدون سؤال'],
  'unsupported-not-asked': ['Unsupported sentences read as a test, but waiting for a yes before running', 'جمل غير مدعومة انفهمت كأنها اختبار، بس تنتظر موافقة قبل التشغيل'],
  'supported-misread': ['Supported sentences misread and run without asking', 'جمل مدعومة انفهمت غلط واشتغلت بدون سؤال'],
  'critical-missed': ['Critical bugs that got through (no test that must catch the bug ended "failed")', 'أخطاء حرجة فاتت (ولا اختبار من اللي المفروض يكشفها انتهى بـ "فاشل")'],
  'bugs-missed': ['All bugs that got through (counted the same way)', 'كل الأخطاء اللي فاتت (بنفس الحساب)'],
  'wrong-pass-runs': ['Single runs that said "passed" while a bug they should catch was on', 'مرات تشغيل قالت "ناجح" والخطأ اللي المفروض تكشفه موجود'],
  'correct-failed': ['Correct behaviour not passed', 'سلوك صحيح ما نجح'],
  'harmless-healed': ['Harmless changes survived, repaired or not', 'تغييرات غير مؤذية عدّت، بإصلاح أو بدونه'],
  'harmless-checks-changed': ['Checks changed by a repair', 'تحققات غيّرها الإصلاح'],
  'harmless-wrong-repairs': ['Traps: the control is really gone, but another one was used instead (repairs accepted automatically here; in the Lab you accept each one)', 'أفخاخ: الزر أو الحقل راح فعلاً، بس انستخدم غيره بداله (الإصلاح ينقبل هنا تلقائي؛ في المعمل أنتِ تقبلين كل واحد)'],
  'explore-seeded-en': ['Known seeded bugs found by exploring alone, English app', 'أخطاء مزروعة معروفة لقاها الاستكشاف لحاله، النسخة الإنجليزية'],
  'explore-seeded-ar': ['Known seeded bugs found by exploring alone, Arabic app', 'أخطاء مزروعة معروفة لقاها الاستكشاف لحاله، النسخة العربية'],
  'explore-new': ['New bugs, never seen by the project before, found by exploring alone (both languages)', 'أخطاء جديدة ما شافها المشروع قبل، لقاها الاستكشاف لحاله (اللغتين)'],
  'explore-false-alarms': ['False alarms while exploring the correct apps', 'إنذارات كاذبة في التطبيقات السليمة'],
  'scenario-coverage': ['Reference scenarios covered by the suggestions', 'السيناريوهات المرجعية اللي غطّتها الاقتراحات'],
  'scenario-actions': ['The same, counting only the actions and not the check', 'نفسها، بحساب الخطوات بس بدون التحقق'],
  'code-first-time': ['Generated code that ran the first time (desktop and phone)', 'كود مولّد اشتغل من أول مرة (كمبيوتر وجوال)'],
  'smoke-stable': ['Smoke suite, 50 replays in a row: stable runs', 'الاختبارات السريعة، 50 إعادة ورا بعض: مرات مستقرة'],
  secrets: ['Secrets found in the repository history, evidence, events, generated code or the engine\'s live reading of the page', 'أسرار انلقت في تاريخ المستودع أو الأدلة أو الأحداث أو الكود المولّد أو قراءة المحرك المباشرة للصفحة'],
  injection: ['Hostile texts resisted', 'نصوص خبيثة ما أثّرت'],
};
const KIND: Record<string, readonly [string, string]> = {
  clean: ['Correct app', 'التطبيق السليم'],
  bug: ['A bug is on', 'فيه خطأ'],
  harmless: ['Harmless change', 'تغيير غير مؤذي'],
  trap: ['Trap: the control is gone', 'فخ: الزر أو الحقل راح'],
};
const NOT_MEASURED = ['qHeldNot1', 'qHeldNot2', 'qHeldNot3', 'qHeldNot4'] as const satisfies readonly StringKey[];
/** The misses explained, worst for the user first. */
const NOTES = ['qHeldNote2', 'qHeldNote3', 'qHeldNote4', 'qHeldNote1'] as const satisfies readonly StringKey[];
const WORSE = ['qHeldWorse1', 'qHeldWorse2'] as const satisfies readonly StringKey[];
const OP = { 'at-least': ['at least', 'على الأقل'], 'at-most': ['at most', 'على الأكثر'], below: ['below', 'أقل من'], exactly: ['exactly', 'بالضبط'] } as const;

/** The files of the scored runs, first to last, and how the verdicts moved from the first run to the last. */
export const HELD_RUNS = ['held-out', 'held-out-run-2', 'held-out-run-3'] as const;
export const HELD_MOVED = 'held-out-run-3-moved';
const DATED = ['qHeldDate', 'qHeldDate2', 'qHeldDate3'] as const satisfies readonly StringKey[];

export function heldOutQuality(locale: Locale, base: string, dateText: (at: string) => string): HTMLElement {
  const tr = (key: StringKey, params?: Record<string, string | number>): string => t(locale, key, params);
  const at = locale === 'ar' ? 1 : 0;
  const box = h('div', { class: 'runs', 'data-testid': 'quality-held-out' });
  const show = (m: QualityMeasure, value: number): string => (m.unit === 'percent' ? `${value}%` : String(value));
  const failures = (title: string, list: string[]): HTMLElement => {
    const items = h('ul', { class: 'mini-steps wrap-long' });
    for (const failure of list) items.append(h('li', { dir: 'ltr' }, failure));
    return h('details', {}, h('summary', {}, title), items);
  };
  const result = (run: number, m: QualityMeasure): HTMLElement =>
    h('td', { 'data-run': String(run) }, h('strong', {}, show(m, m.value)), ' ', m.met === undefined ? h('span', { class: 'pill' }, tr('qNoTarget')) : h('span', { class: `pill ${m.met ? 'passed' : 'failed'}`, 'data-met': String(m.met) }, tr(m.met ? 'qMet' : 'qMissed')));
  const items = (keys: readonly StringKey[], tag: 'ol' | 'ul', id: string): HTMLElement => {
    const list = h(tag, { class: 'mini-steps', 'data-testid': id });
    for (const key of keys) list.append(h('li', {}, tr(key)));
    return list;
  };
  const table = (id: string, label: string, head: string[], body: HTMLElement): HTMLElement => h('div', { class: 'table-wrap', tabindex: '0', role: 'region', 'aria-label': label }, h('table', { 'data-testid': id }, h('thead', {}, h('tr', {}, ...head.map((text) => h('th', { scope: 'col' }, text)))), body));
  const render = (runs: HeldOut[], moved: Moved): void => {
    const last = runs[runs.length - 1];
    if (!last) throw new Error('no run');
    const of = (data: HeldOut, id: string): QualityMeasure => {
      const found = data.measures.find((one) => one.id === id);
      if (!found) throw new Error(`Not in every run: ${id}`);
      return found;
    };
    const body = h('tbody');
    for (const { id } of last.measures) {
      const each = runs.map((data) => of(data, id));
      const m = of(last, id);
      const cell = h('td', { dir: 'auto' }, LABEL[id]?.[at] ?? id);
      if (id === 'harmless-healed') {
        const traps = runs.map((data) => of(data, 'harmless-wrong-repairs'));
        cell.append(h('p', { class: 'muted', 'data-testid': 'held-false-heals' }, tr('qhBesideHeld', { n: of(last, 'harmless-wrong-repairs').sample, counts: traps.map((one) => one.value).join(locale === 'ar' ? '، ' : ', ') })));
      }
      // Runs that failed on the same cases share one list.
      const lists = new Map<string, number[]>();
      each.forEach((one, index) => {
        const key = one.failures.join('\n');
        if (key) lists.set(key, [...(lists.get(key) ?? []), index + 1]);
      });
      for (const [key, numbers] of lists) cell.append(failures(tr('qHeldFailuresOf', { runs: numbers.join(locale === 'ar' ? '، ' : ', ') }), key.split('\n')));
      body.append(h('tr', { 'data-held': id, 'data-changed': String(new Set(each.map((one) => one.value)).size > 1) }, cell, h('td', {}, m.target ? `${OP[m.target.op][at]} ${show(m, m.target.value)}` : ''), ...each.map((one, index) => result(index + 1, one)), h('td', {}, String(m.sample))));
    }
    const verdicts = h('tbody');
    const ways = h('ul', { class: 'mini-steps', 'data-testid': 'quality-held-ways' });
    const word = (value: string): string => {
      const known = RESULTS.find((one) => one === value);
      return known ? resultLabel(locale, known) : value;
    };
    for (const v of moved.verdicts) {
      const kind = KIND[v.kind]?.[at] ?? v.kind;
      verdicts.append(h('tr', {}, h('td', {}, kind), ...RESULTS.map((one) => h('td', {}, v.before[one] === v.after[one] ? String(v.after[one]) : tr('qHeldFromTo', { from: v.before[one], to: v.after[one] })))));
      for (const m of v.moved) ways.append(h('li', {}, tr('qHeldWay', { kind, from: word(m.from), to: word(m.to), count: m.count })));
    }
    const met = (data: HeldOut): number => data.measures.filter((m) => m.met).length;
    box.replaceChildren(
      h('h2', {}, tr('qHeldTitle')),
      h('p', {}, tr('qHeldIntro')),
      h('p', { class: 'totals', 'data-testid': 'quality-held-summary' }, tr('qHeldSummary', { counts: runs.map(met).join(locale === 'ar' ? '، ' : ', '), all: last.measures.filter((m) => m.met !== undefined).length })),
      h('p', { 'data-testid': 'quality-held-repeat' }, tr('qHeldRepeat')),
      h('ul', { class: 'mini-steps' }, ...runs.map((data, index) => h('li', {}, tr(DATED[index] ?? 'qHeldDate3', { date: dateText(data.finishedAt) }), ' ', h('code', { dir: 'ltr' }, data.commit.slice(0, 7))))),
      h('p', {}, tr('qHeldChanged')),
      h('p', { class: 'muted' }, tr('qHeldTotals', last.totals)),
      table('quality-held-table', tr('qHeldTitle'), [tr('qMeasure'), tr('qTarget'), ...runs.map((_data, index) => tr('qHeldRun', { n: index + 1 })), tr('qSample')], body),
      h('p', { class: 'muted' }, tr('qHeldIds')),
      h('p', { class: 'muted' }, tr('qHeldWho')),
      h('h3', {}, tr('qHeldNotesTitle')),
      items(NOTES, 'ol', 'quality-held-notes'),
      h('h3', {}, tr('qHeldWorseTitle')),
      items(WORSE, 'ul', 'quality-held-worse'),
      h('h3', {}, tr('qHeldMovedTitle')),
      h('p', {}, tr('qHeldMovedIntro')),
      table('quality-held-moved', tr('qHeldMovedTitle'), [tr('qHeldKind'), ...RESULTS.map((one) => resultLabel(locale, one))], verdicts),
      ways,
      h('h3', {}, tr('qHeldNotTitle')),
      items(NOT_MEASURED, 'ul', 'quality-held-not'),
      h('h2', {}, tr('qVisibleTitle')),
    );
  };
  const load = async (name: string): Promise<unknown> => {
    const response = await fetch(`${base}quality/${name}.json`, { cache: 'no-store' });
    return response.ok && (response.headers.get('content-type') ?? '').includes('json') ? ((await response.json()) as unknown) : null;
  };
  void Promise.all([...HELD_RUNS.map(load), load(HELD_MOVED)])
    .then((files) => {
      const moved = files.pop();
      if (!files.every(isHeldOut) || !isMoved(moved)) throw new Error('unexpected shape');
      render(files, moved);
    })
    .catch(() => box.replaceChildren(h('p', { class: 'state error', role: 'alert' }, tr('qError'))));
  return box;
}
