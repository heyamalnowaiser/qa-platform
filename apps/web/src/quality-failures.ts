import type { Locale } from '@qa/core';
import { FAILURES, type FailureKind } from '@qa/failures';
import { failureLabel, failureName } from '@qa/reports';
import { t, type StringKey } from './i18n';
import { h } from './ui';

/**
 * The Quality page's part about the failure simulation. Both files are written by real runs
 * (`npm run benchmark:failures`): the first try is kept as it was, before any fix.
 */
interface Problem { id: string; kind: FailureKind; what: string; ordinaryPassed: number; found: { lab: number; local: number }; of: number }
interface Clean { kind: FailureKind; engine: 'lab' | 'local'; tests: number; well: number; bad: number; undecided: number; 'not-tried': number }
interface FailureFile { generatedAt: string; browser: string; problems: Problem[]; missed: string[]; clean: Clean[]; falseAlarms: string[] }
const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;
const isLines = (value: unknown): value is string[] => Array.isArray(value) && value.every((line) => typeof line === 'string');
const numbers = (value: Record<string, unknown>, ...keys: string[]): boolean => keys.every((key) => typeof value[key] === 'number');
const isKind = (value: unknown): value is FailureKind => FAILURES.some((one) => one === value);
const isProblem = (value: unknown): value is Problem => isObject(value) && isKind(value.kind) && typeof value.what === 'string' && numbers(value, 'ordinaryPassed', 'of') && isObject(value.found) && numbers(value.found, 'lab', 'local');
const isClean = (value: unknown): value is Clean => isObject(value) && isKind(value.kind) && (value.engine === 'lab' || value.engine === 'local') && numbers(value, 'tests', 'well', 'bad', 'undecided', 'not-tried');
const isFile = (value: unknown): value is FailureFile => isObject(value) && typeof value.generatedAt === 'string' && typeof value.browser === 'string' && Array.isArray(value.problems) && value.problems.every(isProblem) && Array.isArray(value.clean) && value.clean.every(isClean) && isLines(value.missed) && isLines(value.falseAlarms);

export function failureQuality(locale: Locale, base: string, dateText: (at: string) => string): HTMLElement {
  const tr = (key: StringKey, params?: Record<string, string | number>): string => t(locale, key, params);
  const box = h('div', { 'data-testid': 'quality-failures' });
  const table = (name: string, head: string[], rows: HTMLElement[]): HTMLElement => h('div', { class: 'table-wrap', tabindex: '0', role: 'region', 'aria-label': name }, h('table', {}, h('thead', {}, h('tr', {}, ...head.map((one) => h('th', { scope: 'col' }, one)))), h('tbody', {}, ...rows)));
  const read = async (name: string): Promise<FailureFile | null> => {
    const response = await fetch(`${base}quality/${name}`, { cache: 'no-store' });
    const data: unknown = response.ok && (response.headers.get('content-type') ?? '').includes('json') ? await response.json() : null;
    return isFile(data) ? data : null;
  };
  void Promise.all([read('failures.json'), read('failures-first-try.json')])
    .then(([data, before]) => {
      if (!data) return;
      const sum = (file: FailureFile, of: (one: Problem) => number): number => file.problems.reduce((all, one) => all + of(one), 0);
      const row = (name: string, file: FailureFile): HTMLElement => {
        const all = sum(file, (one) => one.of);
        const cell = (n: number): HTMLElement => h('td', {}, tr('qcOf', { n, all }));
        return h('tr', {}, h('th', { scope: 'row' }, name), h('td', {}, String(file.problems.length)), cell(sum(file, (one) => one.of - one.ordinaryPassed)), cell(sum(file, (one) => one.found.lab)), cell(sum(file, (one) => one.found.local)), h('td', {}, h('strong', {}, String(file.clean.reduce((n, one) => n + one.bad, 0)))));
      };
      const clean = data.clean.map((one) => h('tr', { 'data-clean': `${one.kind}-${one.engine}` }, h('th', { scope: 'row' }, `${failureName(locale, one.kind)} \u00B7 ${tr(one.engine === 'lab' ? 'qsLab' : 'qsLocal')}`), h('td', {}, String(one.well)), h('td', {}, h('strong', {}, String(one.bad))), h('td', {}, String(one.undecided)), h('td', {}, String(one['not-tried']))));
      box.append(
        h('h2', {}, tr('qfTitle')),
        h('p', { class: 'muted' }, tr('qfIntro')),
        h('p', { class: 'muted' }, tr('qLocalDate', { date: dateText(data.generatedAt), browser: data.browser })),
        table(tr('qfTitle'), [tr('qWhen'), tr('qsProblems'), tr('qsOrdinary'), tr('qsInLab'), tr('qsInLocal'), tr('qcAlarms')], [...(before ? [row(tr('qfBefore'), before)] : []), row(tr('qfNow'), data)]),
        h('h3', {}, tr('qfClean', { n: data.clean[0]?.tests ?? 0 })),
        table(tr('qfClean', { n: data.clean[0]?.tests ?? 0 }), [tr('qWhat'), failureLabel(locale, 'well'), tr('qfAlarm'), failureLabel(locale, 'undecided'), failureLabel(locale, 'not-tried')], clean),
        h('p', { class: 'honest' }, tr('qfLimits')),
      );
      const lines = [...data.missed, ...data.falseAlarms];
      if (lines.length > 0) box.append(h('details', {}, h('summary', {}, tr('qFailures', { n: lines.length })), h('ul', { class: 'mini-steps' }, ...lines.map((line) => h('li', { dir: 'auto' }, line)))));
    })
    .catch(() => undefined);
  return box;
}
