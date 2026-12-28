import type { Locale } from '@qa/core';
import { phonePage } from './phone';
import { applyTheme, brand, type Theme } from './brand';
import { t } from './i18n';
import { showEvidence } from './advice';
import { createLab, labApi } from './lab';
import { isLocal, LocalError, type Unsaved } from './local';
import { saveFile } from './exports';
import { checksPage } from './checks';
import { reportPage } from './report';
import { leaveManual, manualPage } from './manual';
import { homePage, laterPage, libraryPage, qualityPage, runsPage } from './pages';
import { bootLocal, localStore, store, workspace } from './session';
import { settingsPage } from './settings';
import { h, trustedSvg } from './ui';
import { onBusyNote, refused, working } from './work';

type Route = 'lab' | 'home' | 'manual' | 'checks' | 'report' | 'library' | 'quality' | 'runs' | 'android' | 'ios' | 'later' | 'settings';

const BASE = import.meta.env.BASE_URL;

function initialLocale(): Locale {
  const saved = store.get('locale');
  if (saved === 'ar' || saved === 'en') return saved;
  return navigator.language.toLowerCase().startsWith('ar') ? 'ar' : 'en';
}
function initialTheme(): Theme {
  const saved = store.get('theme');
  if (saved === 'light' || saved === 'dark') return saved;
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}
function routeFromHash(): Route {
  const hash = window.location.hash.replace(/^#\//, '').replace(/\?.*$/, '');
  if (hash === 'settings') return isLocal ? 'settings' : 'lab';
  return hash === 'home' || hash === 'manual' || hash === 'checks' || hash === 'report' || hash === 'library' || hash === 'quality' || hash === 'runs' || hash === 'android' || hash === 'ios' || hash === 'later' ? hash : 'lab';
}

// Closing the page stops a run, and its result is not kept; a change may still be on its way to the disk. The browser asks first.
window.addEventListener('beforeunload', (event) => {
  // When the page is only loaded again, the change is taken up by the next one.
  if (localStore?.saving) localStore.keep();
  if (working() || localStore?.saving) event.preventDefault();
});

let locale = initialLocale();
let theme = initialTheme();
let unsubscribe: () => void = () => undefined;

function mount(): void {
  const root = document.getElementById('root');
  if (!root) return;
  document.documentElement.lang = locale;
  document.documentElement.dir = locale === 'ar' ? 'rtl' : 'ltr';
  applyTheme(theme);

  const langButton = h('button', { type: 'button', class: 'ghost', lang: locale === 'ar' ? 'en' : 'ar', 'aria-label': t(locale, 'langSwitchLabel'), 'data-testid': 'lang-switch' }, t(locale, 'langSwitch'));
  langButton.addEventListener('click', () => {
    if (refused()) return;
    locale = locale === 'ar' ? 'en' : 'ar';
    store.set('locale', locale);
    mount();
    // The whole page was drawn again; the keyboard stays on the button it was on.
    document.querySelector<HTMLElement>('[data-testid="lang-switch"]')?.focus();
  });
  const themeButton = h('button', { type: 'button', class: 'ghost', 'data-testid': 'theme-switch' });
  const nameTheme = (): void => {
    themeButton.textContent = t(locale, theme === 'dark' ? 'themeLight' : 'themeDark');
    // Starts with the word on the button, so that saying what one sees presses it.
    themeButton.setAttribute('aria-label', `${themeButton.textContent}: ${t(locale, 'themeLabel')}`);
  };
  nameTheme();
  themeButton.addEventListener('click', () => {
    theme = theme === 'dark' ? 'light' : 'dark';
    store.set('theme', theme);
    applyTheme(theme);
    nameTheme();
  });

  const links: Array<[Route, string, string]> = [
    ['home', '#/home', t(locale, 'navHome')],
    ['lab', '#/', t(locale, 'navLab')],
    ['manual', '#/manual', t(locale, 'navManual')],
    ['checks', '#/checks', t(locale, 'navChecks')],
    ['library', '#/library', t(locale, 'navLibrary')],
    ['report', '#/report', t(locale, 'navReport')],
    ['quality', '#/quality', t(locale, 'navQuality')],
    ['runs', '#/runs', t(locale, 'navRuns')],
    ['android', '#/android', t(locale, 'navAndroid')],
    ['ios', '#/ios', t(locale, 'navIos')],
    ['later', '#/later', t(locale, 'navLater')],
  ];
  // Settings exist only in the local app: the public site has nothing to set.
  if (isLocal) links.push(['settings', '#/settings', t(locale, 'navSettings')]);
  const navLinks = new Map<Route, HTMLAnchorElement>();
  const nav = h('nav', { 'aria-label': t(locale, 'navLabel') });
  for (const [route, href, label] of links) {
    const link = h('a', { href, 'data-testid': `nav-${route}` }, label);
    navLinks.set(route, link);
    nav.append(link);
  }

  const lab = createLab({
    locale,
    base: BASE,
    onBusy: (busy) => {
      langButton.disabled = busy;
    },
  });
  const saveProblem = h('div', { class: 'honest', role: 'alert', 'data-testid': 'save-problem', hidden: true });
  const notSaved = (problem: Unsaved | null): void => {
    saveProblem.hidden = problem === null;
    if (!problem) return saveProblem.replaceChildren();
    const between = problem.code === 'came-between';
    saveProblem.replaceChildren(h('p', {}, t(locale, between ? 'savedMeanwhile' : problem.code === 'changed-elsewhere' ? 'savedElsewhere' : problem.code === 'cannot-open' ? 'openFailed' : 'localSaveFailed')));
    if (!between && problem.code !== 'changed-elsewhere') return;
    const get = h('button', { type: 'button', class: 'secondary', 'data-testid': 'unsaved-get' }, t(locale, 'unsavedGet'));
    get.addEventListener('click', () => saveFile('qa-platform-not-saved.json', problem.value, 'application/json'));
    const go = h('button', { type: 'button', class: 'ghost', 'data-testid': 'unsaved-done' }, t(locale, 'unsavedDone'));
    go.addEventListener('click', () => localStore?.letGo());
    saveProblem.append(h('div', { class: 'chips' }, get, go));
  };
  if (localStore) localStore.onError = notSaved;
  else
    store.onError = () => {
      saveProblem.replaceChildren(h('p', {}, t(locale, 'browserSaveFailed')));
      saveProblem.hidden = false;
    };
  // Always there, so that a screen reader reads out what is written in it.
  const busyNote = h('div', { class: 'busy-note', role: 'status', 'data-testid': 'busy-note' });
  let noteTimer = 0;
  onBusyNote((say) => {
    window.clearTimeout(noteTimer);
    busyNote.replaceChildren();
    // Written a moment later, so that a second press is read out again.
    if (say) noteTimer = window.setTimeout(() => busyNote.replaceChildren(h('p', {}, t(locale, 'busyNow'))), 60);
  });
  const unread = h('div', { class: 'honest', role: 'alert', 'data-testid': 'unread-work', hidden: true });
  const showUnread = (): void => {
    const problem = workspace.unread;
    unread.hidden = problem === null;
    if (!problem) return unread.replaceChildren();
    const get = h('button', { type: 'button', class: 'secondary', 'data-testid': 'unread-get' }, t(locale, 'unreadGet'));
    get.addEventListener('click', () => saveFile('qa-platform-unread-work.json', problem.raw, 'application/json'));
    const go = h('button', { type: 'button', class: 'ghost', 'data-testid': 'unread-done' }, t(locale, problem.kept ? 'unreadDone' : 'unreadStart'));
    go.addEventListener('click', () => {
      workspace.letUnreadGo();
      showUnread();
    });
    unread.replaceChildren(h('p', {}, problem.lost === null ? t(locale, 'unreadAll') : t(locale, 'unreadSome', { n: problem.lost }), ' ', t(locale, problem.kept ? 'unreadKept' : 'unreadNoRoom')), h('div', { class: 'chips' }, get, go));
  };
  showUnread();
  const other = h('div', { id: 'page' });
  const main = h('main', { id: 'main', tabindex: '-1' }, lab, other);

  /** Where the keyboard is on the page, to put it back there when the same page is drawn again. */
  const placeKept = (): (() => void) | null => {
    const el = document.activeElement;
    if (!(el instanceof HTMLElement) || !other.contains(el)) return null;
    const row = el.closest('[data-ref]')?.getAttribute('data-ref');
    const what = `${row ? `[data-ref="${CSS.escape(row)}"] ` : ''}${el.id ? `#${CSS.escape(el.id)}` : el.dataset.testid ? `[data-testid="${CSS.escape(el.dataset.testid)}"]` : el.localName}`;
    const at = [...other.querySelectorAll(what)].indexOf(el);
    return () => {
      const now = other.querySelectorAll<HTMLElement>(what);
      if (!other.contains(document.activeElement)) (now[at] ?? now[now.length - 1])?.focus({ preventScroll: true });
      // What was pressed is gone, for example a deleted row.
      if (!other.contains(document.activeElement)) main.focus({ preventScroll: true });
    };
  };

  let shown: Route | null = null;
  let checksShown: HTMLElement | null = null;
  const showRoute = (): void => {
    const route = routeFromHash();
    const back = shown === route ? placeKept() : null;
    shown = route;
    document.title = `${navLinks.get(route)?.textContent ?? ''} - ${brand.name[locale]}`;
    for (const [name, link] of navLinks) {
      if (name === route) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    }
    // The lab stays mounted so a run and the app under test survive navigation.
    lab.hidden = route !== 'lab';
    if (route !== 'manual') leaveManual();
    // Checks that are going on look at a frame inside their own page, and a frame that is taken out or moved is
    // loaded anew. So that page stays, out of sight, until they are done, as the Lab does.
    const kept = working('checks') ? checksShown : null;
    other.hidden = route === 'lab' && !kept;
    if (kept) {
      kept.inert = route !== 'checks';
      for (const one of [...other.children]) if (one !== kept) one.remove();
    }
    const page = kept && route === 'checks' ? '' : route === 'home' ? homePage(locale, showRoute) : route === 'manual' ? manualPage(locale, showRoute) : route === 'checks' ? (checksShown = checksPage(locale, BASE, showRoute)) : route === 'report' ? reportPage(locale, showRoute) : route === 'library' ? libraryPage(locale, BASE, showRoute) : route === 'quality' ? qualityPage(locale, BASE) : route === 'runs' ? runsPage(locale, BASE) : route === 'android' || route === 'ios' ? phonePage(locale, BASE, route) : route === 'later' ? laterPage(locale) : route === 'settings' ? settingsPage(locale, mount) : '';
    if (kept) other.append(page);
    else other.replaceChildren(page);
    if (route === 'lab' && window.location.hash.includes('?at=issue')) labApi.showIssues();
    back?.();
    showEvidence();
  };
  // Home and Library show saved work, so they follow it as it changes (a run finishing, an import).
  unsubscribe();
  unsubscribe = workspace.subscribe(() => {
    showUnread();
    const route = routeFromHash();
    if (route === 'home') showRoute();
  });
  window.onhashchange = () => {
    showRoute();
    // A new page starts at its top, for the eye and for the keyboard.
    if (main.contains(document.activeElement)) return;
    main.focus({ preventScroll: true });
    if (main.getBoundingClientRect().top < 0) window.scrollTo(0, 0);
  };
  const skip = h('a', { class: 'skip', href: '#main' }, t(locale, 'skip'));
  skip.addEventListener('click', (event) => {
    // "#main" is no page of ours: following it would open the Lab.
    event.preventDefault();
    main.focus();
  });

  root.replaceChildren(
    skip,
    h(
      'header',
      { class: 'top' },
      h('a', { class: 'brand', href: '#/' }, trustedSvg(brand.logoSvg), h('span', {}, h('strong', {}, brand.name[locale]), h('small', {}, brand.tagline[locale]))),
      nav,
      h('div', { class: 'tools' }, langButton, themeButton),
    ),
    saveProblem,
    unread,
    busyNote,
    main,
    h('footer', { class: 'foot' }, h('span', {}, t(locale, 'footer')), ' ', h('a', { href: brand.repoUrl, rel: 'noopener' }, t(locale, 'footerRepo'))),
  );
  showRoute();
}

// The Lab asks for a fresh page when the app under test changes or a website's map was redrawn.
window.addEventListener('qa:remount', () => mount());
// The local app first reads what it keeps on this computer; the public site has nothing to wait for.
if (isLocal)
  void bootLocal().then(mount, (error: unknown) => {
    // A project that was deleted meanwhile is no loss, and an old pass loads the page again.
    if (!(error instanceof LocalError && (error.code === 'no-project' || error.code === 'no-token'))) localStore?.cannotOpen();
    mount();
  });
else mount();
