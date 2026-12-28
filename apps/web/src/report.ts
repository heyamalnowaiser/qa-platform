import { hideSecrets, type Locale, type Result, type Step } from '@qa/core';
import { bugAnswerLabel, bugAnswerWhy, BUG_TONE, criticCounts, criticLimits, critiqueOf, findingLine, checkName, checkNote, coverageOf, ENOUGH_RUNS, issueTitle, failuresOf, twinsOf, personasOf, resultLabel, stamp as plainStamp, steadinessOf, trendOf, type CoverRow, type CoverState, type Tally } from '@qa/reports';
import { sayStep, secretByName } from '@qa/authoring';
import { exportBox, hiddenValues } from './exports';
import { healLines } from './heals';
import { t, type StringKey } from './i18n';
import { failurePill, failuresFound } from './failures';
import { twinPill, twinsFound } from './twins';
import { personaFound, personaPill } from './personas';
import { trustAbout, trustView } from './trust';
import { currentProfile, currentProject, lexiconFor, workspace } from './session';
import { h } from './ui';
import { adviceView } from './advice';
import { situationSay } from '@qa/reports';
import { situationList } from './situations';
import { strictBox } from './strict';
import { homeSummary, latestChecks, savedBugAnswer, standingOf } from './workspace';

/** One report to read or print: only what is stored, and "not enough" where there is too little. */

/** A date keeps its own order inside an Arabic sentence. */
const stamp = (at: number): string => `\u2066${plainStamp(at)}\u2069`;

const RESULTS: readonly Result[] = ['passed', 'failed', 'inconclusive', 'blocked'];
const COVER: Record<CoverState, [StringKey, string]> = { passed: ['rpCovPassed', 'passed'], failed: ['rpCovFailed', 'failed'], unclear: ['rpCovUnclear', 'inconclusive'], partly: ['rpCovPartly', 'inconclusive'], 'not-run': ['rpCovNotRun', ''], nothing: ['rpCovNothing', ''] };
export function reportPage(locale: Locale, rerender: () => void): HTMLElement {
  const tr = (key: StringKey, params?: Record<string, string | number>): string => t(locale, key, params);
  const ws = workspace.value;
  const profile = currentProfile();
  const project = currentProject();
  const hidden = hiddenValues();
  // A test's own title may quote the password it types. This page is made to be printed and passed on.
  const safe = (text: string): string => hideSecrets(text, hidden);
  const summary = homeSummary(ws, profile.id);
  const cover = coverageOf(ws, profile.id);
  const critique = critiqueOf(ws, profile.id);
  const trend = trendOf(ws, profile.id);
  const steady = steadinessOf(ws, profile.id);
  const checks = latestChecks(ws, profile.id).sort((a, b) => a.address.localeCompare(b.address) || a.kind.localeCompare(b.kind));
  const table = (name: string, head: string[], rows: HTMLElement[], testId: string): HTMLElement => h('div', { class: 'table-wrap', tabindex: '0', role: 'region', 'aria-label': name, 'data-testid': testId }, h('table', {}, h('thead', {}, h('tr', {}, ...head.map((text) => h('th', { scope: 'col' }, text)))), h('tbody', {}, ...rows)));
  const section = (key: StringKey, ...inside: Array<HTMLElement | null>): HTMLElement => h('section', { class: 'report-part' }, h('h2', {}, tr(key)), ...inside);
  const pill = (state: CoverState): HTMLElement => h('span', { class: `pill ${COVER[state][1]}`, 'data-cover': state }, tr(COVER[state][0]));
  const tally = (counts: Tally): string => {
    const said = [...RESULTS.filter((result) => counts[result] > 0).map((result) => `${resultLabel(locale, result)} ${counts[result]}`), ...(counts.none > 0 ? [`${tr('rpNotRun')} ${counts.none}`] : [])];
    return said.length > 0 ? said.join(locale === 'ar' ? '، ' : ', ') : '-';
  };

  /* ---------- Coverage ---------- */
  const coverRow = (name: HTMLElement, row: CoverRow, cls = ''): HTMLElement => h('tr', { class: cls }, h('th', { scope: 'row' }, name), h('td', {}, pill(row.state)), h('td', {}, tally(row.machine)), h('td', {}, tally(row.person)));
  const coverRows = cover.features.flatMap((one) => [coverRow(h('strong', { dir: 'auto' }, safe(one.feature.name)), one), ...one.requirements.map((row) => coverRow(h('span', { class: 'req' }, ...(row.requirement.ref ? [h('bdi', {}, safe(row.requirement.ref)), ': '] : []), h('bdi', {}, safe(row.requirement.text))), row, 'req-row'))]);

  /* ---------- Trend: a table whose bars are drawn from the same numbers ---------- */
  const most = Math.max(1, ...trend.days.map((day) => day.runs));
  const trendRows = trend.days.map((day) => {
    const bar = h('div', { class: 'bar', 'aria-hidden': 'true', style: `inline-size:${((day.runs / most) * 100).toFixed(1)}%` });
    for (const result of RESULTS) if (day[result] > 0) bar.append(h('span', { class: `bar-${result}`, style: `flex-grow:${day[result]}`, title: `${resultLabel(locale, result)}: ${day[result]}` }));
    return h('tr', {}, h('th', { scope: 'row' }, h('bdi', { dir: 'ltr' }, day.day)), h('td', { class: 'bar-cell' }, bar), ...RESULTS.map((result) => h('td', { class: 'num' }, String(day[result]))));
  });
  const legend = (result: Result): string => resultLabel(locale, result);
  const trendTable = h('div', { class: 'table-wrap', tabindex: '0', role: 'region', 'aria-label': tr('rpTrend'), 'data-testid': 'report-trend' }, h('table', {}, h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, tr('rpDay')), h('th', { scope: 'col' }, tr('rpRuns')), ...RESULTS.map((result) => h('th', { scope: 'col', class: 'num' }, h('span', { class: `key bar-${result}`, 'aria-hidden': 'true' }), legend(result))))), h('tbody', {}, ...trendRows)));

  const steadyRows = steady.map((one) =>
    h('tr', { 'data-steady': one.state }, h('th', { scope: 'row', dir: 'auto' }, safe(one.test.title)), h('td', { class: 'num' }, String(one.runs)), h('td', {}, one.state === 'not-enough' ? tr('rpFew', { n: one.runs, least: ENOUGH_RUNS }) : one.state === 'steady' ? tr('rpSteady') : tr('rpChanges', { n: one.changes, d: one.disagreed }))),
  );

  const tried = ws.tests.filter((one) => one.appId === profile.id && personasOf(one).length > 0);
  const twins = ws.tests.filter((one) => one.appId === profile.id && twinsOf(one));
  const broken = ws.tests.filter((one) => one.appId === profile.id && failuresOf(one));
  const secretName = secretByName(lexiconFor(profile, locale));
  const sayHere = (step: Step): string => safe(sayStep(profile, locale, step, step.kind === 'fill' && (step.secret !== undefined || secretName(step.target.name))));
  const issues = summary.broken.issues;
  const fromBugs = ws.tests.filter((one) => one.appId === profile.id && one.fromBug);
  const print = h('button', { type: 'button', class: 'primary', 'data-testid': 'report-print' }, tr('rpPrint'));
  print.addEventListener('click', () => window.print());
  const situations = situationList(locale, null);
  const byHand = ws.cases.filter((one) => one.appId === profile.id).length;

  return h(
    'section',
    { class: 'page wide report', 'aria-labelledby': 'report-title', 'data-testid': 'report' },
    h('h1', { id: 'report-title' }, tr('rpTitle', { app: profile.names[locale] })),
    h('p', { class: 'muted' }, project ? h('bdi', { dir: 'ltr' }, project.info.origin + project.info.startPath) : tr('rpDemo'), ` \u00B7 ${tr('rpMade', { at: stamp(Date.now()) })}`),
    h('div', { class: 'chips no-print' }, print),
    h('p', { class: 'muted no-print' }, tr('rpPrintHint')),
    section('homeRelease', adviceView(locale, 'report-release', rerender), h('p', {}, tr('homeCounts', summary.counts)), h('p', {}, tr('rpByHand', { n: byHand, open: summary.needsYou.byHandOpen.length, bad: summary.needsYou.byHandBad.length }))),
    section(
      'rpBugs',
      summary.broken.tests.length === 0 ? null : h('div', { 'data-testid': 'report-failed-tests' }, h('p', {}, h('strong', {}, tr('homeBrokenTests', { n: summary.broken.tests.length }))), h('ul', { class: 'mini-steps' }, ...summary.broken.tests.map((one) => h('li', { dir: 'auto' }, safe(one.title))))),
      issues.length === 0
        ? h('p', { class: 'state', 'data-testid': 'report-no-bugs' }, tr('rpNoBugs'))
        : table(tr('rpBugs'), [tr('rpWhat'), tr('severity'), tr('rpSeen'), tr('rpLast')], issues.map((issue) => h('tr', {}, h('th', { scope: 'row', dir: 'auto' }, safe(issueTitle(locale, issue)), issue.kind === 'manual' ? h('span', { class: 'tag' }, tr('mByPerson')) : null), h('td', {}, issue.severity ? tr(({ high: 'prioHigh', medium: 'prioMedium', low: 'prioLow' } as const)[issue.severity]) : '-'), h('td', { class: 'num' }, String(issue.count)), h('td', {}, stamp(issue.lastSeen)))), 'report-bugs'),
    ),
    ...(fromBugs.length === 0
      ? []
      : [
          section(
            'bgReportTitle',
            table(tr('bgReportTitle'), [tr('runsTest'), tr('rpWhat'), tr('rpAnswer')], fromBugs.map((one) => {
              const changed = standingOf(one) === 'changed';
              const bug = changed ? null : savedBugAnswer(one);
              const issue = ws.issues.find((each) => each.id === one.fromBug?.issueId);
              return h('tr', { 'data-bug': bug ?? '' }, h('th', { scope: 'row', dir: 'auto' }, safe(one.title)), h('td', { dir: 'auto' }, issue ? safe(issueTitle(locale, issue)) : tr('bgNoIssue')), h('td', {}, h('span', { class: `pill ${bug ? BUG_TONE[bug] : ''}` }, bug ? bugAnswerLabel(locale, bug) : tr(changed ? 'libChanged' : 'libNever')), bug ? h('div', { class: 'muted' }, bugAnswerWhy(locale, bug)) : null));
            }), 'report-from-bugs'),
          ),
        ]),
    section(
      'rpCover',
      ...(cover.features.length === 0
        ? [h('p', { class: 'state', 'data-testid': 'report-no-features' }, tr('rpNoFeatures'), ' ', h('a', { href: '#/manual' }, tr('mTitle')))]
        : [h('p', { 'data-testid': 'report-cover-counts' }, tr('rpCoverCounts', cover.requirements)), table(tr('rpCover'), [tr('mFeature'), tr('rpState'), tr('rpMachine'), tr('rpPerson')], coverRows, 'report-cover')]),
      cover.unlinked.tests + cover.unlinked.cases > 0 ? h('p', { class: 'muted' }, tr('rpUnlinked', cover.unlinked)) : null,
    ),
    ...(cover.requirements.total === 0
      ? []
      : [
          section(
            'crReport',
            h('p', { 'data-testid': 'report-critic', 'data-findings': String(critique.findings.length) }, criticCounts(locale, critique)),
            critique.findings.length === 0 ? null : h('div', {}, h('p', {}, h('strong', {}, tr('crReportLines', { n: critique.findings.length }))), h('ul', { class: 'mini-steps', 'data-testid': 'report-critic-list' }, ...critique.findings.map((one) => h('li', { dir: 'auto' }, safe(findingLine(locale, one)))))),
            h('p', { class: 'muted' }, tr('crReportHow')),
            h('p', { class: 'muted' }, tr('crLimits'), ':'),
            h('ul', { class: 'mini-steps' }, ...criticLimits(locale).map((one) => h('li', { class: 'muted' }, one))),
          ),
        ]),
    section('rpTrend', trend.runs === 0 ? h('p', { class: 'state', 'data-testid': 'report-no-runs' }, tr('rpNoRuns')) : trendTable, trend.runs > 0 && !trend.enough ? h('p', { class: 'honest', 'data-testid': 'report-few-runs' }, tr('rpFewRuns', { n: trend.runs, least: ENOUGH_RUNS })) : null),
    section('rpSteadyTitle', steady.length === 0 ? h('p', { class: 'state' }, tr('rpNoTests')) : table(tr('rpSteadyTitle'), [tr('runsTest'), tr('rpRuns'), tr('rpAnswer')], steadyRows, 'report-steady'), steady.some((one) => one.state === 'changes') ? h('p', { class: 'muted' }, tr('rpChangesNote')) : null),
    section('trReport', steady.length === 0 ? h('p', { class: 'state' }, tr('rpNoTests')) : trustAbout(locale), ...steady.map((one) => h('div', { class: 'trust-row' }, h('h3', { dir: 'auto' }, safe(one.test.title)), trustView(locale, one.test, true)))),
    ...(tried.length === 0
      ? []
      : [section('psTitle', h('p', { class: 'muted' }, tr('psRules')), ...tried.map((one) => h('div', { class: 'trust-row', 'data-testid': 'report-persona' }, h('h3', { dir: 'auto' }, safe(one.title)), ...personasOf(one).map((report) => h('div', {}, personaPill(locale, one, report), h('span', { class: 'muted' }, ` ${stamp(report.at)}`), personaFound(locale, one, report, sayHere)))))) ]),
    ...(twins.length === 0
      ? []
      : [section('twTitle', h('p', { class: 'muted' }, tr('twRules')), ...twins.flatMap((one) => { const report = twinsOf(one); return report ? [h('div', { class: 'trust-row', 'data-testid': 'report-twins' }, h('h3', { dir: 'auto' }, safe(one.title)), twinPill(locale, one, report), h('span', { class: 'muted' }, ` ${stamp(report.at)}`), twinsFound(locale, one, report, sayHere))] : []; }))]),
    ...(broken.length === 0
      ? []
      : [section('fsTitle', h('p', { class: 'muted' }, tr('fsRules')), ...broken.flatMap((one) => { const report = failuresOf(one); return report ? [h('div', { class: 'trust-row', 'data-testid': 'report-failures' }, h('h3', { dir: 'auto' }, safe(one.title)), failurePill(locale, one, report), h('span', { class: 'muted' }, ` ${stamp(report.at)}`), failuresFound(locale, one, report, sayHere))] : []; }))]),
    situations ? h('section', { 'data-testid': 'report-situations' }, h('h2', {}, situationSay(locale, 'title')), situations) : null,
    strictBox(locale, null),
    section('hlTitle', healLines(locale)),
    section(
      'ckTitle',
      checks.length === 0
        ? h('p', { class: 'state', 'data-testid': 'report-no-checks' }, tr('ckEmpty'))
        : table(tr('ckTitle'), [tr('ckKind'), tr('ckPage'), tr('runsResult'), tr('rpWhy')], checks.map((check) => h('tr', {}, h('th', { scope: 'row' }, checkName(locale, check.kind)), h('td', {}, h('bdi', { dir: 'ltr', class: 'path' }, check.address || '/'), h('span', { class: 'muted block' }, `${tr('ckWidthOf', { n: check.width })} \u00B7 ${stamp(check.at)}`)), h('td', {}, h('span', { class: `pill ${check.result}` }, resultLabel(locale, check.result))), h('td', {}, safe(checkNote(locale, check.why)), check.problems[0] ? h('span', { class: 'muted block', dir: 'auto' }, safe(checkNote(locale, check.problems[0]))) : null))), 'report-checks'),
    ),
    section('rpAbout', h('ul', { class: 'mini-steps' }, h('li', {}, tr('rpAbout1')), h('li', {}, tr('rpAbout2')), h('li', {}, tr('rpAbout3')), h('li', {}, tr('rpAbout4')))),
    h('div', { class: 'no-print' }, exportBox(locale)),
  );
}
