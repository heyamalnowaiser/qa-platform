import type { Locale } from '@qa/core';
import { applyTheme, brand, type Theme } from './brand';
import { t } from './i18n';
import { createLab, isRunning } from './lab';
import { laterPage, runsPage } from './pages';
import { BrowserStore } from './storage';
import { h, trustedSvg } from './ui';

type Route = 'lab' | 'runs' | 'later';

const BASE = import.meta.env.BASE_URL;
const store = new BrowserStore();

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
  const hash = window.location.hash;
  return hash === '#/runs' ? 'runs' : hash === '#/later' ? 'later' : 'lab';
}

let locale = initialLocale();
let theme = initialTheme();

function mount(): void {
  const root = document.getElementById('root');
  if (!root) return;
  document.documentElement.lang = locale;
  document.documentElement.dir = locale === 'ar' ? 'rtl' : 'ltr';
  document.title = `${brand.name[locale]} - ${brand.tagline[locale]}`;
  applyTheme(theme);

  const langButton = h('button', { type: 'button', class: 'ghost', lang: locale === 'ar' ? 'en' : 'ar', 'aria-label': t(locale, 'langSwitchLabel'), 'data-testid': 'lang-switch' }, t(locale, 'langSwitch'));
  langButton.addEventListener('click', () => {
    if (isRunning()) return;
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
    ['lab', '#/', t(locale, 'navLab')],
    ['runs', '#/runs', t(locale, 'navRuns')],
    ['later', '#/later', t(locale, 'navLater')],
  ];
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
    other.replaceChildren(route === 'runs' ? runsPage(locale, BASE) : route === 'later' ? laterPage(locale) : '');
  };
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
    main,
    h('footer', { class: 'foot' }, h('span', {}, t(locale, 'footer')), ' ', h('a', { href: brand.repoUrl, rel: 'noopener' }, t(locale, 'footerRepo'))),
  );
  showRoute();
}

mount();
