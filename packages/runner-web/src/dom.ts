import type { ResolvedLocator } from '@qa/core';

/** DOM queries by meaning (role, accessible name, label, visible text). No app-specific selectors. */

export interface DomOptions {
  /** Real browsers have layout; jsdom does not. */
  useLayout: boolean;
}

export function clean(text: string | null | undefined): string {
  return (text ?? '').replace(/\s+/g, ' ').trim();
}

export function isVisible(el: Element, options: DomOptions): boolean {
  const view = el.ownerDocument.defaultView;
  if (!view || !el.isConnected) return false;
  for (let node: Element | null = el; node; node = node.parentElement) {
    if (node.hasAttribute('hidden')) return false;
    const style = view.getComputedStyle(node);
    if (style.display === 'none' || style.visibility === 'hidden' || style.visibility === 'collapse') return false;
  }
  if (options.useLayout && el.getClientRects().length === 0) return false;
  return true;
}

function textOfIds(el: Element, ids: string): string {
  return clean(
    ids
      .split(/\s+/)
      .map((id) => el.ownerDocument.getElementById(id)?.textContent ?? '')
      .join(' '),
  );
}

function labelText(el: Element): string {
  const id = el.getAttribute('id');
  if (id) {
    for (const label of el.ownerDocument.querySelectorAll('label')) {
      if (label.getAttribute('for') === id) return clean(label.textContent);
    }
  }
  const wrapping = el.closest('label');
  return wrapping ? clean(wrapping.textContent) : '';
}

/** A simplified accessible-name computation, enough for buttons, links and fields. */
export function accessibleName(el: Element): string {
  const labelledBy = el.getAttribute('aria-labelledby');
  if (labelledBy) {
    const text = textOfIds(el, labelledBy);
    if (text) return text;
  }
  const ariaLabel = clean(el.getAttribute('aria-label'));
  if (ariaLabel) return ariaLabel;
  const tag = el.tagName.toLowerCase();
  if (tag === 'input' || tag === 'textarea' || tag === 'select') {
    const type = (el.getAttribute('type') ?? '').toLowerCase();
    if (tag === 'input' && (type === 'submit' || type === 'button' || type === 'reset')) return clean(el.getAttribute('value'));
    return labelText(el) || clean(el.getAttribute('title')) || clean(el.getAttribute('placeholder'));
  }
  if (tag === 'img') return clean(el.getAttribute('alt'));
  return clean(el.textContent) || clean(el.getAttribute('title'));
}

export function roleOf(el: Element): string {
  const explicit = clean(el.getAttribute('role'));
  if (explicit) return explicit;
  const tag = el.tagName.toLowerCase();
  if (tag === 'button' || tag === 'summary') return 'button';
  if (tag === 'a') return 'link';
  if (tag === 'input') {
    const type = (el.getAttribute('type') ?? 'text').toLowerCase();
    if (type === 'submit' || type === 'button' || type === 'reset') return 'button';
    if (type === 'checkbox') return 'checkbox';
    if (type === 'radio') return 'radio';
    return 'textbox';
  }
  if (tag === 'textarea') return 'textbox';
  if (tag === 'select') return 'combobox';
  return tag;
}

const CLICKABLE = 'button, a[href], summary, input[type=submit], input[type=button], input[type=reset], input[type=checkbox], input[type=radio], [role=button], [role=link], [role=tab], [role=menuitem], [role=checkbox], [role=radio], [role=switch]';
const FIELDS = 'input:not([type=hidden]):not([type=submit]):not([type=button]):not([type=reset]):not([type=checkbox]):not([type=radio]), textarea, select';

export interface Found {
  element: HTMLElement;
  locator: ResolvedLocator;
}

/** Best tier wins: exact, then exact ignoring case, then contains ignoring case. */
function bestTier<T>(items: T[], nameOf: (item: T) => string, wanted: string): T[] {
  const lower = wanted.toLowerCase();
  const tiers: Array<(name: string) => boolean> = [
    (name) => name === wanted,
    (name) => name.toLowerCase() === lower,
    (name) => name.toLowerCase().includes(lower),
  ];
  for (const tier of tiers) {
    const hits = items.filter((item) => {
      const name = nameOf(item);
      return name.length > 0 && tier(name);
    });
    if (hits.length > 0) return hits;
  }
  return [];
}

export function findClickable(doc: Document, name: string, options: DomOptions): Found | null {
  const wanted = clean(name);
  if (!wanted) return null;
  const all = [...doc.querySelectorAll<HTMLElement>(CLICKABLE)].filter((el) => isVisible(el, options));
  const element = bestTier(all, accessibleName, wanted)[0];
  if (!element) return null;
  const role = roleOf(element);
  const exactName = accessibleName(element);
  // Describe the element the way a replay script will look it up.
  const twins = all.filter((el) => roleOf(el) === role && accessibleName(el) === exactName);
  const locator: ResolvedLocator = { strategy: 'role', role, name: exactName, exact: true };
  if (twins.length > 1) locator.nth = twins.indexOf(element);
  return { element, locator };
}

export function findField(doc: Document, name: string, options: DomOptions): Found | null {
  const wanted = clean(name);
  if (!wanted) return null;
  const all = [...doc.querySelectorAll<HTMLElement>(FIELDS)].filter((el) => isVisible(el, options));
  const byLabel = bestTier(all, (el) => clean(el.getAttribute('aria-label')) || labelText(el), wanted)[0];
  if (byLabel) {
    const label = clean(byLabel.getAttribute('aria-label')) || labelText(byLabel);
    return { element: byLabel, locator: { strategy: 'label', label, exact: true } };
  }
  const byPlaceholder = bestTier(all, (el) => clean(el.getAttribute('placeholder')), wanted)[0];
  if (byPlaceholder) {
    return { element: byPlaceholder, locator: { strategy: 'placeholder', text: clean(byPlaceholder.getAttribute('placeholder')), exact: true } };
  }
  return null;
}

const SKIP_TEXT = new Set(['script', 'style', 'noscript', 'template', 'head', 'title']);

/** The deepest visible element whose text contains the wanted text (case-insensitive). */
export function findVisibleText(doc: Document, text: string, options: DomOptions): HTMLElement | null {
  const wanted = clean(text).toLowerCase();
  if (!wanted || !doc.body) return null;
  const visit = (el: Element): HTMLElement | null => {
    if (SKIP_TEXT.has(el.tagName.toLowerCase())) return null;
    if (!clean(el.textContent).toLowerCase().includes(wanted)) return null;
    for (const child of el.children) {
      const hit = visit(child);
      if (hit) return hit;
    }
    // No child holds the whole text, so this element is the smallest holder.
    const childHolds = [...el.children].some((c) => clean(c.textContent).toLowerCase().includes(wanted));
    if (childHolds) return null;
    return isVisible(el, options) ? (el as HTMLElement) : null;
  };
  return visit(doc.body);
}

/** Set a field value the way typing would, so frameworks notice. */
export function setFieldValue(el: HTMLElement, value: string): void {
  const view = el.ownerDocument.defaultView;
  if (!view) return;
  el.focus();
  if (el instanceof view.HTMLInputElement || el instanceof view.HTMLTextAreaElement) {
    const proto = el instanceof view.HTMLInputElement ? view.HTMLInputElement.prototype : view.HTMLTextAreaElement.prototype;
    const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
    if (setter) setter.call(el, value);
    else el.value = value;
  } else if (el instanceof view.HTMLSelectElement) {
    el.value = value;
  }
  el.dispatchEvent(new view.Event('input', { bubbles: true }));
  el.dispatchEvent(new view.Event('change', { bubbles: true }));
}

const MASK = '\u2022\u2022\u2022\u2022\u2022\u2022';

export function isSecretField(el: Element): boolean {
  return el.tagName.toLowerCase() === 'input' && (el.getAttribute('type') ?? '').toLowerCase() === 'password';
}

/**
 * A self-contained, script-free copy of the page for evidence replay.
 * Field values are written into the copy; password values are masked.
 */
export function snapshotHtml(doc: Document, maxBytes = 300_000): string | undefined {
  const root = doc.documentElement.cloneNode(true) as HTMLElement;
  const liveFields = doc.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('input, textarea');
  const copyFields = root.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('input, textarea');
  liveFields.forEach((live, i) => {
    const copy = copyFields[i];
    if (!copy) return;
    const value = isSecretField(live) ? (live.value ? MASK : '') : live.value;
    if (copy.tagName.toLowerCase() === 'textarea') copy.textContent = value;
    else {
      copy.setAttribute('value', value);
      if (isSecretField(live)) copy.setAttribute('type', 'text');
    }
  });
  root.querySelectorAll('script, link[rel=modulepreload], link[rel=stylesheet], meta[http-equiv], base, iframe').forEach((n) => n.remove());
  root.querySelectorAll('*').forEach((el) => {
    for (const attr of [...el.attributes]) {
      if (attr.name.startsWith('on')) el.removeAttribute(attr.name);
    }
  });
  let css = '';
  for (const sheet of doc.styleSheets) {
    try {
      for (const rule of sheet.cssRules) css += `${rule.cssText}\n`;
    } catch {
      // A cross-origin sheet cannot be read; the snapshot simply goes without it.
    }
  }
  const head = root.querySelector('head');
  if (head && css) {
    const style = doc.createElement('style');
    style.textContent = css;
    head.appendChild(style);
  }
  const html = `<!doctype html>${root.outerHTML}`;
  return html.length > maxBytes ? undefined : html;
}

export function visibleText(doc: Document, limit = 4000): string {
  if (!doc.body) return '';
  const copy = doc.body.cloneNode(true) as HTMLElement;
  copy.querySelectorAll('script, style, noscript, template, [hidden]').forEach((n) => n.remove());
  const text = clean(copy.textContent);
  return text.length > limit ? `${text.slice(0, limit)}...` : text;
}
