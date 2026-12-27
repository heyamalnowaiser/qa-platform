import { hideAcross, hideSecrets, holdsSecret, type PageSurvey, type ResolvedLocator, type SurveyField, type SurveyIssue } from '@qa/core';
import { onlyDecorated, sameField } from './meaning';

/** DOM queries by meaning (role, accessible name, label, visible text). No app-specific selectors. */

export interface DomOptions {
  /** Real browsers have layout; jsdom does not. */
  useLayout: boolean;
}

export function clean(text: string | null | undefined): string {
  return (text ?? '').replace(/\s+/g, ' ').trim();
}

export function isVisible(el: Element, options: DomOptions, cache?: Map<Element, boolean>): boolean {
  const view = el.ownerDocument.defaultView;
  if (!view || !el.isConnected) return false;
  if (!shownInTree(el, view, cache)) return false;
  if (options.useLayout && el.getClientRects().length === 0) return false;
  return true;
}

/** True when neither the element nor any ancestor is hidden. A cache makes a whole-page pass linear. */
function shownInTree(el: Element, view: Window, cache?: Map<Element, boolean>): boolean {
  const known = cache?.get(el);
  if (known !== undefined) return known;
  let shown = !el.hasAttribute('hidden');
  if (shown) {
    const style = view.getComputedStyle(el);
    shown = !(style.display === 'none' || style.visibility === 'hidden' || style.visibility === 'collapse');
  }
  if (shown && el.parentElement) shown = shownInTree(el.parentElement, view, cache);
  cache?.set(el, shown);
  return shown;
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
  return clean(el.textContent) || heldName(el) || clean(el.getAttribute('title'));
}

/**
 * The name a control gets from what it holds when it has no text of its own: the description of
 * a picture inside it, or a label on something inside it. A link around a book cover whose
 * picture is described has a name; a screen reader reads it.
 */
function heldName(el: Element): string {
  const parts: string[] = [];
  for (const inside of el.querySelectorAll('img[alt], [aria-label]')) {
    if (inside.closest('[aria-hidden="true"]')) continue;
    parts.push(inside.tagName.toLowerCase() === 'img' ? clean(inside.getAttribute('alt')) : clean(inside.getAttribute('aria-label')));
  }
  return clean(parts.join(' '));
}

/**
 * True when the style sheet itself draws readable text for this element: a counter ("[1]" on a
 * numbered source link) or plain words. The page code cannot read that text, so such a control
 * is not called nameless. A lone icon glyph is not text.
 */
export function namedByStyle(el: Element): boolean {
  const view = el.ownerDocument.defaultView;
  if (!view) return false;
  return ['::before', '::after'].some((pseudo) => {
    try {
      const content = view.getComputedStyle(el, pseudo).content ?? '';
      return content !== 'none' && content !== 'normal' && /counter\(|[\p{L}\p{N}]/u.test(content);
    } catch {
      return false;
    }
  });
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

/**
 * Best tier wins: exact, then exact ignoring case, then the same name with a count, a hint or a filler
 * word around it. A name that merely contains the wanted one ("Delete account" for "Delete") may be
 * another control, so it is not used: healing looks at it and the user decides.
 */
function bestTier<T>(items: T[], nameOf: (item: T) => string, wanted: string, sameName: (wanted: string, name: string) => boolean): T[] {
  const lower = wanted.toLowerCase();
  const tiers: Array<(name: string) => boolean> = [
    (name) => name === wanted,
    (name) => name.toLowerCase() === lower,
    (name) => sameName(wanted, name),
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
  const element = bestTier(all, accessibleName, wanted, onlyDecorated)[0];
  if (!element) return null;
  const role = roleOf(element);
  const exactName = accessibleName(element);
  // Describe the element the way a replay script will look it up.
  const twins = all.filter((el) => roleOf(el) === role && accessibleName(el) === exactName);
  const locator: ResolvedLocator = { strategy: 'role', role, name: exactName, exact: true };
  if (twins.length > 1) locator.nth = twins.indexOf(element);
  return { element, locator };
}

/** A label may carry a hint after the name ("Email *", "Password (8 letters or more)"); it still holds the whole name. */
const fieldNameHolds = (wanted: string, name: string): boolean => name.toLowerCase().includes(wanted.toLowerCase()) && (onlyDecorated(wanted, name) || sameField(wanted, name));

export function findField(doc: Document, name: string, options: DomOptions): Found | null {
  const wanted = clean(name);
  if (!wanted) return null;
  const all = [...doc.querySelectorAll<HTMLElement>(FIELDS)].filter((el) => isVisible(el, options));
  const byLabel = bestTier(all, (el) => clean(el.getAttribute('aria-label')) || labelText(el), wanted, fieldNameHolds)[0];
  if (byLabel) {
    const label = clean(byLabel.getAttribute('aria-label')) || labelText(byLabel);
    return { element: byLabel, locator: { strategy: 'label', label, exact: true } };
  }
  const byPlaceholder = bestTier(all, (el) => clean(el.getAttribute('placeholder')), wanted, fieldNameHolds)[0];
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

/** The text nodes of a tree, in reading order. */
function textNodes(root: Node): Text[] {
  const doc = root.ownerDocument ?? (root as Document);
  const walker = doc.createTreeWalker(root, 4 /* NodeFilter.SHOW_TEXT */);
  const out: Text[] = [];
  for (let node = walker.nextNode(); node; node = walker.nextNode()) out.push(node as Text);
  return out;
}

/** Style sheets can draw text too (content: "..."). Only what is between quotes is text. */
const hideInCss = (css: string, secrets: readonly string[]): string => css.replace(/"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'/g, (quoted) => `${quoted[0]}${hideSecrets(quoted.slice(1, -1), secrets)}${quoted[0]}`);

/** A picture written inside the page itself as base64 markup can hold readable text. */
function embeddedHolds(address: string, secrets: readonly string[]): boolean {
  const body = /^data:[^,]*;base64,(.*)$/is.exec(address)?.[1];
  if (!body) return false;
  try {
    return holdsSecret(new TextDecoder().decode(Uint8Array.from(atob(body), (char) => char.charCodeAt(0))), secrets);
  } catch {
    return false;
  }
}

/** Takes the secrets out of a copy of a page: its texts (also one split over several elements), its attributes, its style texts. */
function hideInCopy(root: HTMLElement, secrets: readonly string[]): void {
  const doc = root.ownerDocument;
  const comments = doc.createTreeWalker(root, 128 /* NodeFilter.SHOW_COMMENT */);
  const drop: Node[] = [];
  for (let node = comments.nextNode(); node; node = comments.nextNode()) drop.push(node);
  for (const node of [...drop, ...root.querySelectorAll('template, noscript')]) node.parentNode?.removeChild(node);
  for (const style of root.querySelectorAll('style')) style.textContent = hideInCss(style.textContent ?? '', secrets);
  const nodes = textNodes(root).filter((node) => node.parentElement?.tagName.toLowerCase() !== 'style');
  hideAcross(nodes.map((node) => node.data), secrets).forEach((text, i) => {
    const node = nodes[i];
    if (node && node.data !== text) node.data = text;
  });
  for (const el of [root, ...root.querySelectorAll('*')]) {
    for (const attr of [...el.attributes]) {
      if (embeddedHolds(attr.value, secrets)) el.removeAttribute(attr.name);
      else {
        const clean = hideSecrets(attr.value, secrets);
        if (clean !== attr.value) attr.value = clean;
      }
    }
  }
}

/**
 * A self-contained, script-free copy of the page for evidence replay.
 * Field values are written into the copy; password values are masked, and so is every place where the
 * page shows one of `secrets`. The page itself is not touched. What sits in a frame or a shadow tree is
 * not part of the copy. 'unsafe' means a secret could still be read in the copy, so there is none.
 */
export function pictureOf(doc: Document, secrets: readonly string[] = [], maxBytes = 300_000): { html?: string; unsafe?: true } {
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
  if (secrets.length > 0) hideInCopy(root, secrets);
  const html = `<!doctype html>${root.outerHTML}`;
  // The last look. Very short values are in any markup by chance, and each place that shows one was cleaned above.
  if (holdsSecret(html, secrets.filter((value) => value.trim().length >= 4))) return { unsafe: true };
  return html.length > maxBytes ? {} : { html };
}

export function snapshotHtml(doc: Document, maxBytes = 300_000): string | undefined {
  return pictureOf(doc, [], maxBytes).html;
}

export function visibleText(doc: Document, limit = 4000, secrets: readonly string[] = []): string {
  if (!doc.body) return '';
  const copy = doc.body.cloneNode(true) as HTMLElement;
  copy.querySelectorAll('script, style, noscript, template, [hidden]').forEach((n) => n.remove());
  // Hidden before the text is cut, so the cut never leaves half a secret behind.
  const text = clean(hideSecrets(copy.textContent ?? '', secrets));
  return text.length > limit ? `${text.slice(0, limit)}...` : text;
}

/* ---------- Values next to labels ---------- */

/**
 * The deepest visible element whose whole text is exactly the label.
 * This is the element Playwright's getByText(label, { exact: true }) picks.
 */
export function findExactText(doc: Document, label: string, options: DomOptions): HTMLElement | null {
  const wanted = clean(label);
  if (!wanted || !doc.body) return null;
  for (const el of doc.body.querySelectorAll<HTMLElement>('*')) {
    if (SKIP_TEXT.has(el.tagName.toLowerCase())) continue;
    if (clean(el.textContent) !== wanted) continue;
    if ([...el.children].some((child) => clean(child.textContent) === wanted)) continue;
    if (isVisible(el, options)) return el;
  }
  return null;
}

/** The raw text of the element that holds a label and its value (the label's parent). */
export function labelledText(doc: Document, label: string, options: DomOptions): string | null {
  const holder = findExactText(doc, label, options)?.parentElement;
  return holder ? (holder.textContent ?? '') : null;
}

/* ---------- Survey: what is on the screen, by meaning ---------- */

const MESSAGE = '[role=alert], [role=status], [aria-live]';
const RAW_TEXT = /\b(?:undefined|NaN)\b|\[object Object\]|\{\{[^}]*\}\}|^(?:error|خطأ|خطا)\s*#?\d+$|\bnull\b|^[a-z]+(?:\.[a-z_]+)+$/i;
/** An internal code shown to the user: ERR_INS_404, E_TIMEOUT. */
const CODE_TEXT = /(?:^|[\s:(])[A-Z][A-Z0-9]*(?:_[A-Z0-9]+)+(?:[\s.)]|$)/;
const LATIN_WORD = /[A-Za-z]{4,}/;
const ARABIC = /[\u0600-\u06FF]/;

function submitFor(field: HTMLElement, options: DomOptions): string | undefined {
  const form = field.closest('form');
  const pick = (root: Element): string | undefined => {
    const buttons = [...root.querySelectorAll<HTMLElement>('button, input[type=submit]')].filter((b) => isVisible(b, options));
    const submit = buttons.find((b) => (b.getAttribute('type') ?? 'submit').toLowerCase() === 'submit') ?? buttons[0];
    return submit ? accessibleName(submit) || undefined : undefined;
  };
  if (form) return pick(form);
  let node: Element | null = field.parentElement;
  for (let depth = 0; node && depth < 3; depth++, node = node.parentElement) {
    if (node === field.ownerDocument.body) break;
    const name = pick(node);
    if (name) return name;
  }
  return undefined;
}

export function fieldName(el: Element): string {
  return clean(el.getAttribute('aria-label')) || labelTextOf(el) || clean(el.getAttribute('placeholder'));
}

function labelTextOf(el: Element): string {
  const id = el.getAttribute('id');
  if (id) {
    for (const label of el.ownerDocument.querySelectorAll('label')) {
      if (label.getAttribute('for') === id) return clean(label.textContent);
    }
  }
  const wrapping = el.closest('label');
  return wrapping ? clean(wrapping.textContent) : '';
}

function unique(items: string[]): string[] {
  return [...new Set(items.filter((item) => item.length > 0))];
}

/** The attributes that tell one element from another, in the order they are shown. Never "value": what was typed is not repeated. */
const TELLING = ['type', 'id', 'name', 'href', 'src', 'class', 'role'] as const;

function tellingValue(name: string, raw: string): string {
  // An address is shown without what follows "?" or "#": that part can carry tokens and says nothing about which element it is.
  const plain = name === 'href' || name === 'src' ? (raw.split(/[?#]/)[0] ?? '') : raw;
  if (name === 'src') {
    const last = plain.split('/').filter((part) => part.length > 0).pop() ?? plain;
    return plain.includes('/') ? `.../${last.slice(-60)}` : last.slice(-60);
  }
  return plain.length > 60 ? `${plain.slice(0, 57)}...` : plain;
}

/** A few words of markup that say which element this is: its tag and its telling attributes. */
export function describeElement(el: Element): string {
  const parts = [el.tagName.toLowerCase()];
  for (const name of TELLING) {
    const raw = clean(el.getAttribute(name));
    if (raw) parts.push(`${name}="${tellingValue(name, raw)}"`);
  }
  const text = `<${parts.join(' ')}>`;
  return text.length > 200 ? `${text.slice(0, 196)}...>` : text;
}

/** A control with no name: the element, and what it holds instead of a name. */
function describeNameless(el: Element): string {
  const inside = el.querySelector('img, svg, i, span') ?? el.firstElementChild;
  if (!inside) return `${describeElement(el)} with nothing inside`;
  const isPicture = inside.tagName.toLowerCase() === 'img';
  return `${describeElement(el)} holding ${describeElement(inside)} ${isPicture ? (clean(inside.getAttribute('alt')) ? 'and no text' : 'with no alt text') : 'and no text'}`.slice(0, 320);
}

export function surveyDocument(doc: Document, options: DomOptions): PageSurvey {
  const location = doc.defaultView?.location;
  const cache = new Map<Element, boolean>();
  const visible = <T extends Element>(selector: string): T[] => [...doc.querySelectorAll<T>(selector)].filter((el) => isVisible(el, options, cache));
  const issues: SurveyIssue[] = [];

  const clickables = visible<HTMLElement>(CLICKABLE).filter((el) => !(el as HTMLButtonElement).disabled);
  const buttons: string[] = [];
  const links: string[] = [];
  for (const el of clickables) {
    const name = accessibleName(el);
    if (!name) {
      // Only a real browser knows what a style sheet draws; there, text drawn by the style sheet is a name the page code cannot read.
      if (!(options.useLayout && namedByStyle(el))) issues.push({ code: 'unnamed-control', detail: el.tagName.toLowerCase(), element: describeNameless(el) });
      continue;
    }
    (roleOf(el) === 'link' ? links : buttons).push(name);
  }

  const fields: SurveyField[] = [];
  for (const el of visible<HTMLElement>(FIELDS)) {
    const name = fieldName(el);
    if (!name) {
      issues.push({ code: 'unlabelled-field', detail: el.getAttribute('name') ?? el.tagName.toLowerCase(), element: describeElement(el) });
      continue;
    }
    const field: SurveyField = { name, secret: isSecretField(el), required: el.hasAttribute('required') || el.getAttribute('aria-required') === 'true' };
    const submit = submitFor(el, options);
    if (submit) field.submit = submit;
    fields.push(field);
  }

  const headings = unique(visible<HTMLElement>('h1, h2, h3, [role=heading]').map((el) => clean(el.textContent)));
  const messages = unique(visible<HTMLElement>(MESSAGE).map((el) => clean(el.textContent)));

  const values: Array<{ label: string; value: string }> = [];
  /** Labels that stand there with nothing behind them, by the block they are in. */
  const bare: Array<{ label: string; block: Element | null }> = [];
  const figures = new Map<Element | null, number>();
  const texts: string[] = [];
  const taken = new Set([...buttons, ...links, ...headings, ...messages]);
  for (const el of visible<HTMLElement>('body *')) {
    if (SKIP_TEXT.has(el.tagName.toLowerCase()) || el.closest(CLICKABLE) || el.closest('label')) continue;
    const kids = [...el.children];
    if (kids.length === 2 && kids.every((kid) => kid.children.length === 0 && !kid.matches(CLICKABLE) && !kid.matches(FIELDS) && !/^h[1-6]$/i.test(kid.tagName))) {
      const [label, value] = kids.map((kid) => clean(kid.textContent));
      if (label && value && !/\d/.test(label)) {
        values.push({ label, value });
        if (/\d/.test(value)) figures.set(el.parentElement, (figures.get(el.parentElement) ?? 0) + 1);
      } else if (label && value === '' && !/\d/.test(label) && kids[1]?.tagName !== 'IMG') bare.push({ label, block: el.parentElement });
    }
    if (kids.length === 0) {
      const text = clean(el.textContent);
      if (text.length >= 2 && text.length <= 90 && !taken.has(text)) texts.push(text);
    }
  }

  // A label with nothing behind it, in a block where every other label has its number: the number is missing.
  for (const { label, block } of bare) if ((figures.get(block) ?? 0) >= 2 && bare.filter((other) => other.block === block).length === 1) issues.push({ code: 'empty-value', detail: label });

  // Two buttons with the same name cannot be told apart by a screen reader, a tester or a test.
  for (const name of unique(buttons)) if (buttons.filter((other) => other === name).length > 1) issues.push({ code: 'duplicate-control', detail: name });

  const rows: string[][] = [];
  for (const row of visible<HTMLElement>('tbody tr')) {
    const cells = [...row.children].map((cell) => {
      const control = cell.matches(CLICKABLE) ? cell : cell.querySelector(CLICKABLE);
      return control ? accessibleName(control as HTMLElement) : clean(cell.textContent);
    });
    if (cells.some((cell) => cell !== '')) rows.push(cells);
  }

  const ids = new Map<string, number>();
  for (const el of doc.querySelectorAll('[id]')) ids.set(el.id, (ids.get(el.id) ?? 0) + 1);
  for (const [id, count] of ids) if (id && count > 1) issues.push({ code: 'duplicate-id', detail: id });
  for (const img of visible<HTMLElement>('img')) if (!img.hasAttribute('alt')) issues.push({ code: 'image-without-alt', detail: img.getAttribute('src') ?? '', element: describeElement(img) });

  const lang = (doc.documentElement.getAttribute('lang') ?? '').toLowerCase();
  const dir = (doc.documentElement.getAttribute('dir') ?? '').toLowerCase();
  if (lang.startsWith('ar') && dir !== 'rtl') issues.push({ code: 'wrong-direction', detail: `dir="${dir}"` });
  const shown = unique([...buttons, ...links, ...headings, ...messages, ...texts, ...values.map((v) => v.label), ...fields.map((f) => f.name)]);
  for (const text of shown) {
    if (RAW_TEXT.test(text) || CODE_TEXT.test(text)) issues.push({ code: 'raw-text', detail: text });
    // Codes, addresses and numbers are the same in every language; whole Latin words in an Arabic screen are not.
    else if (lang.startsWith('ar') && !ARABIC.test(text) && LATIN_WORD.test(text) && !/[@\d]/.test(text) && text !== text.toUpperCase()) issues.push({ code: 'foreign-text', detail: text });
    else if (lang.startsWith('en') && ARABIC.test(text)) issues.push({ code: 'foreign-text', detail: text });
  }

  return {
    url: location ? `${location.pathname}${location.search}${location.hash}` : '',
    title: doc.title,
    buttons: unique(buttons),
    links: unique(links),
    fields,
    headings,
    messages,
    values,
    texts: unique(texts).slice(0, 80),
    rows,
    issues,
  };
}

/** Every short visible text, used to tell what an action changed. */
export function leafTexts(doc: Document, options: DomOptions): string[] {
  if (!doc.body) return [];
  const out: string[] = [];
  const cache = new Map<Element, boolean>();
  for (const el of doc.body.querySelectorAll<HTMLElement>('*')) {
    if (el.children.length > 0 || SKIP_TEXT.has(el.tagName.toLowerCase())) continue;
    const text = clean(el.textContent);
    if (text && isVisible(el, options, cache)) out.push(text);
  }
  return out;
}
