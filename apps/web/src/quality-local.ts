import type { Locale } from '@qa/core';
import { reasonText, resultLabel, t, type StringKey } from './i18n';
import { h } from './ui';

/**
 * The Quality page's part about the local engine: the seeded-bug benchmark repeated in a real
 * browser, and what happened on real websites. Both files are written by real runs
 * (`npm run benchmark:local`, `node scripts/prove-real-sites.mjs`); nothing here is typed in by hand.
 */

interface EngineRow {
  kind: 'clean' | 'bug' | 'harmless';
  runs: number;
  same: number;
}
interface EngineResults {
  generatedAt: string;
  browser: string;
  totals: { bugs: number; harmless: number };
  compared: EngineRow[];
  bugsMissed: { lab: string[]; local: string[] };
  differences: string[];
}
interface Phase {
  ok: boolean;
  problem?: string;
}
interface SiteRow {
  site: string;
  interface: Locale;
  explore: Phase & { pages?: string[]; stop?: string; siteLanguage?: string | null };
  scenario: Phase & { suggested?: number; result?: string; reason?: string };
  built: Phase & { steps?: string[]; result?: string; reason?: string; evidencePicture?: boolean };
  saved: Phase;
  replayed: Phase & { result?: string; reason?: string };
}
interface SiteResults {
  generatedAt: string;
  sites: SiteRow[];
}

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;
const isPhase = (value: unknown): value is Phase => isObject(value) && typeof value.ok === 'boolean';

function isEngine(value: unknown): value is EngineResults {
  if (!isObject(value) || typeof value.generatedAt !== 'string' || typeof value.browser !== 'string' || !Array.isArray(value.compared) || !Array.isArray(value.differences) || !isObject(value.bugsMissed) || !isObject(value.totals)) return false;
  return value.compared.every((row) => isObject(row) && typeof row.kind === 'string' && typeof row.runs === 'number' && typeof row.same === 'number') && Array.isArray(value.bugsMissed.local) && value.differences.every((line) => typeof line === 'string');
}
function isSites(value: unknown): value is SiteResults {
  if (!isObject(value) || typeof value.generatedAt !== 'string' || !Array.isArray(value.sites)) return false;
  return value.sites.every((row) => isObject(row) && typeof row.site === 'string' && isPhase(row.explore) && isPhase(row.scenario) && isPhase(row.built) && isPhase(row.saved) && isPhase(row.replayed));
}

async function read(url: string): Promise<unknown> {
  const response = await fetch(url, { cache: 'no-store' });
  if (!response.ok || !(response.headers.get('content-type') ?? '').includes('json')) return null;
  return (await response.json()) as unknown;
}

const KIND: Record<EngineRow['kind'], StringKey> = { clean: 'qLocalClean', bug: 'qLocalBug', harmless: 'qLocalHarmless' };
const RESULTS = new Set(['passed', 'failed', 'inconclusive', 'blocked']);

export function localQuality(locale: Locale, base: string, dateText: (at: string) => string): HTMLElement {
  const tr = (key: StringKey, params?: Record<string, string | number>): string => t(locale, key, params);
  const box = h('div', { class: 'quality-local', 'data-testid': 'quality-local' });

  const verdict = (phase: Phase & { result?: string; reason?: string }): HTMLElement => {
    if (!phase.ok) return h('span', { dir: 'auto' }, h('span', { class: 'pill failed' }, tr('qSiteDidNotWork')), ' ', phase.problem ?? '');
    if (!phase.result || !RESULTS.has(phase.result)) return h('span', { class: 'pill passed' }, tr('qSiteWorked'));
    const result = phase.result as 'passed' | 'failed' | 'inconclusive' | 'blocked';
    const cell = h('span', {}, h('span', { class: `pill ${result}` }, resultLabel(locale, result)));
    // Anything but a pass is explained in the engine's own words, not smoothed over.
    if (result !== 'passed' && phase.reason) cell.append(' ', h('span', { class: 'muted' }, reasonText(locale, phase.reason as Parameters<typeof reasonText>[1])));
    return cell;
  };

  void read(`${base}quality/local-engine.json`).then(
    (data) => {
      if (!isEngine(data)) return;
      const rows = h('tbody');
      for (const row of data.compared) rows.append(h('tr', { 'data-kind': row.kind }, h('td', {}, tr(KIND[row.kind] ?? 'qLocalClean')), h('td', {}, String(row.runs)), h('td', {}, h('strong', {}, String(row.same))), h('td', {}, String(row.runs - row.same))));
      const part = h(
        'div',
        { 'data-testid': 'quality-engine' },
        h('h2', {}, tr('qLocalTitle')),
        h('p', { class: 'muted' }, tr('qLocalIntro')),
        h('p', { class: 'muted' }, tr('qLocalDate', { date: dateText(data.generatedAt), browser: data.browser })),
        h('div', { class: 'table-wrap', tabindex: '0', role: 'region', 'aria-label': tr('qLocalTitle') }, h('table', {}, h('thead', {}, h('tr', {}, ...(['qLocalKind', 'qLocalRuns', 'qLocalSame', 'qLocalDifferent'] as const).map((key) => h('th', { scope: 'col' }, tr(key))))), rows)),
        h('p', { 'data-testid': 'quality-engine-missed' }, tr('qLocalMissed', { n: data.bugsMissed.local.length, bugs: data.totals.bugs })),
      );
      if (data.differences.length > 0) {
        const list = h('ul', { class: 'mini-steps' });
        for (const line of data.differences.slice(0, 20)) list.append(h('li', { dir: 'auto' }, line));
        part.append(h('details', {}, h('summary', {}, tr('qFailures', { n: data.differences.length })), list));
      }
      box.prepend(part);
    },
    () => undefined,
  );

  void read(`${base}quality/real-sites.json`).then(
    (data) => {
      if (!isSites(data)) return;
      const rows = h('tbody');
      for (const row of data.sites) {
        const steps = h('ol', { class: 'mini-steps' });
        for (const step of row.built.steps ?? []) steps.append(h('li', { dir: 'auto' }, step));
        rows.append(
          h(
            'tr',
            { 'data-site': row.site },
            h('th', { scope: 'row', dir: 'ltr' }, row.site),
            h('td', {}, row.explore.ok ? tr('qSitePages', { n: row.explore.pages?.length ?? 0 }) : verdict(row.explore)),
            h('td', {}, row.scenario.ok ? h('span', {}, tr('qSiteSuggested', { n: row.scenario.suggested ?? 0 }), ' ', verdict(row.scenario)) : verdict(row.scenario)),
            h('td', {}, row.built.ok ? h('div', {}, steps, verdict(row.built)) : verdict(row.built)),
            h('td', {}, verdict(row.saved)),
            h('td', {}, verdict(row.replayed)),
          ),
        );
      }
      box.append(
        h(
          'div',
          { 'data-testid': 'quality-sites' },
          h('h2', {}, tr('qSitesTitle')),
          h('p', { class: 'muted' }, tr('qSitesIntro')),
          h('p', { class: 'muted' }, tr('qSitesDate', { date: dateText(data.generatedAt) })),
          h('div', { class: 'table-wrap', tabindex: '0', role: 'region', 'aria-label': tr('qSitesTitle') }, h('table', {}, h('thead', {}, h('tr', {}, ...(['qSiteName', 'qSiteExplored', 'qSiteScenario', 'qSiteBuilt', 'qSiteSaved', 'qSiteReplayed'] as const).map((key) => h('th', { scope: 'col' }, tr(key))))), rows)),
          h('p', { class: 'muted' }, tr('qSitesLimits')),
        ),
      );
    },
    () => undefined,
  );
  return box;
}
