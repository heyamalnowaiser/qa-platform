import type { Locale } from '@qa/core';
import { phonePage } from './phone';
import { applyTheme, brand, type Theme } from './brand';
import { t } from './i18n';
import { showEvidence } from './advice';
import { createLab, isRunning, labApi } from './lab';
import { isLocal } from './local';
import { checksPage, checksRunning } from './checks';
import { personaRunning } from './personas';
import { trialRunning } from './trial';
import { proofRunning } from './prove';
import { reportPage } from './report';
import { leaveManual, manualPage } from './manual';
import { homePage, laterPage, libraryPage, qualityPage, runsPage } from './pages';
import { bootLocal, localStore, store, workspace } from './session';
import { settingsPage } from './settings';
import { h, trustedSvg } from './ui';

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

let locale = initialLocale();
let theme = initialTheme();
let unsubscribe: () => void = () => undefined;

function mount(): void {
  const root = document.getElementById('root');
  if (!root) return;
  document.documentElement.lang = locale;
  document.documentElement.dir = locale === 'ar' ? 'rtl' : 'ltr';
  document.title = `${brand.name[locale]} - ${brand.tagline[locale]}`;
  applyTheme(theme);

  const langButton = h('button', { type: 'button', class: 'ghost', lang: locale === 'ar' ? 'en' : 'ar', 'aria-label': t(locale, 'langSwitchLabel'), 'data-testid': 'lang-switch' }, t(locale, 'langSwitch'));
  langButton.addEventListener('click', () => {
    if (isRunning() || checksRunning() || proofRunning() || personaRunning() || trialRunning()) return;
    locale = locale === 'ar' ? 'en' : 'ar';
    store.set('locale', locale);
    mount();
  });
  const themeButton = h('button', { type: 'button', class: 'ghost', 'aria-label': t(locale, 'themeLabel'), 'data-testid': 'theme-switch' }, t(locale, theme === 'dark' ? 'themeLight' : 'themeDark'));
  themeButton.addEventListener('click', () => {
    theme = theme === 'dark' ? 'light' : 'dark';
    store.set('theme', theme);
    applyTheme(theme);
    themeButton.textContent = t(locale, theme === 'dark' ? 'themeLight' : 'themeDark');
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
  const saveProblem = h('p', { class: 'honest', role: 'alert', 'data-testid': 'save-problem', hidden: true }, t(locale, isLocal ? 'localSaveFailed' : 'browserSaveFailed'));
  (localStore ?? store).onError = () => {
    saveProblem.hidden = false;
  };
  const other = h('div', { id: 'page' });
  const main = h('main', { id: 'main', tabindex: '-1' }, lab, other);

  const showRoute = (): void => {
    const route = routeFromHash();
    for (const [name, link] of navLinks) {
      if (name === route) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    }
    // The lab stays mounted so a run and the app under test survive navigation.
    lab.hidden = route !== 'lab';
    other.hidden = route === 'lab';
    if (route !== 'manual') leaveManual();
    const page = route === 'home' ? homePage(locale, showRoute) : route === 'manual' ? manualPage(locale, showRoute) : route === 'checks' ? checksPage(locale, BASE, showRoute) : route === 'report' ? reportPage(locale, showRoute) : route === 'library' ? libraryPage(locale, BASE, showRoute) : route === 'quality' ? qualityPage(locale, BASE) : route === 'runs' ? runsPage(locale, BASE) : route === 'android' || route === 'ios' ? phonePage(locale, BASE, route) : route === 'later' ? laterPage(locale) : route === 'settings' ? settingsPage(locale, mount) : '';
    other.replaceChildren(page);
    if (route === 'lab' && window.location.hash.includes('?at=issue')) labApi.showIssues();
    showEvidence();
  };
  // Home and Library show saved work, so they follow it as it changes (a run finishing, an import).
  unsubscribe();
  unsubscribe = workspace.subscribe(() => {
    const route = routeFromHash();
    if (route === 'home') showRoute();
  });
  window.onhashchange = showRoute;

  root.replaceChildren(
    h('a', { class: 'skip', href: '#main' }, t(locale, 'skip')),
    h(
      'header',
      { class: 'top' },
      h('a', { class: 'brand', href: '#/' }, trustedSvg(brand.logoSvg), h('span', {}, h('strong', {}, brand.name[locale]), h('small', {}, brand.tagline[locale]))),
      nav,
      h('div', { class: 'tools' }, langButton, themeButton),
    ),
    saveProblem,
    main,
    h('footer', { class: 'foot' }, h('span', {}, t(locale, 'footer')), ' ', h('a', { href: brand.repoUrl, rel: 'noopener' }, t(locale, 'footerRepo'))),
  );
  showRoute();
}

// The Lab asks for a fresh page when the app under test changes or a website's map was redrawn.
window.addEventListener('qa:remount', () => mount());
// The local app first reads what it keeps on this computer; the public site has nothing to wait for.
if (isLocal) void bootLocal().then(mount, mount);
else mount();
