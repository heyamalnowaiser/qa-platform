import type { Locale } from '@qa/core';
import { differenceName } from '@qa/reports';
import { DIFFERENCES, type DifferenceKind } from '@qa/twins';
import { t, type StringKey } from './i18n';
import { h } from './ui';

/** The Quality page's part about twin runs. Both files are written by real runs (`npm run benchmark:twins`); the first try is kept as it was. */
interface Case { id: string; what: string; want: DifferenceKind; ordinaryPassed: number; found: number; of: number }
interface TwinFile { generatedAt: string; browser: string; cases: Case[]; missed: string[]; clean: { tests: number; screens: number; texts: number; alarms: number; open: number; steps: number }; falseAlarms: string[] }
const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;
const isLines = (value: unknown): value is string[] => Array.isArray(value) && value.every((line) => typeof line === 'string');
const numbers = (value: Record<string, unknown>, ...keys: string[]): boolean => keys.every((key) => typeof value[key] === 'number');
const isCase = (value: unknown): value is Case => isObject(value) && DIFFERENCES.some((one) => one === value.want) && typeof value.id === 'string' && typeof value.what === 'string' && numbers(value, 'ordinaryPassed', 'found', 'of');
const isFile = (value: unknown): value is TwinFile => isObject(value) && typeof value.generatedAt === 'string' && typeof value.browser === 'string' && Array.isArray(value.cases) && value.cases.every(isCase) && isObject(value.clean) && numbers(value.clean, 'tests', 'screens', 'texts', 'alarms', 'open', 'steps') && isLines(value.missed) && isLines(value.falseAlarms);

export function twinQuality(locale: Locale, base: string, dateText: (at: string) => string): HTMLElement {
  const tr = (key: StringKey, params?: Record<string, string | number>): string => t(locale, key, params);
  const box = h('div', { 'data-testid': 'quality-twins' });
  const read = async (name: string): Promise<TwinFile | null> => {
    const response = await fetch(`${base}quality/${name}`, { cache: 'no-store' });
    const data: unknown = response.ok && (response.headers.get('content-type') ?? '').includes('json') ? await response.json() : null;
    return isFile(data) ? data : null;
  };
  void Promise.all([read('twins.json'), read('twins-first-try.json')])
    .then(([data, before]) => {
      if (!data) return;
      const row = (name: string, file: TwinFile, test: string): HTMLElement => {
        const sum = (of: (one: Case) => number): number => file.cases.reduce((all, one) => all + of(one), 0);
        const all = sum((one) => one.of);
        return h('tr', { 'data-testid': test }, h('th', { scope: 'row' }, name), h('td', {}, tr('qtOf', { n: sum((one) => one.ordinaryPassed), all })), h('td', {}, h('strong', {}, tr('qtOf', { n: sum((one) => one.found), all }))), h('td', {}, h('strong', {}, tr('qtOf', { n: file.clean.alarms, all: file.clean.tests }))));
      };
      const kinds = DIFFERENCES.map((kind) => ({ kind, mine: data.cases.filter((one) => one.want === kind) })).filter((one) => one.mine.length > 0);
      box.append(
        h('h2', {}, tr('qtTitle')),
        h('p', { class: 'muted' }, tr('qtIntro')),
        h('p', { class: 'muted' }, tr('qLocalDate', { date: dateText(data.generatedAt), browser: data.browser })),
        h('div', { class: 'table-wrap', tabindex: '0', role: 'region', 'aria-label': tr('qtTitle') }, h('table', {}, h('thead', {}, h('tr', {}, ...[tr('qWhen'), tr('qtOrdinary'), tr('qtFound'), tr('qtClean')].map((one) => h('th', { scope: 'col' }, one)))), h('tbody', {}, before ? row(tr('qtBefore'), before, 'twins-before') : null, row(tr('qtNow'), data, 'twins-now')))),
        h('ul', {}, ...kinds.map(({ kind, mine }) => h('li', {}, `${differenceName(locale, kind)}: ${tr('qtOf', { n: mine.reduce((n, one) => n + one.found, 0), all: mine.reduce((n, one) => n + one.of, 0) })}`))),
        h('p', {}, tr('qtLooked', { ...data.clean })),
      );
      const lines = [...data.missed, ...data.falseAlarms];
      if (lines.length > 0) box.append(h('details', {}, h('summary', {}, tr('qFailures', { n: lines.length })), h('ul', { class: 'mini-steps' }, ...lines.map((line) => h('li', { dir: 'auto' }, line)))));
    })
    .catch(() => undefined);
  return box;
}
