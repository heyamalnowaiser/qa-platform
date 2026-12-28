import { CHECK_KINDS, RUNS_IN, type CheckKind, type CheckResult } from '@qa/checks';
import { pagePath, type Locale } from '@qa/core';
import { checkAbout, checkEvidence, checkName, checkNote, engineMessage, stamp } from '@qa/reports';
import { baselineKey, latestChecks, picturesOf } from '@qa/workspace';
import { resultLabel, t, type StringKey } from './i18n';
import { LabChecks } from './lab-checks';
import { isLocal, localApi, LocalError } from './local';
import { dropPictures, picturesView } from './pictures';
import { currentProfile, currentProject, workspace } from './session';
import { h } from './ui';
import { beginWork, endWork, frameGone, onPage, refused } from './work';

/** Page checks: choose a page and what to look for, run, and see what was found with its evidence. */

const WIDTH = { desktop: 1280, phone: 375 } as const;
const HERE: readonly CheckKind[] = ['ui', 'accessibility', 'console', 'links', 'arabic'];
const state = {
  app: '',
  page: '',
  typed: '',
  size: 'desktop' as keyof typeof WIDTH,
  kinds: new Set<CheckKind>(HERE),
  api: { path: '', status: '200', contains: '', field: '', equals: '' },
  running: false,
  flash: '',
  filed: new Set<string>(),
};

/** Ends the wait for the check in hand at once. What it still finds is thrown away. */
let stopNow: (() => void) | null = null;

/** One go: a check that was stopped never speaks into the next one. */
interface Job {
  stopped: boolean;
  /** Ends with null when the user stops it. */
  early: Promise<null>;
}

/** One check result as a card. The report uses it too. */
export function checkCard(locale: Locale, check: CheckResult, extra: Array<HTMLElement | null> = []): HTMLElement {
  const problems = h('ul', { class: 'mini-steps check-problems' });
  for (const problem of check.problems) {
    problems.append(
      h(
        'li',
        { 'data-weight': problem.weight, 'data-code': problem.code },
        h('span', { class: `tag weight-${problem.weight}` }, t(locale, problem.weight === 'wrong' ? 'ckWrong' : 'ckLook')),
        ' ',
        h('span', { dir: 'auto' }, checkNote(locale, problem)),
        problem.element ? h('code', { class: 'element', dir: 'ltr' }, problem.element) : null,
      ),
    );
  }
  return h(
    'li',
    { class: 'card check-card', 'data-check': check.kind, 'data-ref': `check:${check.id}`, 'data-result': check.result },
    h('div', { class: 'scenario-tags' }, h('span', { class: `pill ${check.result}` }, resultLabel(locale, check.result)), h('strong', {}, checkName(locale, check.kind)), h('bdi', { class: 'path', dir: 'ltr' }, check.address || '/'), h('span', { class: 'muted' }, `${t(locale, 'ckWidthOf', { n: check.width })} \u00B7 \u2066${stamp(check.at)}\u2069`)),
    h('p', {}, checkNote(locale, check.why)),
    check.problems.length > 0 ? problems : null,
    h('details', {}, h('summary', {}, t(locale, 'ckDetails')), h('ul', { class: 'mini-steps' }, ...check.looked.map((note) => h('li', {}, checkNote(locale, note)))), check.limits.length > 0 ? h('p', { class: 'label' }, t(locale, 'ckLimits')) : null, h('ul', { class: 'mini-steps' }, ...check.limits.map((note) => h('li', {}, checkNote(locale, note))))),
    ...extra,
  );
}

export function checksPage(locale: Locale, base: string, rerender: () => void): HTMLElement {
  const tr = (key: StringKey, params?: Record<string, string | number>): string => t(locale, key, params);
  const profile = currentProfile();
  const project = currentProject();
  const where: 'lab' | 'local' = project ? 'local' : 'lab';
  if (state.app !== profile.id) Object.assign(state, { app: profile.id, page: profile.startPageId, typed: '', flash: '', kinds: new Set(HERE), filed: new Set() });
  const offered = CHECK_KINDS.filter((kind) => RUNS_IN[kind][where] && kind !== 'api');
  const button = (label: string, cls: string, onClick: () => void, attrs: Record<string, string | boolean | undefined> = {}): HTMLButtonElement => {
    const node = h('button', { type: 'button', class: cls, ...attrs }, label);
    node.addEventListener('click', onClick);
    return node;
  };
  const status = h('p', { class: 'muted', role: 'status', 'aria-live': 'polite', 'data-testid': 'checks-status' }, state.flash);
  const field = (id: string, label: string, control: HTMLElement): HTMLElement => h('div', { class: 'builder-field' }, h('label', { for: id }, label), control);

  /* ---------- What to check ---------- */
  const pageSelect = h('select', { id: 'ck-page', 'data-testid': 'check-page' });
  for (const page of profile.pages) pageSelect.append(h('option', { value: page.id, selected: page.id === state.page }, `${page.names[locale][0] ?? page.id}${project ? ` (/${page.route})` : ''}`));
  pageSelect.addEventListener('change', () => (state.page = pageSelect.value));
  const typed = h('input', { type: 'text', id: 'ck-path', dir: 'ltr', value: state.typed, placeholder: 'products/tea', 'data-testid': 'check-path' });
  typed.addEventListener('input', () => (state.typed = typed.value));
  const size = h('select', { id: 'ck-size', 'data-testid': 'check-size' });
  for (const name of ['desktop', 'phone'] as const) size.append(h('option', { value: name, selected: state.size === name }, tr(name === 'desktop' ? 'ckDesktop' : 'ckPhone')));
  size.addEventListener('change', () => (state.size = size.value === 'phone' ? 'phone' : 'desktop'));
  const kinds = h('fieldset', { class: 'check-kinds' }, h('legend', {}, tr('ckWhat')));
  for (const kind of offered) {
    const box = h('input', { type: 'checkbox', checked: state.kinds.has(kind), 'data-testid': `check-kind-${kind}` });
    box.addEventListener('change', () => void (box.checked ? state.kinds.add(kind) : state.kinds.delete(kind)));
    kinds.append(h('label', { class: 'check' }, box, h('span', {}, h('strong', {}, checkName(locale, kind)), h('span', { class: 'muted block' }, checkAbout(locale, kind)))));
  }

  /** The path a check opens. A full address of this same site is taken as its path; another site is refused. */
  const pathOf = (text: string): string | null => {
    const wanted = text.trim();
    if (!project) return null;
    const url = URL.canParse(wanted, project.info.origin) ? new URL(wanted, project.info.origin) : null;
    if (!url || url.origin !== new URL(project.info.origin).origin) return null;
    return `${url.pathname}${url.search}${url.hash}`.replace(/^\/+/, '');
  };

  const stage = h('div', { class: 'check-stage', hidden: true, 'data-testid': 'check-stage' });
  const list = h('ul', { class: 'cards check-list', 'data-testid': 'check-results' });
  const controls: Array<HTMLButtonElement> = [];
  const stopButton = button(tr('ckStop'), 'ghost', () => {
    if (project) void localApi.stop().catch(() => undefined);
    stopNow?.();
  }, { hidden: true, 'data-testid': 'check-stop' });

  const problemText = (error: unknown): string => {
    const code = error instanceof LocalError ? error.code : '';
    return code === 'busy' ? tr('localBusy') : code === 'bad-check' ? tr('siteBadAddress') : tr('localProblem', { message: engineMessage(locale, error instanceof Error ? error.message : String(error)) });
  };

  const keep = (check: CheckResult): void => {
    const before = picturesOf(workspace.value);
    workspace.recordCheck(check);
    dropPictures(before);
  };

  const work = async (start: (job: Job) => Promise<unknown>): Promise<void> => {
    if (refused()) return;
    state.running = true;
    beginWork('checks');
    const job: Job = { stopped: false, early: Promise.resolve(null) };
    job.early = new Promise((resolve) => {
      stopNow = () => {
        job.stopped = true;
        resolve(null);
      };
    });
    for (const one of controls) one.disabled = true;
    stopButton.hidden = false;
    state.flash = '';
    try {
      const going = start(job);
      going.catch(() => undefined);
      await Promise.race([going, job.early]);
      state.flash = tr(job.stopped ? 'ckStopped' : 'ckDone');
    } catch (error) {
      state.flash = problemText(error);
    } finally {
      state.running = false;
      stopNow = null;
      endWork('checks');
      if (onPage('checks')) rerender();
      // It was kept, out of sight, only for the frame in it.
      else page.remove();
    }
  };

  const runLocal = async (job: Job, chosen: CheckKind[], path: string, api?: { status: number; contains?: string; field?: string; equals?: string }): Promise<void> => {
    if (!project) return;
    let problem = '';
    const accepted = workspace.value.baselines[baselineKey(path, WIDTH[state.size])]?.pictureId;
    await localApi.check(project.info.id, { kinds: chosen, path, size: state.size, locale, ...(accepted ? { before: accepted } : {}), ...(api ? { api } : {}) }, (event) => {
      if (job.stopped) return;
      if (event.type === 'checking') status.textContent = tr('ckRunning', { name: checkName(locale, event.kind) });
      else if (event.type === 'checked') {
        keep(event.check);
        draw();
      } else if (event.type === 'stopped') job.stopped = true;
      else if (event.type === 'error') problem = event.message;
    });
    if (problem) throw new LocalError(problem);
  };

  const runLab = async (job: Job, chosen: CheckKind[]): Promise<void> => {
    const path = pagePath(profile, state.page, locale);
    const frame = h('iframe', { title: tr('ckFrame'), style: `width:${WIDTH[state.size]}px` });
    stage.replaceChildren(frame);
    stage.hidden = false;
    const lab = new LabChecks(frame, base);
    const gone = frameGone(frame);
    for (const kind of chosen) {
      if (job.stopped) break;
      status.textContent = tr('ckRunning', { name: checkName(locale, kind) });
      const from = Date.now();
      const judged = await Promise.race([lab.run(kind, path), job.early, gone]);
      // Stopped, or the frame is gone with its page: what would come back says nothing about the app.
      if (!judged || !frame.isConnected) {
        job.stopped = true;
        return;
      }
      const at = Date.now();
      keep({ id: `ck-${at.toString(36)}-${Math.floor(Math.random() * 46656).toString(36)}`, kind, appId: profile.id, locale, address: path, at, tookMs: at - from, where: 'lab', width: WIDTH[state.size], ...judged });
      draw();
    }
    await lab.close();
    stage.hidden = true;
  };

  const run = button(tr('ckRun'), 'primary', () => {
    const chosen = offered.filter((kind) => state.kinds.has(kind));
    if (chosen.length === 0) {
      status.textContent = tr('ckNoKind');
      return;
    }
    if (!project) return void work((job) => runLab(job, chosen));
    const path = state.typed.trim() ? pathOf(state.typed) : (profile.pages.find((page) => page.id === state.page)?.route ?? '');
    if (path === null) {
      status.textContent = tr('ckOtherSite');
      return;
    }
    void work((job) => runLocal(job, chosen, path));
  }, { 'data-testid': 'check-run' });
  controls.push(run);

  /* ---------- One address of the API (local app, a website of the user) ---------- */
  const apiBox = (): HTMLElement => {
    const input = (key: keyof typeof state.api, label: StringKey, placeholder: string): HTMLElement => {
      const node = h('input', { type: 'text', id: `api-${key}`, dir: key === 'contains' || key === 'equals' ? 'auto' : 'ltr', value: state.api[key], placeholder, 'data-testid': `api-${key}` });
      node.addEventListener('input', () => (state.api[key] = node.value));
      return field(`api-${key}`, tr(label), node);
    };
    const go = button(tr('ckApiRun'), 'secondary', () => {
      const path = pathOf(state.api.path);
      const wanted = Number(state.api.status || 200);
      if (path === null || !Number.isInteger(wanted) || wanted < 100 || wanted > 599) {
        status.textContent = tr(path === null ? 'ckOtherSite' : 'ckBadStatus');
        return;
      }
      const { contains, field: at, equals } = state.api;
      void work((job) => runLocal(job, ['api'], path, { status: wanted, ...(contains ? { contains } : {}), ...(at.trim() ? { field: at.trim(), ...(equals ? { equals } : {}) } : {}) }));
    }, { 'data-testid': 'api-run' });
    controls.push(go);
    return h('details', { class: 'editor', 'data-testid': 'api-box' }, h('summary', {}, checkName(locale, 'api')), h('p', { class: 'muted' }, checkAbout(locale, 'api')), h('div', { class: 'builder-add' }, input('path', 'ckApiPath', 'api/products'), input('status', 'ckApiStatus', '200'), input('contains', 'ckApiContains', ''), input('field', 'ckApiField', 'items.0.price'), input('equals', 'ckApiEquals', '12'), go));
  };

  /* ---------- Where each one works ---------- */
  const table = h('tbody');
  for (const kind of CHECK_KINDS) {
    const cell = (yes: boolean): HTMLElement => h('td', {}, h('span', { class: `pill ${yes ? 'passed' : ''}` }, tr(yes ? 'ckYes' : 'ckNo')));
    table.append(h('tr', { 'data-kind': kind }, h('th', { scope: 'row' }, checkName(locale, kind)), cell(RUNS_IN[kind].lab), cell(RUNS_IN[kind].local), cell(false)));
  }
  const places = h(
    'details',
    { class: 'editor', 'data-testid': 'check-places' },
    h('summary', {}, tr('ckPlaces')),
    h('div', { class: 'table-wrap', tabindex: '0', role: 'region', 'aria-label': tr('ckPlaces') }, h('table', {}, h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, tr('ckKind')), h('th', { scope: 'col' }, tr('ckInLab')), h('th', { scope: 'col' }, tr('ckInLocal')), h('th', { scope: 'col' }, tr('ckInPhones')))), table)),
    h('p', { class: 'muted' }, tr('ckPlacesNote')),
  );

  /* ---------- Results ---------- */
  /** While checks go on, only the list is drawn again: the frame they look at stays where it is. */
  const refresh = (): void => {
    if (!state.running) return rerender();
    draw();
    status.textContent = state.flash;
  };
  const file = (check: CheckResult): void => {
    const first = check.problems[0];
    if (!first) return;
    const address = `${project ? project.info.origin : ''}${check.address}`;
    const fingerprint = JSON.stringify(['page-check', check.kind, profile.id, check.address, check.width, [...new Set(check.problems.map((problem) => problem.code + (problem.params.rule ?? '')))].sort()]);
    workspace.reportIssue({ fingerprint, kind: 'page-check', appId: profile.id, locale, what: { code: 'user-report', params: { text: `${checkName(locale, check.kind)}: ${checkNote(locale, first)}${check.problems.length > 1 ? ` (${tr('ckAndMore', { n: check.problems.length - 1 })})` : ''}` } }, steps: [tr('ckStepOpen', { address: address || '/', n: check.width }), tr('ckStepRun', { name: checkName(locale, check.kind) })], evidence: checkEvidence(locale, check), address, testIds: [] });
    state.filed.add(check.id);
    state.flash = tr('ckFiled');
    refresh();
  };
  const draw = (): void => {
    const results = latestChecks(workspace.value, profile.id).sort((a, b) => b.at - a.at);
    if (results.length === 0) return list.replaceChildren(h('li', { class: 'state', 'data-testid': 'checks-empty' }, tr('ckEmpty')));
    list.replaceChildren(
      ...results.map((check) => {
        const actions = h('div', { class: 'chips' });
        if (check.problems.length > 0) actions.append(state.filed.has(check.id) ? h('a', { href: '#/' }, tr('ckInIssues')) : button(tr('ckFile'), 'secondary', () => file(check), { 'data-testid': 'check-file' }));
        const parts: HTMLElement[] = [];
        if (check.kind === 'visual' && check.pictureIds?.now) {
          const accepted = workspace.value.baselines[baselineKey(check.address, check.width)]?.pictureId;
          for (const [id, label] of [[check.pictureIds.before, 'ckBefore'], [check.pictureIds.now, 'ckNow'], [check.pictureIds.diff, 'ckDiff']] as const) if (id) parts.push(h('details', { class: 'check-shot', open: label !== 'ckBefore', 'data-shot': label }, h('summary', {}, tr(label)), picturesView(locale, [id])));
          if (accepted === check.pictureIds.now) actions.append(h('span', { class: 'muted', 'data-testid': 'picture-accepted' }, tr('ckAccepted')));
          else
            actions.append(
              button(tr('ckAccept'), 'secondary', () => {
                const before = picturesOf(workspace.value);
                workspace.acceptPicture(check);
                dropPictures(before);
                state.flash = tr('ckAccepted');
                refresh();
              }, { 'data-testid': 'picture-accept' }),
            );
        }
        return checkCard(locale, check, [...parts, actions]);
      }),
    );
  };
  draw();

  const clear = button(tr('ckClear'), 'ghost', () => {
    const before = picturesOf(workspace.value);
    workspace.clearChecks(profile.id);
    dropPictures(before);
    state.flash = '';
    rerender();
  }, { 'data-testid': 'check-clear' });
  controls.push(clear);

  const page = h(
    'section',
    { class: 'page wide', 'aria-labelledby': 'checks-title' },
    h('h1', { id: 'checks-title', tabindex: '-1' }, tr('ckTitle')),
    h('p', { class: 'lead' }, tr('ckIntro', { app: profile.names[locale] })),
    h('p', { class: 'honest' }, tr(project ? 'ckHonestLocal' : isLocal ? 'ckHonestDemo' : 'ckHonestLab')),
    h('div', { class: 'card' }, h('div', { class: 'builder-add' }, field('ck-page', tr('ckPage'), pageSelect), project ? field('ck-path', tr('ckPath'), typed) : null, field('ck-size', tr('ckSize'), size)), kinds, h('div', { class: 'chips' }, run, stopButton)),
    status,
    stage,
    project ? apiBox() : null,
    places,
    h('h2', {}, tr('ckResults')),
    list,
    workspace.value.checks.some((check) => check.appId === profile.id) ? h('div', { class: 'chips' }, clear) : null,
  );
  if (state.running) {
    for (const one of controls) one.disabled = true;
    status.textContent = tr('ckStill');
    stopButton.hidden = false;
  }
  return page;
}
