import type { Locale, TestCase } from '@qa/core';
import { buildTestCase, understand, type GlossaryEntry } from '@qa/language';
import { coverPicker, type Covers } from './cover';
import { bugAnswerLabel, BUG_TONE } from '@qa/reports';
import { DEMO_PASSWORDS, EXAMPLE_VALUES, exportBox, saveFile } from './exports';
import { LATER, measureLabel, noteText, resultLabel, t, type StringKey } from './i18n';
import { checksRunning } from './checks';
import { adviceView } from './advice';
import { isRunning, labApi } from './lab';
import { failureTrial } from './failures';
import { twinTrial } from './twins';
import { personaBox, personaRunning } from './personas';
import { failureQuality } from './quality-failures';
import { twinQuality } from './quality-twins';
import { changeQuality } from './quality-changes';
import { trialBox } from './trial';
import { changesBox } from './changes';
import { strictBox } from './strict';
import { situationBox } from './situations';
import { proofBox, proofRunning } from './prove';
import { allPictures, dropPictures, pictures } from './pictures';
import { SAMPLES, STARTER_IDS } from './samples';
import { isLocal } from './local';
import { finalQuality } from './quality-final';
import { heldOutQuality } from './quality-held';
import { localQuality } from './quality-local';
import { falseHealsBeside, healQuality } from './quality-heals';
import { criticQuality } from './quality-critic';
import { personaQuality } from './quality-personas';
import { proofQuality } from './quality-proof';
import { healBox } from './heals';
import { trustAbout, trustView } from './trust';
import { currentProfile, currentProject, lexiconFor, workspace } from './session';
import { h } from './ui';
import { exportWorkspace, homeSummary, importWorkspace, picturesOf, savedBugAnswer, speaksFor, standingOf, type ImportFile, type SavedTest } from './workspace';

interface CloudTest {
  title: string;
  status: string;
  durationMs: number;
  screenshot?: string;
}
interface CloudSuite {
  id: string;
  tests: CloudTest[];
}
export interface CloudResults {
  generatedAt: string;
  commit: string;
  commitUrl: string;
  runUrl: string;
  suites: CloudSuite[];
  totals: { passed: number; failed: number; other: number; total: number };
}

const SAFE_SHOT = /^evidence\/[\w.-]+\.png$/;
const SAFE_GITHUB = /^https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/(?:commit\/[0-9a-f]{7,40}|actions\/runs\/\d+)$/;

function isCloudResults(value: unknown): value is CloudResults {
  if (typeof value !== 'object' || value === null) return false;
  const v = value as Partial<CloudResults>;
  return typeof v.generatedAt === 'string' && typeof v.commit === 'string' && Array.isArray(v.suites) && typeof v.totals === 'object' && v.totals !== null;
}

function renderResults(locale: Locale, base: string, data: CloudResults): HTMLElement {
  const date = new Date(data.generatedAt);
  const dateText = Number.isNaN(date.getTime()) ? data.generatedAt : new Intl.DateTimeFormat(locale === 'ar' ? 'ar-SA-u-ca-gregory-nu-latn' : 'en-GB', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC' }).format(date) + ' UTC';
  const meta = h(
    'dl',
    { class: 'meta' },
    h('div', {}, h('dt', {}, t(locale, 'runsDate')), h('dd', { 'data-testid': 'cloud-date' }, dateText)),
    h('div', {}, h('dt', {}, t(locale, 'runsCommit')), h('dd', {}, SAFE_GITHUB.test(data.commitUrl) ? h('a', { href: data.commitUrl, rel: 'noopener', 'data-testid': 'cloud-commit' }, data.commit.slice(0, 7)) : data.commit.slice(0, 7))),
  );
  const box = h('div', { class: 'runs' }, meta, h('p', { class: 'totals', 'data-testid': 'cloud-totals' }, t(locale, 'runsTotals', data.totals)));
  if (SAFE_GITHUB.test(data.runUrl)) box.append(h('p', {}, h('a', { href: data.runUrl, rel: 'noopener' }, t(locale, 'runsLink'))));
  const body = h('tbody');
  for (const suite of data.suites) {
    for (const test of suite.tests) {
      const status = ['passed', 'failed', 'flaky', 'skipped'].includes(test.status) ? test.status : 'other';
      const shot = test.screenshot && SAFE_SHOT.test(test.screenshot) ? h('a', { href: `${base}cloud/${test.screenshot}` }, t(locale, 'runsScreenshot')) : null;
      body.append(
        h(
          'tr',
          {},
          h('td', { dir: 'auto' }, test.title, suite.id === 'generated' ? h('span', { class: 'tag' }, t(locale, 'runsGenerated')) : null),
          h('td', {}, h('span', { class: `pill ${status === 'passed' ? 'passed' : status === 'failed' ? 'failed' : 'inconclusive'}` }, test.status)),
          h('td', {}, t(locale, 'ms', { n: Math.round(test.durationMs) })),
          h('td', {}, shot),
        ),
      );
    }
  }
  box.append(
    h('div', { class: 'table-wrap', tabindex: '0', role: 'region', 'aria-label': t(locale, 'runsTable') }, h('table', {}, h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, t(locale, 'runsTest')), h('th', { scope: 'col' }, t(locale, 'runsResult')), h('th', { scope: 'col' }, t(locale, 'runsTime')), h('th', { scope: 'col' }, t(locale, 'runsScreenshot')))), body)),
    h('p', { class: 'muted' }, t(locale, 'runsWebOnly')),
  );
  return box;
}

export function runsPage(locale: Locale, base: string): HTMLElement {
  const slot = h('div', { 'aria-live': 'polite' }, h('p', { class: 'state' }, t(locale, 'runsLoading')));
  const page = h('section', { class: 'page', 'aria-labelledby': 'runs-title' }, h('h1', { id: 'runs-title' }, t(locale, 'runsTitle')), h('p', { class: 'lead' }, t(locale, 'runsIntro')), slot);
  fetch(`${base}cloud/results.json`, { cache: 'no-store' })
    .then(async (response) => {
      if (response.status === 404) return null;
      if (!response.ok) throw new Error(String(response.status));
      const type = response.headers.get('content-type') ?? '';
      if (!type.includes('json')) return null;
      return (await response.json()) as unknown;
    })
    .then((data) => {
      if (data === null) slot.replaceChildren(h('p', { class: 'state', 'data-testid': 'cloud-empty' }, t(locale, 'runsEmpty')));
      else if (isCloudResults(data)) slot.replaceChildren(renderResults(locale, base, data));
      else throw new Error('unexpected shape');
    })
    .catch(() => {
      slot.replaceChildren(h('p', { class: 'state error', role: 'alert' }, t(locale, 'runsError')));
    });
  return page;
}

export function laterPage(locale: Locale): HTMLElement {
  const list = h('ul', { class: 'later' });
  for (const item of LATER) {
    list.append(h('li', {}, item[locale === 'ar' ? 1 : 0]));
  }
  return h('section', { class: 'page', 'aria-labelledby': 'later-title' }, h('h1', { id: 'later-title' }, t(locale, 'laterTitle')), h('p', { class: 'lead' }, t(locale, 'laterIntro')), list);
}

/* ---------- Home: what is broken, what needs me, can we release ---------- */

function dateText(locale: Locale, at: number | string): string {
  const date = new Date(at);
  if (Number.isNaN(date.getTime())) return String(at);
  return DATES[locale].format(date);
}
/** Made once: making one for every row took an eighth of the time of a large Library. */
const DATES: Record<Locale, Intl.DateTimeFormat> = { ar: new Intl.DateTimeFormat('ar-SA-u-ca-gregory-nu-latn', { dateStyle: 'medium', timeStyle: 'short' }), en: new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeStyle: 'short' }) };

/** The report a test was made from, in one line. */
const bugTitle = (locale: Locale, saved: SavedTest): string => {
  const issue = workspace.value.issues.find((one) => one.id === saved.fromBug?.issueId);
  return issue ? noteText(locale, issue.what) : t(locale, 'bgNoIssue');
};

export function homePage(locale: Locale, rerender: () => void): HTMLElement {
  const tr = (key: StringKey, params?: Record<string, string | number>): string => t(locale, key, params);
  const profile = currentProfile();
  const summary = homeSummary(workspace.value, profile.id);
  const line = (text: string, items: string[]): HTMLElement => {
    const box = h('li', {}, h('strong', {}, text));
    if (items.length > 0) {
      const list = h('ul', { class: 'mini-steps' });
      for (const item of items.slice(0, 5)) list.append(h('li', { dir: 'auto' }, item));
      box.append(list);
    }
    return box;
  };

  const broken = h('ul', { class: 'answers' });
  if (summary.broken.tests.length > 0) broken.append(line(tr('homeBrokenTests', { n: summary.broken.tests.length }), summary.broken.tests.map((s) => (s.lastRun?.note ? `${s.title}: ${noteText(locale, s.lastRun.note)}` : s.title))));
  if (summary.broken.issues.length > 0) broken.append(line(tr('homeBrokenIssues', { n: summary.broken.issues.length }), summary.broken.issues.map((i) => noteText(locale, i.what))));
  const brokenEmpty = summary.broken.tests.length + summary.broken.issues.length === 0;

  const needs = h('ul', { class: 'answers' });
  const { neverRun, changed, unclear, firstManual, manual, byHandOpen, byHandBad, pageChecks } = summary.needsYou;
  if (byHandBad.length > 0) needs.append(line(tr('homeByHandBad', { n: byHandBad.length }), byHandBad.map((c) => c.title)));
  if (pageChecks.length > 0) needs.append(h('li', {}, h('strong', {}, h('a', { href: '#/checks', 'data-testid': 'home-page-checks' }, tr('homePageChecks', { n: pageChecks.length })))));
  if (neverRun.length > 0) needs.append(line(tr('homeNeverRun', { n: neverRun.length }), neverRun.map((s) => s.title)));
  if (changed.length > 0) needs.append(line(tr('homeChanged', { n: changed.length }), changed.map((s) => s.title)));
  if (unclear.length > 0) needs.append(line(tr('homeUnclear', { n: unclear.length }), unclear.map((s) => { const bug = savedBugAnswer(s); return bug ? `${s.title}: ${bugAnswerLabel(locale, bug)}` : s.title; })));
  if (firstManual.length > 0) needs.append(line(tr('homeFirstManual', { n: firstManual.length }), firstManual.map((s) => s.title)));
  if (manual.length > 0) needs.append(line(tr('homeManual', { n: manual.length }), manual.map((s) => s.title)));
  if (byHandOpen.length > 0) needs.append(line(tr('homeByHandOpen', { n: byHandOpen.length }), byHandOpen.map((c) => c.title)));
  if (manual.length + byHandOpen.length + byHandBad.length > 0) needs.append(h('li', {}, h('a', { href: '#/manual' }, tr('mTitle'))));
  const needsEmpty = pageChecks.length + byHandOpen.length + byHandBad.length + neverRun.length + changed.length + unclear.length + firstManual.length + manual.length === 0;

  const release = h('section', { class: 'answer-card', 'aria-labelledby': 'home-release-title' }, h('h2', { id: 'home-release-title' }, tr('homeRelease')), adviceView(locale, 'home-release', rerender), h('p', { class: 'muted' }, tr('homeCounts', summary.counts)));

  const actions = h('div', { class: 'chips' });
  const runnable = workspace.value.tests.filter((s) => s.appId === profile.id && s.type === 'automation' && s.test.steps.length > 0);
  if (runnable.length > 0) {
    const run = h('button', { type: 'button', class: 'primary', 'data-testid': 'home-run-all' }, tr('homeRunAll'));
    run.addEventListener('click', () => {
      window.location.hash = '#/';
      void labApi.runTests(runnable.map((s) => s.test));
    });
    actions.append(run);
  } else {
    actions.append(h('a', { class: 'button primary', href: '#/', 'data-testid': 'home-first' }, tr('homeFirst')));
  }
  actions.append(h('a', { class: 'button secondary', href: '#/report' }, tr('navReport')));
  actions.append(h('a', { class: 'button secondary', href: '#/library' }, tr('homeOpenLibrary')));

  return h(
    'section',
    { class: 'page wide', 'aria-labelledby': 'home-title' },
    h('h1', { id: 'home-title' }, tr('homeTitle')),
    h('p', { class: 'lead' }, tr('homeIntro', { app: profile.names[locale] })),
    h(
      'div',
      { class: 'answer-grid' },
      h('div', { class: 'answer-card', 'data-testid': 'home-broken' }, h('h2', {}, tr('homeBroken')), brokenEmpty ? h('p', {}, tr('homeBrokenNone')) : broken),
      h('div', { class: 'answer-card', 'data-testid': 'home-needs' }, h('h2', {}, tr('homeNeeds')), needsEmpty ? h('p', {}, tr('homeNeedsNone')) : needs),
    ),
    release,
    actions,
    h('p', { class: 'muted' }, tr('offline')),
  );
}

/* ---------- Library and glossary ---------- */

const TYPE_LABEL = { manual: 'typeManual', automation: 'typeAutomation', 'first-manual': 'typeFirstManual' } as const;
const GLOSSARY_KINDS: Array<[GlossaryEntry['kind'], StringKey]> = [
  ['button', 'glKindButton'],
  ['field', 'glKindField'],
  ['text', 'glKindText'],
  ['label', 'glKindLabel'],
  ['page', 'glKindPage'],
  ['ignore', 'glKindIgnore'],
];

export function libraryPage(locale: Locale, base: string, rerender: () => void): HTMLElement {
  const tr = (key: StringKey, params?: Record<string, string | number>): string => t(locale, key, params);
  const profile = currentProfile();
  const status = h('p', { class: 'muted', role: 'status', 'aria-live': 'polite', 'data-testid': 'library-status' }, flash);
  flash = '';
  const say = (key: StringKey): void => {
    flash = tr(key);
    rerender();
  };
  const page = h('section', { class: 'page wide', 'aria-labelledby': 'lib-title' }, h('h1', { id: 'lib-title' }, tr('libTitle')), h('p', { class: 'lead' }, tr(isLocal ? 'libIntroLocal' : 'libIntro')), status);
  const tests = workspace.value.tests.filter((s) => s.appId === profile.id);
  const go = (list: TestCase[]): void => {
    window.location.hash = '#/';
    void labApi.runTests(list);
  };

  const features = workspace.value.features.filter((f) => f.appId === profile.id);
  const covers = (saved: SavedTest): HTMLElement => {
    const value: Covers = { ...(saved.featureId ? { featureId: saved.featureId } : {}), requirementIds: [...(saved.requirementIds ?? [])] };
    const keep = (): void =>
      workspace.updateTest(saved.id, (test) => {
        if (value.featureId) test.featureId = value.featureId;
        else delete test.featureId;
        test.requirementIds = [...value.requirementIds];
      });
    return h('details', { 'data-testid': 'library-covers' }, h('summary', {}, tr('libCovers')), coverPicker(locale, value, keep));
  };

  const tools = h('div', { class: 'chips' });
  const runnable = tests.filter((s) => s.type === 'automation' && s.test.steps.length > 0);
  if (runnable.length > 0) {
    const runAll = h('button', { type: 'button', class: 'primary', 'data-testid': 'library-run-all' }, tr('libRunAll'));
    runAll.addEventListener('click', () => go(runnable.map((s) => s.test)));
    tools.append(runAll);
  }
  const starter = h('button', { type: 'button', class: 'secondary', 'data-testid': 'library-starter' }, tr('libStarter'));
  starter.addEventListener('click', () => {
    const context = { profile, locale, glossary: workspace.value.glossary, lexicon: lexiconFor(profile, locale) };
    for (const id of STARTER_IDS[locale]) {
      const sample = SAMPLES.find((s) => s.id === id);
      if (!sample) continue;
      const { lexicon, ...rest } = context;
      const test = buildTestCase(understand(sample.text, lexicon ? { ...rest, lexicon } : rest), profile, { title: sample.label });
      if (test) workspace.saveTest(test);
    }
    rerender();
  });
  if (profile.id === 'dukkan') tools.append(starter);
  const exportButton = h('button', { type: 'button', class: 'secondary', 'data-testid': 'library-export' }, tr('libExport'));
  exportButton.addEventListener('click', () => {
    void allPictures().then((pictures) => {
      const { text, asks } = exportWorkspace(workspace.value, DEMO_PASSWORDS, pictures, EXAMPLE_VALUES);
      saveFile('qa-platform-workspace.json', text, 'application/json');
      status.textContent = asks > 0 ? tr('libExportedAsks', { n: asks }) : tr('libExported');
    });
  });
  const file = h('input', { type: 'file', accept: 'application/json,.json', id: 'import-file', class: 'visually-hidden', 'data-testid': 'library-import' });
  const askImport = h('div', { class: 'confirm', hidden: true, role: 'alertdialog', 'aria-label': tr('libImport'), 'data-testid': 'import-ask' });
  const countOf = (ws: typeof workspace.value): string => tr('libImportCount', { tests: ws.tests.length, issues: ws.issues.length, cases: ws.cases.length });
  file.addEventListener('change', () => {
    const chosen = file.files?.[0];
    // The same file may be chosen again after "Cancel".
    file.value = '';
    if (!chosen) return;
    const bring = async (): Promise<void> => {
      const read = importWorkspace(await chosen.text(), DEMO_PASSWORDS);
      if (!read) return say('libImportBad');
      const { ledger, ...own } = workspace.value;
      if ([...Object.values(own), ledger.base, ledger.log].some((part) => Object.keys(part).length > 0) || read.lost > 0) {
        const replace = h('button', { type: 'button', class: 'danger', 'data-testid': 'import-yes' }, tr('libImportYes'));
        replace.addEventListener('click', () => void take(read).catch(() => say('libImportBad')));
        const leave = h('button', { type: 'button', class: 'ghost', 'data-testid': 'import-no' }, tr('cancel'));
        leave.addEventListener('click', () => {
          askImport.hidden = true;
          file.focus();
        });
        askImport.replaceChildren(h('p', {}, tr('libImportAsk', { here: countOf(workspace.value), file: countOf(read.workspace) }), read.lost > 0 ? ` ${tr('libImportLost', { n: read.lost })}` : ''), h('div', { class: 'chips' }, replace, leave));
        askImport.hidden = false;
        return leave.focus();
      }
      await take(read);
    };
    const project = currentProject()?.info.id;
    const place = pictures();
    const take = async (read: ImportFile): Promise<void> => {
      let missing = 0;
      for (const [id, picture] of Object.entries(read.pictures)) await place.put(id, picture).catch(() => missing++);
      // Many pictures take a while. The person said yes for the project that was open then, not for the one that is open now.
      if (currentProject()?.info.id !== project) return say('libImportMoved');
      const before = picturesOf(workspace.value);
      workspace.replace(read.workspace);
      dropPictures(before);
      if (missing === 0) return say('libImported');
      flash = tr('libImportedNoPictures', { n: missing });
      rerender();
    };
    // A file nobody can read, or one that stops half way, says so and changes nothing.
    void bring().catch(() => say('libImportBad'));
  });
  const importLabel = h('label', { for: 'import-file', class: 'button secondary', title: tr('libImportLabel') }, tr('libImport'));
  const reset = h('button', { type: 'button', class: 'ghost', 'data-testid': 'library-reset' }, tr('libReset'));
  const confirm = h('div', { class: 'confirm', hidden: true, role: 'alertdialog', 'aria-label': tr('libReset') }, h('p', {}, tr(isLocal ? 'libResetAskLocal' : 'libResetAsk')));
  const yes = h('button', { type: 'button', class: 'danger', 'data-testid': 'library-reset-yes' }, tr('libResetYes'));
  yes.addEventListener('click', () => {
    const before = picturesOf(workspace.value);
    workspace.reset();
    dropPictures(before);
    say('libResetDone');
  });
  const no = h('button', { type: 'button', class: 'ghost' }, tr('cancel'));
  no.addEventListener('click', () => (confirm.hidden = true));
  confirm.append(h('div', { class: 'chips' }, yes, no));
  reset.addEventListener('click', () => {
    confirm.hidden = false;
    no.focus();
  });
  tools.append(exportButton, file, importLabel, reset);
  page.append(tools, askImport, confirm);

  if (tests.length === 0) page.append(h('p', { class: 'state', 'data-testid': 'library-empty' }, tr('libEmpty')));
  else {
    // The tests come first; what the words mean comes after them.
    const about = h('section', { class: 'about', 'aria-labelledby': 'lib-about' }, h('h2', { id: 'lib-about' }, tr('libAbout')), trustAbout(locale));
    const proof = proofBox(locale, base, rerender);
    about.append(h('details', { class: 'editor', 'data-testid': 'proof-about' }, h('summary', {}, tr('pfTitle')), h('p', {}, tr('pfIntro')), h('p', { class: 'muted' }, tr('pfSafe'))));
    const personas = personaBox(locale, base, rerender);
    about.append(h('details', { class: 'editor', 'data-testid': 'persona-about' }, h('summary', {}, tr('psTitle')), h('p', {}, tr('psIntro')), h('p', { class: 'muted' }, tr('psRules'))));
    const busy = (): boolean => isRunning() || checksRunning() || proofRunning() || personaRunning();
    const failures = trialBox(failureTrial(locale), locale, base, rerender, busy);
    about.append(h('details', { class: 'editor', 'data-testid': 'failures-about' }, h('summary', {}, tr('fsTitle')), h('p', {}, tr('fsIntro')), h('p', { class: 'muted' }, tr('fsRules'))));
    const twins = trialBox(twinTrial(locale), locale, base, rerender, busy);
    about.append(h('details', { class: 'editor', 'data-testid': 'twins-about' }, h('summary', {}, tr('twTitle')), h('p', {}, tr('twIntro')), h('p', { class: 'muted' }, tr('twRules'))));
    // One column for all of them: a column each made the table wider than the page.
    const tries = [['psColumn', personas], ['fsColumn', failures], ['twColumn', twins]] as const;
    const body = h('tbody');
    for (const saved of tests) {
      const run = saved.lastRun;
      const bug = savedBugAnswer(saved);
      const standing = standingOf(saved);
      const stale = run && speaksFor(saved, run) === 'no';
      const result = run && standing === 'changed' ? h('span', { class: 'pill', 'data-result': 'changed' }, tr('libChanged')) : run ? h('span', { class: `pill ${bug ? BUG_TONE[bug] : run.result}`, 'data-result': run.result, ...(bug ? { 'data-bug': bug } : {}) }, bug ? bugAnswerLabel(locale, bug) : resultLabel(locale, run.result)) : h('span', { class: 'pill' }, tr('libNever'));
      const runOne = saved.test.steps.length > 0 ? h('button', { type: 'button', class: 'secondary', 'data-testid': 'library-run' }, tr('libRun')) : null;
      runOne?.addEventListener('click', () => go([saved.test]));
      const actions = h('div', { class: 'chips' });
      if (saved.type === 'first-manual') {
        const promote = h('button', { type: 'button', class: 'ghost' }, tr('toAutomation'));
        promote.addEventListener('click', () => (workspace.updateTest(saved.id, (s) => (s.type = 'automation')), rerender()));
        actions.append(promote);
      }
      const remove = h('button', { type: 'button', class: 'ghost', 'data-testid': 'library-delete' }, tr('libDelete'));
      remove.addEventListener('click', () => (workspace.removeTest(saved.id), rerender()));
      actions.append(remove);
      body.append(
        h(
          'tr',
          { 'data-test': saved.id, 'data-ref': `test:${saved.id}` },
          h('td', { dir: 'auto' }, saved.title, h('br'), h('span', { class: 'muted' }, saved.locale === 'ar' ? 'العربية' : 'English')),
          h('td', {}, h('span', { class: 'tag' }, tr(TYPE_LABEL[saved.type])), saved.fromBug ? h('span', { class: 'tag', 'data-testid': 'from-bug', title: bugTitle(locale, saved) }, tr('bgTag')) : null),
          h('td', {}, result, run ? h('div', { class: 'muted' }, dateText(locale, run.at)) : null, stale ? h('div', { class: 'muted' }, standing === 'changed' ? tr('libBefore', { result: bug ? bugAnswerLabel(locale, bug) : resultLabel(locale, run.result) }) : tr('libChanged')) : null, run?.note && run.result !== 'passed' ? h('div', { class: 'muted', dir: 'auto' }, noteText(locale, run.note)) : null, runOne ? h('div', { class: 'chips' }, runOne) : null),
          h('td', { 'data-label': tr('pfColumn') }, proof.cell(saved)),
          h('td', { 'data-label': tr('libTries') }, h('div', { class: 'tries' }, ...tries.map(([name, one]) => { const cell = one.cell(saved); return h('div', {}, cell.querySelector('.pill') ? h('span', { class: 'muted' }, tr(name)) : null, cell); }))),
          h('td', { 'data-label': tr('trTitle') }, saved.type === 'automation' && saved.test.steps.length > 0 ? trustView(locale, saved, false) : null),
          h('td', {}, actions, features.length > 0 && saved.type === 'automation' ? covers(saved) : null),
        ),
      );
    }
    page.append(h('div', { class: 'library-work' }, proof.view, personas.view, failures.view, twins.view), h('div', { class: 'table-wrap', tabindex: '0', role: 'region', 'aria-label': tr('libTable') }, h('table', { class: 'stack', 'data-testid': 'library-table' }, h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, tr('libTest')), h('th', { scope: 'col' }, tr('libType')), h('th', { scope: 'col' }, tr('libLast')), h('th', { scope: 'col' }, tr('pfColumn')), h('th', { scope: 'col' }, tr('libTries')), h('th', { scope: 'col' }, tr('trTitle')), h('th', { scope: 'col' }, tr('libActions')))), body)), changesBox(locale, rerender, go), about);
  }

  const repairs = healBox(locale, rerender);
  if (repairs) page.append(repairs);
  page.append(situationBox(locale, rerender));
  const strict = strictBox(locale, rerender);
  if (strict) page.append(strict);
  page.append(exportBox(locale));

  /* Glossary */
  const glossary = workspace.value.glossary.filter((g) => g.locale === locale);
  page.append(h('h2', { id: 'glossary' }, tr('glTitle')), h('p', { class: 'lead' }, tr('glIntro')));
  if (glossary.length === 0) page.append(h('p', { class: 'state', 'data-testid': 'glossary-empty' }, tr('glEmpty')));
  else {
    const list = h('ul', { class: 'later', 'data-testid': 'glossary-list' });
    for (const entry of glossary) {
      const remove = h('button', { type: 'button', class: 'ghost' }, tr('glRemove'));
      remove.addEventListener('click', () => (workspace.removeGlossary(entry.term, entry.locale), rerender()));
      const kind = GLOSSARY_KINDS.find(([k]) => k === entry.kind)?.[1] ?? 'glKindText';
      const meaning = entry.kind === 'ignore' ? tr('glIgnore') : `${tr(kind)}: "${entry.kind === 'page' ? (profile.pages.find((p) => p.id === entry.value)?.names[locale][0] ?? entry.value) : entry.value}"`;
      list.append(h('li', { class: 'glossary-row' }, h('span', { dir: 'auto' }, `${tr('glTerm')} "${entry.term}" → ${tr('glMeans')} ${meaning}`), remove));
    }
    page.append(list);
  }
  const term = h('input', { type: 'text', id: 'gl-term', dir: 'auto', required: true, 'data-testid': 'glossary-term' });
  const kindSelect = h('select', { id: 'gl-kind', 'data-testid': 'glossary-kind' });
  for (const [value, key] of GLOSSARY_KINDS) kindSelect.append(h('option', { value }, tr(key)));
  const value = h('input', { type: 'text', id: 'gl-value', dir: 'auto', list: 'gl-names', 'data-testid': 'glossary-value' });
  const names = h('datalist', { id: 'gl-names' });
  const lexicon = lexiconFor(profile, locale);
  for (const name of [...(lexicon?.buttons ?? []), ...(lexicon?.fields.map((f) => f.name) ?? []), ...(lexicon?.valueLabels ?? [])]) names.append(h('option', { value: name }));
  const add = h('form', { class: 'glossary-form' }, h('label', { for: 'gl-term' }, tr('glTerm')), term, h('label', { for: 'gl-kind' }, tr('glKind')), kindSelect, h('label', { for: 'gl-value' }, tr('glValue')), value, names, h('button', { type: 'submit', class: 'secondary', 'data-testid': 'glossary-add' }, tr('glAdd')));
  add.addEventListener('submit', (event) => {
    event.preventDefault();
    const kind = kindSelect.value as GlossaryEntry['kind'];
    const real = kind === 'page' ? (profile.pages.find((p) => p.id === value.value.trim() || p.names[locale].includes(value.value.trim()))?.id ?? '') : value.value.trim();
    if (!term.value.trim() || (kind !== 'ignore' && !real)) return;
    workspace.addGlossary({ term: term.value.trim(), locale, kind, value: kind === 'ignore' ? '' : real });
    rerender();
  });
  page.append(add);
  return page;
}

let flash = '';

/* ---------- Quality: the published benchmark numbers ---------- */

export interface QualityMeasure {
  id: string;
  /** A percentage or a plain count. */
  unit: 'percent' | 'count';
  value: number;
  sample: number;
  target?: { op: 'at-least' | 'at-most' | 'below' | 'exactly'; value: number };
  met?: boolean;
  failures: string[];
}

/** One set of 60 new everyday sentences, scored once, before anything was fixed against it. */
export interface FreshScore {
  set: string;
  total: number;
  understood: number;
  askedRight: number;
  askedNeedlessly: number;
  wrongNotRun: number;
  misreadRan: number;
  /** understood + askedRight, as a percentage of the set. */
  rate: number;
}

export interface QualityResults {
  generatedAt: string;
  apps: string[];
  totals: { bugs: number; correct: number; harmless: number; sentences: { ar: number; en: number } };
  measures: QualityMeasure[];
  /** First-try scores of the sets of new sentences, oldest first. Only the newest one is a score; the engine was fixed against the older ones afterwards. */
  fresh?: FreshScore[];
}

function isQuality(value: unknown): value is QualityResults {
  if (typeof value !== 'object' || value === null) return false;
  const v = value as Partial<QualityResults>;
  return typeof v.generatedAt === 'string' && Array.isArray(v.measures) && v.measures.every((m) => typeof m.id === 'string' && typeof m.value === 'number' && typeof m.sample === 'number' && Array.isArray(m.failures));
}

const OP = { 'at-least': ['at least', 'على الأقل'], 'at-most': ['at most', 'على الأكثر'], below: ['below', 'أقل من'], exactly: ['exactly', 'بالضبط'] } as const;

function renderQuality(locale: Locale, base: string, data: QualityResults): HTMLElement {
  const tr = (key: StringKey, params?: Record<string, string | number>): string => t(locale, key, params);
  const show = (m: Pick<QualityMeasure, 'unit'>, value: number): string => (m.unit === 'percent' ? `${value}%` : String(value));
  const body = h('tbody');
  for (const measure of data.measures) {
    const status = measure.met === undefined ? h('span', { class: 'pill' }, tr('qNoTarget')) : h('span', { class: `pill ${measure.met ? 'passed' : 'failed'}`, 'data-met': String(measure.met) }, tr(measure.met ? 'qMet' : 'qMissed'));
    const cell = h('td', { dir: 'auto' }, measureLabel(locale, measure.id));
    // Success alone would hide the price of it: the false repairs of the same runs always stand with it.
    if (measure.id === 'harmless-healed') cell.append(falseHealsBeside(locale, base));
    if (measure.failures.length > 0) {
      const list = h('ul', { class: 'mini-steps' });
      for (const failure of measure.failures) list.append(h('li', { dir: 'auto' }, failure));
      cell.append(h('details', {}, h('summary', {}, tr('qFailures', { n: measure.failures.length })), list));
    }
    body.append(h('tr', { 'data-measure': measure.id }, cell, h('td', {}, measure.target ? `${OP[measure.target.op][locale === 'ar' ? 1 : 0]} ${show(measure, measure.target.value)}` : ''), h('td', {}, h('strong', {}, show(measure, measure.value))), h('td', {}, String(measure.sample)), h('td', {}, status)));
  }
  return h(
    'div',
    { class: 'runs' },
    h('dl', { class: 'meta' }, h('div', {}, h('dt', {}, tr('qMeasured')), h('dd', { 'data-testid': 'quality-date' }, dateText(locale, data.generatedAt)))),
    h('p', { class: 'totals', 'data-testid': 'quality-totals' }, tr('qTotals', { bugs: data.totals.bugs, correct: data.totals.correct, harmless: data.totals.harmless, apps: data.apps.length })),
    h('div', { class: 'table-wrap', tabindex: '0', role: 'region', 'aria-label': tr('qMeasure') }, h('table', { 'data-testid': 'quality-table' }, h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, tr('qMeasure')), h('th', { scope: 'col' }, tr('qTarget')), h('th', { scope: 'col' }, tr('qResult')), h('th', { scope: 'col' }, tr('qSample')), h('th', { scope: 'col' }, tr('qStatus')))), body)),
    h('p', { class: 'muted' }, tr('qLanguageNote')),
    ...(data.fresh && data.fresh.length > 0
      ? [
          h('h2', {}, tr('qFreshTitle')),
          h('p', { class: 'muted' }, tr('qFreshNote')),
          h(
            'div',
            { class: 'table-wrap', tabindex: '0', role: 'region', 'aria-label': tr('qFreshTitle') },
            h(
              'table',
              { 'data-testid': 'quality-fresh' },
              h('thead', {}, h('tr', {}, ...(['qFreshSet', 'qFreshUnderstood', 'qFreshAsked', 'qFreshFailed', 'qFreshMisread', 'qFreshHandled'] as const).map((key) => h('th', { scope: 'col' }, tr(key))))),
              h('tbody', {}, ...data.fresh.map((row) => h('tr', { 'data-set': row.set }, h('td', {}, row.set), h('td', {}, String(row.understood)), h('td', {}, String(row.askedRight)), h('td', {}, String(row.askedNeedlessly + row.wrongNotRun)), h('td', {}, String(row.misreadRan)), h('td', {}, h('strong', {}, `${row.rate}%`))))),
            ),
          ),
        ]
      : []),
  );
}

export function qualityPage(locale: Locale, base: string): HTMLElement {
  const slot = h('div', { 'aria-live': 'polite' }, h('p', { class: 'state' }, t(locale, 'qLoading')));
  const page = h('section', { class: 'page wide', 'aria-labelledby': 'quality-title' }, h('h1', { id: 'quality-title' }, t(locale, 'qTitle')), h('p', { class: 'lead', 'data-testid': 'quality-disclaimer' }, t(locale, 'qIntro')), finalQuality(locale, base, (at) => dateText(locale, at)), heldOutQuality(locale, base, (at) => dateText(locale, at)), slot);
  fetch(`${base}quality/results.json`, { cache: 'no-store' })
    .then(async (response) => {
      if (response.status === 404) return null;
      if (!response.ok) throw new Error(String(response.status));
      if (!(response.headers.get('content-type') ?? '').includes('json')) return null;
      return (await response.json()) as unknown;
    })
    .then((data) => {
      if (data === null) slot.replaceChildren(h('p', { class: 'state', 'data-testid': 'quality-empty' }, t(locale, 'qEmpty')));
      else if (isQuality(data)) slot.replaceChildren(renderQuality(locale, base, data));
      else throw new Error('unexpected shape');
    })
    .catch(() => {
      slot.replaceChildren(h('p', { class: 'state error', role: 'alert' }, t(locale, 'qError')));
    });
  page.append(healQuality(locale, base, (at) => dateText(locale, at)), proofQuality(locale, base, (at) => dateText(locale, at)), criticQuality(locale, base, (at) => dateText(locale, at)), personaQuality(locale, base, (at) => dateText(locale, at)), failureQuality(locale, base, (at) => dateText(locale, at)), twinQuality(locale, base, (at) => dateText(locale, at)), changeQuality(locale, base), localQuality(locale, base, (at) => dateText(locale, at)));
  return page;
}
