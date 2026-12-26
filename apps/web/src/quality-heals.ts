import type { Locale } from '@qa/core';
import { t, type StringKey } from './i18n';
import { h } from './ui';

/**
 * Repairs on the Quality page: how often right and how often false, always together. The file is written
 * by a real run (`npm run benchmark:heals`), never by hand. The user's own repairs are not in here.
 */
interface SetScore {
  set: string;
  renames: number;
  repaired: number;
  gone: number;
  refused: number;
  heals: number;
  falseHeals: number;
  missed: string[];
  wrong: string[];
}
interface HealFile {
  generatedAt: string;
  sets: SetScore[];
  renames: { runs: number; heals: number; falseHeals: number; wrong: string[] };
  hidden: { runs: number; failed: number; other: number; passed: number; list: string[] };
  accepted: { runs: number; failed: number; passed: number; list: string[] };
}
const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;
const numbers = (value: Record<string, unknown>, keys: readonly string[]): boolean => keys.every((key) => typeof value[key] === 'number');
const isLines = (value: unknown): value is string[] => Array.isArray(value) && value.every((line) => typeof line === 'string');
const isHeals = (value: unknown): value is HealFile =>
  isObject(value) &&
  typeof value.generatedAt === 'string' &&
  Array.isArray(value.sets) &&
  value.sets.every((one) => isObject(one) && typeof one.set === 'string' && numbers(one, ['renames', 'repaired', 'gone', 'refused', 'heals', 'falseHeals']) && isLines(one.missed) && isLines(one.wrong)) &&
  isObject(value.renames) &&
  numbers(value.renames, ['runs', 'heals', 'falseHeals']) &&
  isLines(value.renames.wrong) &&
  isObject(value.hidden) &&
  numbers(value.hidden, ['runs', 'failed', 'other', 'passed']) &&
  isLines(value.hidden.list) &&
  isObject(value.accepted) &&
  numbers(value.accepted, ['runs', 'failed', 'passed']) &&
  isLines(value.accepted.list);

async function load(base: string): Promise<HealFile | null> {
  const response = await fetch(`${base}quality/heals.json`, { cache: 'no-store' });
  const data = response.ok && (response.headers.get('content-type') ?? '').includes('json') ? ((await response.json()) as unknown) : null;
  return isHeals(data) ? data : null;
}

const NAME: Record<string, StringKey> = { 'safety-first': 'qhSafetyFirst', safety: 'qhSafety', older: 'qhOlder', fresh: 'qhFresh' };

/** The false repairs of the very runs whose success stands in the row above it. */
export function falseHealsBeside(locale: Locale, base: string): HTMLElement {
  const line = h('p', { class: 'muted', 'data-testid': 'false-heals-beside' });
  void load(base).then(
    (data) => data && (line.textContent = t(locale, 'qhBeside', { wrong: data.renames.falseHeals, heals: data.renames.heals })),
    () => undefined,
  );
  return line;
}

export function healQuality(locale: Locale, base: string, dateText: (at: string) => string): HTMLElement {
  const tr = (key: StringKey, params?: Record<string, string | number>): string => t(locale, key, params);
  const box = h('div', { 'data-testid': 'quality-heals' });
  void load(base).then(
    (data) => {
      if (!data) return;
      const rows = h('tbody');
      const details = h('div', {});
      for (const one of data.sets) {
        const name = tr(NAME[one.set] ?? 'qhSet');
        const rate = one.heals === 0 ? 0 : Math.round((one.falseHeals / one.heals) * 1000) / 10;
        rows.append(h('tr', { 'data-set': one.set }, h('th', { scope: 'row' }, name), h('td', {}, h('strong', {}, tr('qhOf', { n: one.repaired, of: one.renames }))), h('td', { 'data-false': String(one.falseHeals) }, h('strong', {}, tr('qhOfRepairs', { n: one.falseHeals, of: one.heals, rate }))), h('td', {}, tr('qhOf', { n: one.refused, of: one.gone }))));
        const lines = [...one.wrong, ...one.missed];
        if (lines.length > 0) details.append(h('details', {}, h('summary', {}, `${name}: ${tr('qhMissed', { n: lines.length })}`), h('ul', { class: 'mini-steps' }, ...lines.map((line) => h('li', { dir: 'auto' }, line)))));
      }
      const found = [...data.renames.wrong, ...data.hidden.list, ...data.accepted.list];
      box.append(
        h('h2', {}, tr('qhTitle')),
        h('p', { class: 'muted' }, tr('qhIntro')),
        h('p', { class: 'muted' }, tr('qhDate', { date: dateText(data.generatedAt) })),
        h('div', { class: 'table-wrap', tabindex: '0', role: 'region', 'aria-label': tr('qhTitle') }, h('table', {}, h('thead', {}, h('tr', {}, ...(['qhSet', 'qhRepaired', 'qhFalse', 'qhStopped'] as const).map((key) => h('th', { scope: 'col' }, tr(key))))), rows)),
        h('p', { class: 'muted' }, tr('qhFirstNote')),
        details,
        h('p', { 'data-testid': 'quality-heals-renames' }, tr('qhRenames', { runs: data.renames.runs, heals: data.renames.heals, wrong: data.renames.falseHeals })),
        h('p', { 'data-testid': 'quality-heals-hidden' }, tr('qhHidden', { runs: data.hidden.runs, hidden: data.hidden.passed, failed: data.hidden.failed, other: data.hidden.other })),
        h('p', { 'data-testid': 'quality-heals-accepted' }, tr('qhAccepted', { runs: data.accepted.runs, failed: data.accepted.failed, passed: data.accepted.passed })),
      );
      if (found.length > 0) box.append(h('ul', { class: 'mini-steps' }, ...found.map((line) => h('li', { dir: 'auto' }, line))));
    },
    () => undefined,
  );
  return box;
}
