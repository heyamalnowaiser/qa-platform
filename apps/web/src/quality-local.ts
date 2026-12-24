import type { Locale } from '@qa/core';
import { reasonText, resultLabel, t, type StringKey } from './i18n';
import { h } from './ui';

/**
 * The Quality page's part about the local engine: the seeded-bug benchmark repeated in a real
 * browser, and what happened on real websites. Those two files are written by real runs
 * (`npm run benchmark:local`, `node scripts/prove-real-sites.mjs`), never typed in by hand.
 * The review of the findings is the one part a person wrote: each finding was opened against
 * the site and judged, and the page says so.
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
  explore: Phase & { pages?: string[]; stop?: string; siteLanguage?: string | null; findings?: number; findingsBeforeGrouping?: number | null };
  scenario: Phase & { suggested?: number; result?: string; reason?: string };
  built: Phase & { steps?: string[]; result?: string; reason?: string; evidencePicture?: boolean; weakChecks?: number; tries?: unknown[] };
  saved: Phase;
  replayed: Phase & { result?: string; reason?: string };
}
interface Judged {
  result?: string;
  reason?: string;
}
interface LoginRow {
  site: string;
  interface: Locale;
  built: Phase & { steps?: string[] };
  run: Phase & { waitedForApproval?: Judged & { approvalShown?: boolean }; afterApproval?: Judged & { weakChecks?: number } };
  code: Phase & { readsPasswordFromEnvironment?: boolean; holdsPassword?: boolean };
  saved: Phase;
  wrongExpectedText: Phase & Judged;
  replayed: Phase & Judged & { askedForPasswordAgain?: boolean };
  password?: { filesRead?: number; inProjectFolder?: boolean; inServerLog?: boolean | null; onScreenAtAnyPoint?: boolean; evidencePictures?: number };
  loginPressesApproved?: number;
}
interface SiteResults {
  generatedAt: string;
  loginRunAt?: string;
  sites: SiteRow[];
  login?: LoginRow[];
}
type Words = Record<Locale, string>;
interface ReviewNote {
  finding: string;
  seen: number;
  verdict: 'real' | 'false' | 'unclear';
  why: Words;
}
interface ReviewSite {
  site: string;
  beforeGrouping: number;
  findings: number;
  real: number;
  false: number;
  unclear: number;
  notes: ReviewNote[];
}
interface Review {
  reviewedAt: string;
  sites: ReviewSite[];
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

const isLogin = (value: unknown): value is LoginRow => isObject(value) && typeof value.site === 'string' && isPhase(value.built) && isPhase(value.run) && isPhase(value.code) && isPhase(value.saved) && isPhase(value.wrongExpectedText) && isPhase(value.replayed);
const isWords = (value: unknown): value is Words => isObject(value) && typeof value.en === 'string' && typeof value.ar === 'string';
function isReview(value: unknown): value is Review {
  if (!isObject(value) || typeof value.reviewedAt !== 'string' || !Array.isArray(value.sites)) return false;
  return value.sites.every(
    (row) =>
      isObject(row) &&
      typeof row.site === 'string' &&
      (['beforeGrouping', 'findings', 'real', 'false', 'unclear'] as const).every((key) => typeof row[key] === 'number') &&
      Array.isArray(row.notes) &&
      row.notes.every((note) => isObject(note) && typeof note.finding === 'string' && typeof note.seen === 'number' && (note.verdict === 'real' || note.verdict === 'false' || note.verdict === 'unclear') && isWords(note.why)),
  );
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

  /** Whether the check of a built test proves the press did something: its text was not on the screen before the press. */
  const checkStrength = (built: SiteRow['built']): HTMLElement | string => {
    if (typeof built.weakChecks !== 'number') return '';
    if (built.weakChecks > 0) return h('span', { class: 'tag weak', 'data-testid': 'quality-weak' }, tr('weakCheck'));
    return h('p', { class: 'muted', 'data-testid': 'quality-check-new' }, tr('qSiteCheckNew', { tries: built.tries?.length ?? 1 }));
  };

  const loginPart = (rows: LoginRow[], date: string): HTMLElement => {
    const body = h('tbody');
    for (const row of rows) {
      const password = row.password ?? {};
      const found = password.inProjectFolder === true || password.inServerLog === true || password.onScreenAtAnyPoint === true || row.code.holdsPassword === true;
      const steps = h('ol', { class: 'mini-steps' });
      for (const step of row.built.steps ?? []) steps.append(h('li', { dir: 'auto' }, step));
      body.append(
        h(
          'tr',
          { 'data-interface': row.interface },
          h('th', { scope: 'row' }, tr(row.interface === 'ar' ? 'qLoginArabic' : 'qLoginEnglish')),
          h('td', {}, row.built.ok ? steps : verdict(row.built)),
          h('td', {}, row.run.ok ? verdict({ ok: true, ...row.run.waitedForApproval }) : verdict(row.run)),
          h('td', {}, row.run.ok ? verdict({ ok: true, ...row.run.afterApproval }) : ''),
          h('td', {}, verdict(row.wrongExpectedText)),
          h('td', {}, row.replayed.ok && row.replayed.askedForPasswordAgain ? h('div', {}, h('p', { class: 'muted' }, tr('qLoginAsked')), verdict(row.replayed)) : verdict(row.replayed)),
          h('td', { 'data-testid': 'quality-password', 'data-found': String(found) }, h('span', { class: `pill ${found ? 'failed' : 'passed'}` }, tr(found ? 'qLoginFound' : 'qLoginNotFound')), h('p', { class: 'muted' }, tr('qLoginLooked', { files: password.filesRead ?? 0, pictures: password.evidencePictures ?? 0 }))),
        ),
      );
    }
    const presses = rows.reduce((sum, row) => sum + (row.loginPressesApproved ?? 0), 0);
    return h(
      'div',
      { 'data-testid': 'quality-login' },
      h('h2', {}, tr('qLoginTitle')),
      h('p', { class: 'muted' }, tr('qLoginIntro', { site: rows[0]?.site ?? '', presses })),
      h('p', { class: 'muted' }, tr('qSitesDate', { date })),
      h('div', { class: 'table-wrap', tabindex: '0', role: 'region', 'aria-label': tr('qLoginTitle') }, h('table', {}, h('thead', {}, h('tr', {}, ...(['qLoginInterface', 'qSiteBuilt', 'qLoginWaited', 'qLoginAfter', 'qLoginWrong', 'qSiteReplayed', 'qLoginPassword'] as const).map((key) => h('th', { scope: 'col' }, tr(key))))), body)),
      h('p', { class: 'muted' }, tr('qLoginLimits')),
    );
  };

  const reviewPart = (review: Review): HTMLElement => {
    const body = h('tbody');
    const details = h('div', {});
    for (const row of review.sites) {
      body.append(h('tr', { 'data-site': row.site }, h('th', { scope: 'row', dir: 'ltr' }, row.site), h('td', {}, String(row.beforeGrouping)), h('td', {}, h('strong', {}, String(row.findings))), h('td', {}, String(row.real)), h('td', {}, String(row.false)), h('td', {}, String(row.unclear))));
      const list = h('ul', { class: 'mini-steps wrap-long' });
      for (const note of row.notes) {
        const pill = note.verdict === 'real' ? 'failed' : note.verdict === 'false' ? 'passed' : 'inconclusive';
        list.append(h('li', {}, h('span', { class: `pill ${pill}` }, tr(note.verdict === 'real' ? 'qReviewReal' : note.verdict === 'false' ? 'qReviewFalse' : 'qReviewUnclear')), ' ', h('code', { dir: 'ltr' }, note.finding), ' ', h('span', { class: 'muted' }, tr('qReviewSeen', { n: note.seen })), h('p', { dir: 'auto' }, note.why[locale])));
      }
      details.append(h('details', {}, h('summary', { dir: 'auto' }, tr('qReviewEach', { site: row.site, n: row.notes.length })), list));
    }
    return h(
      'div',
      { 'data-testid': 'quality-findings' },
      h('h2', {}, tr('qReviewTitle')),
      h('p', { class: 'muted' }, tr('qReviewIntro')),
      h('p', { class: 'muted' }, tr('qReviewDate', { date: dateText(review.reviewedAt) })),
      h('div', { class: 'table-wrap', tabindex: '0', role: 'region', 'aria-label': tr('qReviewTitle') }, h('table', {}, h('thead', {}, h('tr', {}, ...(['qSiteName', 'qReviewBefore', 'qReviewAfter', 'qReviewReal', 'qReviewFalse', 'qReviewUnclear'] as const).map((key) => h('th', { scope: 'col' }, tr(key))))), body)),
      details,
    );
  };

  /** What an independent check found after the first report of this stage, and what was done about each. */
  const gaps = h('div', { 'data-testid': 'quality-gaps' }, h('h2', {}, tr('qGapsTitle')), h('p', { class: 'muted' }, tr('qGapsIntro')));
  const gapList = h('ol', { class: 'mini-steps' });
  for (const n of [1, 2, 3] as const) gapList.append(h('li', {}, h('strong', {}, tr(`qGap${n}`)), h('p', {}, tr(`qGap${n}Before`)), h('p', {}, tr(`qGap${n}After`))));
  gaps.append(gapList, h('p', { class: 'muted' }, tr('qGapsStill')));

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
            h('td', {}, row.explore.ok ? h('div', {}, tr('qSitePages', { n: row.explore.pages?.length ?? 0 }), typeof row.explore.findings === 'number' ? h('p', { class: 'muted' }, tr('qSiteFindings', { n: row.explore.findings, raw: row.explore.findingsBeforeGrouping ?? row.explore.findings })) : '') : verdict(row.explore)),
            h('td', {}, row.scenario.ok ? h('span', {}, tr('qSiteSuggested', { n: row.scenario.suggested ?? 0 }), ' ', verdict(row.scenario)) : verdict(row.scenario)),
            h('td', {}, row.built.ok ? h('div', {}, steps, verdict(row.built), ' ', checkStrength(row.built)) : verdict(row.built)),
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
      const login = (data.login ?? []).filter(isLogin);
      if (login.length > 0) box.append(loginPart(login, dateText(typeof data.loginRunAt === 'string' ? data.loginRunAt : data.generatedAt)));
      // The review and the list of gaps come last, in this order, whichever file arrives first.
      void read(`${base}quality/findings-review.json`).then(
        (review) => {
          if (isReview(review)) box.append(reviewPart(review));
          box.append(gaps);
        },
        () => box.append(gaps),
      );
    },
    () => undefined,
  );
  return box;
}
