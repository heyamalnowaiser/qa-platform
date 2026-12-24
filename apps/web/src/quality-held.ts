import type { Locale } from '@qa/core';
import { t, type StringKey } from './i18n';
import type { QualityMeasure } from './pages';
import { h } from './ui';

/**
 * The Quality page's held-out part (Stage 3). The file is written by one scored run
 * (`npm run benchmark:held-out`), never by hand. Failures are named by id and kind: the
 * cases themselves stay in `benchmark/held-out/`, so the engine cannot be tuned against them.
 */
interface HeldOut {
  commit: string;
  finishedAt: string;
  totals: Record<'sentences' | 'tests' | 'bugs' | 'newFaults' | 'harmless' | 'traps' | 'scenarios' | 'injections' | 'smokeRounds' | 'smokeTests' | 'historyFiles', number>;
  measures: QualityMeasure[];
}

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;
/** When the engine last changed in a way this exam measures (Stage 3X). A run finished before it describes the older engine. */
const ENGINE_CHANGED = '2026-12-24T17:00:00.000Z';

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
  secrets: ['Secrets found in the repository history, evidence or generated code', 'أسرار انلقت في تاريخ المستودع أو الأدلة أو الكود المولّد'],
  injection: ['Hostile texts resisted', 'نصوص خبيثة ما أثّرت'],
};
const NOT_MEASURED = ['qHeldNot1', 'qHeldNot2', 'qHeldNot3', 'qHeldNot4'] as const satisfies readonly StringKey[];
/** The misses explained, worst for the user first. */
const NOTES = ['qHeldNote1', 'qHeldNote2', 'qHeldNote3', 'qHeldNote4'] as const satisfies readonly StringKey[];
const OP = { 'at-least': ['at least', 'على الأقل'], 'at-most': ['at most', 'على الأكثر'], below: ['below', 'أقل من'], exactly: ['exactly', 'بالضبط'] } as const;

export function heldOutQuality(locale: Locale, base: string, dateText: (at: string) => string): HTMLElement {
  const tr = (key: StringKey, params?: Record<string, string | number>): string => t(locale, key, params);
  const at = locale === 'ar' ? 1 : 0;
  const box = h('div', { class: 'runs', 'data-testid': 'quality-held-out' });
  const render = (data: HeldOut): void => {
    const show = (m: QualityMeasure, value: number): string => (m.unit === 'percent' ? `${value}%` : String(value));
    const body = h('tbody');
    for (const m of data.measures) {
      const cell = h('td', { dir: 'auto' }, LABEL[m.id]?.[at] ?? m.id);
      if (m.failures.length > 0) {
        const list = h('ul', { class: 'mini-steps wrap-long' });
        for (const failure of m.failures) list.append(h('li', { dir: 'ltr' }, failure));
        cell.append(h('details', {}, h('summary', {}, tr('qHeldFailures')), list));
      }
      const status = m.met === undefined ? h('span', { class: 'pill' }, tr('qNoTarget')) : h('span', { class: `pill ${m.met ? 'passed' : 'failed'}`, 'data-met': String(m.met) }, tr(m.met ? 'qMet' : 'qMissed'));
      body.append(h('tr', { 'data-held': m.id }, cell, h('td', {}, m.target ? `${OP[m.target.op][at]} ${show(m, m.target.value)}` : ''), h('td', {}, h('strong', {}, show(m, m.value))), h('td', {}, String(m.sample)), h('td', {}, status)));
    }
    const missing = h('ul', { class: 'mini-steps' });
    for (const key of NOT_MEASURED) missing.append(h('li', {}, tr(key)));
    const notes = h('ol', { class: 'mini-steps', 'data-testid': 'quality-held-notes' });
    for (const key of NOTES) notes.append(h('li', {}, tr(key)));
    const scored = data.measures.filter((m) => m.met !== undefined);
    box.replaceChildren(
      h('h2', {}, tr('qHeldTitle')),
      h('p', {}, tr('qHeldIntro')),
      h('p', { class: 'totals', 'data-testid': 'quality-held-summary' }, tr('qHeldSummary', { met: scored.filter((m) => m.met).length, all: scored.length })),
      ...(data.finishedAt < ENGINE_CHANGED ? [h('p', { class: 'totals', 'data-testid': 'quality-held-older' }, tr('qHeldOlder'))] : []),
      h('p', { class: 'muted' }, tr('qHeldDate', { date: dateText(data.finishedAt) }), ' ', h('code', { dir: 'ltr' }, data.commit.slice(0, 7))),
      h('p', { class: 'muted' }, tr('qHeldTotals', data.totals)),
      h('div', { class: 'table-wrap', tabindex: '0', role: 'region', 'aria-label': tr('qHeldTitle') }, h('table', { 'data-testid': 'quality-held-table' }, h('thead', {}, h('tr', {}, ...(['qMeasure', 'qTarget', 'qResult', 'qSample', 'qStatus'] as const).map((key) => h('th', { scope: 'col' }, tr(key))))), body)),
      h('p', { class: 'muted' }, tr('qHeldIds')),
      h('p', { class: 'muted' }, tr('qHeldWho')),
      h('h3', {}, tr('qHeldNotesTitle')),
      notes,
      h('h3', {}, tr('qHeldNotTitle')),
      missing,
      h('h2', {}, tr('qVisibleTitle')),
    );
  };
  void fetch(`${base}quality/held-out.json`, { cache: 'no-store' })
    .then(async (response) => (response.ok && (response.headers.get('content-type') ?? '').includes('json') ? ((await response.json()) as unknown) : null))
    .then((data) => {
      if (!isHeldOut(data)) throw new Error('unexpected shape');
      render(data);
    })
    .catch(() => box.replaceChildren(h('p', { class: 'state error', role: 'alert' }, tr('qError'))));
  return box;
}
