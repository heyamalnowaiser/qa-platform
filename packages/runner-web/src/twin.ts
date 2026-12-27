import type { Locale, Step } from '@qa/core';
import { hideSecrets } from '@qa/core';
import { accessibleName, clean, findClickable, findExactText, findField, findVisibleText, isVisible, type DomOptions } from './dom';

/**
 * Reads a page as a tree for the twin runs (TwinSite in @qa/twins compares two of them). It only reads and
 * measures, and the shapes are plain data, so they cross from a real browser as they are.
 */
export interface TwinNode {
  path: string;
  tag: string;
  mark: string;
  text: string;
  whole: string;
  name?: string;
  cut?: true;
  keep?: true;
  words?: 'left' | 'right';
  box?: 'left' | 'right';
  kids: TwinNode[];
}
export interface TwinPage {
  url: string;
  title: string;
  lang: string;
  dir: 'ltr' | 'rtl';
  body: TwinNode;
}

const SKIP = new Set(['script', 'style', 'noscript', 'template', 'svg', 'code', 'pre', 'kbd', 'samp', 'iframe', 'option']);
const CONTROL = 'button, a[href], input:not([type=hidden]), select, textarea, [role=button], [role=link], [role=tab], [role=menuitem], [role=checkbox], [role=switch]';
/** Part of a class or an id that only says which language or direction this is. */
const LANGUAGE = /(?:^|[-_])(?:ar|en|rtl|ltr|arabic|english)$/i;
const MOST = 4000;
const LONG = 300;
const ON_EDGE = 2;
const AWAY = 12;

const ownText = (el: Element): string => clean([...el.childNodes].filter((node) => node.nodeType === 3).map((node) => node.nodeValue ?? '').join(' '));

const markOf = (el: Element): string =>
  [
    ...['id', 'name', 'type', 'role', 'data-testid'].map((name) => (LANGUAGE.test(el.getAttribute(name) ?? '') ? '' : `${name}=${el.getAttribute(name) ?? ''}`)).filter((one) => one !== '' && !one.endsWith('=')),
    ...[...el.classList].filter((name) => !LANGUAGE.test(name)).sort().map((name) => `.${name}`),
  ].join(' ');

export function pathOf(el: Element): string | null {
  const parts: number[] = [];
  let at: Element | null = el;
  while (at && at !== el.ownerDocument.body) {
    const parent: Element | null = at.parentElement;
    if (!parent) return null;
    parts.unshift([...parent.children].indexOf(at));
    at = parent;
  }
  return at ? parts.join('/') : null;
}

function sideOf(left: number, right: number): 'left' | 'right' | undefined {
  if (left <= ON_EDGE && right > AWAY) return 'left';
  if (right <= ON_EDGE && left > AWAY) return 'right';
  return undefined;
}

export function readTwin(doc: Document, options: DomOptions, secrets: readonly string[] = []): TwinPage {
  const view = doc.defaultView;
  const root = doc.documentElement;
  const cache = new Map<Element, boolean>();
  const hide = (text: string): string => hideSecrets(text, secrets);
  const language = (root.getAttribute('lang') ?? '').slice(0, 2).toLowerCase();
  let left = MOST;

  const inside = (el: Element): { left: number; right: number } | null => {
    if (!view) return null;
    const box = el.getBoundingClientRect();
    const style = view.getComputedStyle(el);
    const px = (value: string): number => Number.parseFloat(value) || 0;
    return { left: box.left + px(style.borderLeftWidth) + px(style.paddingLeft), right: box.right - px(style.borderRightWidth) - px(style.paddingRight) };
  };

  const read = (el: Element, path: string): TwinNode | null => {
    if (left <= 0 || SKIP.has(el.tagName.toLowerCase())) return null;
    const kids = [...el.children].flatMap((kid, i) => read(kid, path === '' ? String(i) : `${path}/${i}`) ?? []);
    const control = el.matches(CONTROL);
    const own = ownText(el);
    const visible = isVisible(el as HTMLElement, options, cache);
    if (kids.length === 0 && !(visible && (own || control))) return null;
    left--;
    const text = visible ? hide(own) : '';
    const node: TwinNode = { path, tag: el.tagName.toLowerCase(), mark: markOf(el), text, whole: hide(clean(el.textContent)).slice(0, LONG), kids };
    if (control) node.name = hide(accessibleName(el));
    const said = el.closest('[lang]');
    if (el.closest('[translate="no"], .notranslate') || (said && said !== root && said !== doc.body && (said.getAttribute('lang') ?? '').slice(0, 2).toLowerCase() !== language)) node.keep = true;
    if (!options.useLayout || !view || !visible) return node;
    const html = el as HTMLElement;
    const style = view.getComputedStyle(el);
    const box = el.getBoundingClientRect();
    if (own && box.width > 4 && box.height > 4) {
      const hidden = (value: string): boolean => value === 'hidden' || value === 'clip';
      if ((hidden(style.overflowX) && html.scrollWidth > html.clientWidth + 2) || (hidden(style.overflowY) && html.scrollHeight > html.clientHeight + 4)) node.cut = true;
    }
    if (style.display === 'inline' || style.display === 'contents') return node;
    if (own) {
      const range = doc.createRange();
      const rects = [...el.childNodes].filter((one) => one.nodeType === 3 && clean(one.nodeValue)).flatMap((one) => {
        range.selectNodeContents(one);
        return [...range.getClientRects()];
      });
      const room = inside(el);
      if (room && rects.length > 0) {
        const side = sideOf(Math.min(...rects.map((one) => one.left)) - room.left, room.right - Math.max(...rects.map((one) => one.right)));
        if (side) node.words = side;
      }
    }
    const room = el.parentElement && style.position !== 'absolute' && style.position !== 'fixed' ? inside(el.parentElement) : null;
    const side = room && sideOf(box.left - room.left, room.right - box.right);
    if (side) node.box = side;
    return node;
  };
  const body = (doc.body && read(doc.body, '')) ?? { path: '', tag: 'body', mark: '', text: '', whole: '', kids: [] };
  const where = view?.location;
  const dir = (doc.body && view?.getComputedStyle(doc.body).direction) || root.getAttribute('dir') || 'ltr';
  return { url: hide(where ? `${where.pathname}${where.search}${where.hash}` : ''), title: hide(clean(doc.title)), lang: root.getAttribute('lang') ?? '', dir: dir === 'rtl' ? 'rtl' : 'ltr', body };
}

/** Where the element of a step is in the page's markup, by the rules the step itself uses. */
export function placeOfStep(doc: Document, step: Step, options: DomOptions): string | null {
  const el =
    step.kind === 'click' ? findClickable(doc, step.target.name, options)?.element
    : step.kind === 'fill' ? findField(doc, step.target.name, options)?.element
    : step.kind === 'expectVisible' ? findVisibleText(doc, step.text, options)
    : step.kind === 'expectValue' ? findExactText(doc, step.label, options)
    : null;
  return el ? pathOf(el) : null;
}

/** The address the page names for another language: its own `hreflang` link, or a visible link marked with that language. */
export function namedPage(doc: Document, locale: Locale): string | null {
  const says = (value: string | null): boolean => new RegExp(`^${locale}(?:[-_]|$)`, 'i').test(value ?? '');
  for (const link of doc.querySelectorAll<HTMLAnchorElement | HTMLLinkElement>('link[rel~="alternate"][hreflang], a[href][hreflang], a[href][lang]')) {
    if (says(link.getAttribute('hreflang') ?? link.getAttribute('lang')) && /^https?:/i.test(link.href)) return link.href;
  }
  return null;
}
