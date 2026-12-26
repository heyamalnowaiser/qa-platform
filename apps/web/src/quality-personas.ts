import type { Locale } from '@qa/core';
import { PERSONAS, type Persona } from '@qa/personas';
import { personaName } from '@qa/reports';
import { t, type StringKey } from './i18n';
import { h } from './ui';

/**
 * The Quality page's part about the tester personalities. The file is written by a real run
 * (`npm run benchmark:personas`), never typed in by hand, and shows what was missed as it is.
 */
interface Problem { id: string; persona: Persona; what: string; localOnly: boolean; ordinaryPassed: number; found: { lab: number | null; local: number }; of: number }
interface Clean { persona: Persona; engine: 'lab' | 'local'; tests: number; moments: number; fine: number; bugs: number; undecided: number; advice: number }
interface PersonaFile { generatedAt: string; browser: string; problems: Problem[]; missed: string[]; clean: Clean[]; falseAlarms: string[] }
const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;
const isLines = (value: unknown): value is string[] => Array.isArray(value) && value.every((line) => typeof line === 'string');
const numbers = (value: Record<string, unknown>, ...keys: string[]): boolean => keys.every((key) => typeof value[key] === 'number');
const isPersona = (value: unknown): value is Persona => PERSONAS.some((one) => one === value);
const isProblem = (value: unknown): value is Problem => isObject(value) && isPersona(value.persona) && typeof value.what === 'string' && numbers(value, 'ordinaryPassed', 'of') && isObject(value.found) && numbers(value.found, 'local') && (value.found.lab === null || typeof value.found.lab === 'number');
const isClean = (value: unknown): value is Clean => isObject(value) && isPersona(value.persona) && (value.engine === 'lab' || value.engine === 'local') && numbers(value, 'tests', 'moments', 'fine', 'bugs', 'undecided', 'advice');
const isFile = (value: unknown): value is PersonaFile => isObject(value) && typeof value.generatedAt === 'string' && typeof value.browser === 'string' && Array.isArray(value.problems) && value.problems.every(isProblem) && Array.isArray(value.clean) && value.clean.every(isClean) && isLines(value.missed) && isLines(value.falseAlarms);

export function personaQuality(locale: Locale, base: string, dateText: (at: string) => string): HTMLElement {
  const tr = (key: StringKey, params?: Record<string, string | number>): string => t(locale, key, params);
  const box = h('div', { 'data-testid': 'quality-personas' });
  const table = (name: string, head: StringKey[], rows: HTMLElement[]): HTMLElement => h('div', { class: 'table-wrap', tabindex: '0', role: 'region', 'aria-label': name }, h('table', {}, h('thead', {}, h('tr', {}, ...head.map((key) => h('th', { scope: 'col' }, tr(key))))), h('tbody', {}, ...rows)));
  void fetch(`${base}quality/personas.json`, { cache: 'no-store' })
    .then(async (response) => (response.ok && (response.headers.get('content-type') ?? '').includes('json') ? ((await response.json()) as unknown) : null))
    .then((data) => {
      if (!isFile(data)) return;
      const sum = (list: readonly Problem[], of: (one: Problem) => number): number => list.reduce((all, one) => all + of(one), 0);
      const found = PERSONAS.map((persona) => {
        const mine = data.problems.filter((one) => one.persona === persona);
        const lab = mine.filter((one) => one.found.lab !== null);
        const cell = (n: number, all: number): HTMLElement => h('td', {}, all === 0 ? tr('qsNotHere') : tr('qcOf', { n, all }));
        return h('tr', { 'data-persona': persona }, h('th', { scope: 'row' }, personaName(locale, persona)), h('td', {}, String(mine.length)), cell(sum(mine, (one) => one.of - one.ordinaryPassed), sum(mine, (one) => one.of)), cell(sum(lab, (one) => one.found.lab ?? 0), sum(lab, (one) => one.of)), cell(sum(mine, (one) => one.found.local), sum(mine, (one) => one.of)));
      });
      const clean = data.clean.map((one) => h('tr', { 'data-clean': `${one.persona}-${one.engine}` }, h('th', { scope: 'row' }, `${personaName(locale, one.persona)} \u00B7 ${tr(one.engine === 'lab' ? 'qsLab' : 'qsLocal')}`), h('td', {}, String(one.tests)), h('td', {}, String(one.moments)), h('td', {}, h('strong', {}, String(one.bugs + one.advice))), h('td', {}, String(one.undecided))));
      box.append(
        h('h2', {}, tr('qsTitle')),
        h('p', { class: 'muted' }, tr('qsIntro')),
        h('p', { class: 'muted' }, tr('qLocalDate', { date: dateText(data.generatedAt), browser: data.browser })),
        table(tr('qsTitle'), ['psColumn', 'qsProblems', 'qsOrdinary', 'qsInLab', 'qsInLocal'], found),
        h('h3', {}, tr('qsClean')),
        table(tr('qsClean'), ['psColumn', 'qpCases', 'qsTried', 'qcAlarms', 'qsOpen'], clean),
        h('p', { class: 'muted' }, tr('qsWhyOpen')),
        h('p', { class: 'honest' }, tr('qsLimits')),
      );
      const lines = [...data.missed, ...data.falseAlarms];
      if (lines.length > 0) box.append(h('details', {}, h('summary', {}, tr('qFailures', { n: lines.length })), h('ul', { class: 'mini-steps' }, ...lines.map((line) => h('li', { dir: 'auto' }, line)))));
    })
    .catch(() => undefined);
  return box;
}
