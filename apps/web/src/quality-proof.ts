import type { Locale } from '@qa/core';
import { t, type StringKey } from './i18n';
import { h } from './ui';

/**
 * The Quality page's part about "Prove it can fail". The file is written by a real run
 * (`npm run benchmark:proof`), never typed in by hand, and shows wrong answers as they are.
 */
const ANSWERS = ['proven', 'weak', 'not-proven'] as const;
type Answer = (typeof ANSWERS)[number];
type Counts = Record<Answer, number>;
interface ProofFile {
  generatedAt: string;
  browser: string;
  set: Array<{ known: Answer; cases: number; lab: Counts; local: Counts }>;
  wrong: string[];
  behaviours: { tests: number; lab: Counts; local: Counts };
  differ: string[];
}
const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;
const isCounts = (value: unknown): value is Counts => isObject(value) && ANSWERS.every((key) => typeof value[key] === 'number');
const isLines = (value: unknown): value is string[] => Array.isArray(value) && value.every((line) => typeof line === 'string');
const isProof = (value: unknown): value is ProofFile =>
  isObject(value) &&
  typeof value.generatedAt === 'string' &&
  typeof value.browser === 'string' &&
  Array.isArray(value.set) &&
  value.set.every((row) => isObject(row) && ANSWERS.includes(row.known as Answer) && typeof row.cases === 'number' && isCounts(row.lab) && isCounts(row.local)) &&
  isLines(value.wrong) &&
  isLines(value.differ) &&
  isObject(value.behaviours) &&
  typeof value.behaviours.tests === 'number' &&
  isCounts(value.behaviours.lab) &&
  isCounts(value.behaviours.local);

const KNOWN: Record<Answer, StringKey> = { proven: 'qpStrong', weak: 'qpWeak', 'not-proven': 'qpNone' };

export function proofQuality(locale: Locale, base: string, dateText: (at: string) => string): HTMLElement {
  const tr = (key: StringKey, params?: Record<string, string | number>): string => t(locale, key, params);
  const box = h('div', { 'data-testid': 'quality-proof' });
  void fetch(`${base}quality/proof.json`, { cache: 'no-store' })
    .then(async (response) => (response.ok && (response.headers.get('content-type') ?? '').includes('json') ? ((await response.json()) as unknown) : null))
    .then((data) => {
      if (!isProof(data)) return;
      const rows = h('tbody');
      for (const row of data.set) {
        rows.append(h('tr', { 'data-known': row.known }, h('th', { scope: 'row' }, tr(KNOWN[row.known])), h('td', {}, String(row.cases)), h('td', {}, h('strong', {}, String(row.lab[row.known]))), h('td', {}, h('strong', {}, String(row.local[row.known]))), h('td', {}, String(row.cases * 2 - row.lab[row.known] - row.local[row.known]))));
      }
      const seen = data.behaviours;
      box.append(
        h('h2', {}, tr('qpTitle')),
        h('p', { class: 'muted' }, tr('qpIntro')),
        h('p', { class: 'muted' }, tr('qLocalDate', { date: dateText(data.generatedAt), browser: data.browser })),
        h('div', { class: 'table-wrap', tabindex: '0', role: 'region', 'aria-label': tr('qpTitle') }, h('table', {}, h('thead', {}, h('tr', {}, ...(['qpKnown', 'qpCases', 'qpLab', 'qpLocal', 'qpWrong'] as const).map((key) => h('th', { scope: 'col' }, tr(key))))), rows)),
        h('p', { 'data-testid': 'quality-proof-seen' }, tr('qpSeen', { n: seen.tests, proven: seen.lab.proven, weak: seen.lab.weak, none: seen.lab['not-proven'], differ: data.differ.length })),
        h('p', { class: 'muted' }, tr('qpLimits')),
      );
      const lines = [...data.wrong, ...data.differ];
      if (lines.length > 0) box.append(h('details', {}, h('summary', {}, tr('qFailures', { n: lines.length })), h('ul', { class: 'mini-steps' }, ...lines.map((line) => h('li', { dir: 'auto' }, line)))));
    })
    .catch(() => undefined);
  return box;
}
