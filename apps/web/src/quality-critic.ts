import type { Locale } from '@qa/core';
import { t, type StringKey } from './i18n';
import { h } from './ui';

/**
 * The Quality page's part about the requirement critic. The file is written by a real run
 * (`npm run benchmark:critic`). The first tries on each set stay on the page as they were.
 */
const KINDS = ['missing', 'conflict', 'untestable'] as const;
type Counts = Record<(typeof KINDS)[number], number>;
interface Score { lines: number; problems: Counts; found: Counts; falseAlarms: Counts; clean: number; cleanAlarmed: number; missed: string[]; wrong: string[] }
interface Row { set: number; when: 'first' | 'now'; score: Record<Locale, Score> }
const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;
const isCounts = (value: unknown): value is Counts => isObject(value) && KINDS.every((key) => typeof value[key] === 'number');
const isLines = (value: unknown): value is string[] => Array.isArray(value) && value.every((line) => typeof line === 'string');
const isScore = (value: unknown): value is Score => isObject(value) && ['lines', 'clean', 'cleanAlarmed'].every((key) => typeof value[key] === 'number') && isCounts(value.problems) && isCounts(value.found) && isCounts(value.falseAlarms) && isLines(value.missed) && isLines(value.wrong);
const isRow = (value: unknown): value is Row => isObject(value) && typeof value.set === 'number' && (value.when === 'first' || value.when === 'now') && isObject(value.score) && isScore(value.score.en) && isScore(value.score.ar);
const isFile = (value: unknown): value is { generatedAt: string; rows: Row[] } => isObject(value) && typeof value.generatedAt === 'string' && Array.isArray(value.rows) && value.rows.every(isRow);

const sum = (counts: Counts): number => KINDS.reduce((all, kind) => all + counts[kind], 0);

export function criticQuality(locale: Locale, base: string, dateText: (at: string) => string): HTMLElement {
  const tr = (key: StringKey, params?: Record<string, string | number>): string => t(locale, key, params);
  const box = h('div', { 'data-testid': 'quality-critic' });
  void fetch(`${base}quality/critic.json`, { cache: 'no-store' })
    .then(async (response) => (response.ok && (response.headers.get('content-type') ?? '').includes('json') ? ((await response.json()) as unknown) : null))
    .then((data) => {
      if (!isFile(data)) return;
      const rows = data.rows.flatMap((row) =>
        (['en', 'ar'] as const).map((language) => {
          const score = row.score[language];
          const cell = (kind: (typeof KINDS)[number]): HTMLElement => h('td', {}, tr('qcOf', { n: score.found[kind], all: score.problems[kind] }));
          return h('tr', { 'data-row': `${row.set}-${row.when}-${language}` }, h('th', { scope: 'row' }, tr(row.when === 'first' ? 'qcFirst' : 'qcNow', { set: row.set }), ' \u00B7 ', tr(language === 'ar' ? 'qcArabic' : 'qcEnglish')), h('td', {}, h('strong', {}, tr('qcOf', { n: sum(score.found), all: sum(score.problems) }))), ...KINDS.map(cell), h('td', {}, h('strong', {}, String(sum(score.falseAlarms)))), h('td', {}, tr('qcOf', { n: score.cleanAlarmed, all: score.clean })));
        }),
      );
      box.append(
        h('h2', {}, tr('qcTitle')),
        h('p', { class: 'muted' }, tr('qcIntro')),
        h('p', { class: 'muted' }, tr('qcDate', { date: dateText(data.generatedAt) })),
        h('div', { class: 'table-wrap', tabindex: '0', role: 'region', 'aria-label': tr('qcTitle') }, h('table', {}, h('thead', {}, h('tr', {}, ...(['qcSet', 'qcFound', 'qcMissing', 'qcConflict', 'qcUntestable', 'qcAlarms', 'qcClean'] as const).map((key) => h('th', { scope: 'col' }, tr(key))))), h('tbody', {}, ...rows))),
        h('p', { class: 'honest' }, tr('qcLimits')),
      );
      const failures = data.rows.filter((row) => row.when === 'first').flatMap((row) => (['en', 'ar'] as const).flatMap((language) => [...row.score[language].missed.map((one) => `${tr('qcMissed')}: ${one}`), ...row.score[language].wrong.map((one) => `${tr('qcWrong')}: ${one}`)]));
      if (failures.length > 0) box.append(h('details', {}, h('summary', {}, tr('qcFailures', { n: failures.length })), h('ul', { class: 'mini-steps' }, ...failures.map((line) => h('li', { dir: 'auto' }, line)))));
    })
    .catch(() => undefined);
  return box;
}
