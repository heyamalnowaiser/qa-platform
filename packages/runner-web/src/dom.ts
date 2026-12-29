import { hideAcross, hideSecrets, holdsSecret, type PageSurvey, type ResolvedLocator, type SurveyField, type SurveyIssue } from '@qa/core';
import { onlyDecorated, sameField } from './meaning';
import { Screen } from './seen';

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

/** The `label` elements of a field: the one that names it by its id, and the one around it. */
function labelsFor(el: Element): Element[] {
  const id = el.getAttribute('id');
  const named = id ? [...el.ownerDocument.querySelectorAll('label')].filter((label) => label.getAttribute('for') === id) : [];
  const around = el.closest('label');
  return around && !named.includes(around as HTMLLabelElement) && !around.hasAttribute('for') ? [...named, around] : named;
}

/** What the label of a field says. The choices of a list inside it, and what is hidden, are not part of the name. */
function labelText(el: Element): string {
  return labelsFor(el).map((label) => heldText(label, { controls: false })).find((text) => text !== '') ?? '';
}

const CONTROLS = 'button, input, select, textarea';
const ICON_FONT = /icon|symbols|awesome|glyph/i;

/**
 * The words inside an element, without what is hidden. `spoken`: as a screen reader says it, which is how
 * Playwright looks a control up: with the descriptions of its pictures and what the style sheet draws.
 */
function heldText(el: Element, how: { spoken?: boolean; controls?: boolean } = {}): string {
  const view = el.ownerDocument.defaultView;
  if (!view || (el.children.length === 0 && !how.spoken)) return clean(el.textContent);
  const drawn = (of: Element, pseudo: '::before' | '::after'): string => {
    if (!how.spoken) return '';
    let { content } = view.getComputedStyle(of, pseudo);
    content = content ?? '';
    // Only what is between quotes is text; after a slash stands what to say instead.
    const [shown, said] = content.split(/\s\/\s(?=")/);
    return [...(said ?? shown ?? '').matchAll(/"((?:[^"\\]|\\.)*)"/g)].map((part) => (part[1] ?? '').replace(/\\(.)/g, '$1')).join('');
  };
  const read = (of: Element): string => {
    let out = drawn(of, '::before');
    for (const node of of.childNodes) {
      if (node.nodeType === 3) out += node.nodeValue ?? '';
      if (node.nodeType !== 1) continue;
      const one = node as Element;
      const tag = one.tagName.toLowerCase();
      if (['script', 'style', 'noscript', 'template'].includes(tag) || (how.controls === false && one.matches(CONTROLS))) continue;
      const style = view.getComputedStyle(one);
      if (style.display === 'none' || style.visibility === 'hidden' || style.visibility === 'collapse' || one.getAttribute('aria-hidden') === 'true') continue;
      let part: string;
      if (how.spoken) {
        const said = clean(one.getAttribute('aria-label'));
        if (said) part = said;
        else if (tag === 'img') part = clean(one.getAttribute('alt')) || clean(one.getAttribute('title'));
        else if (tag === 'svg') part = clean([...one.children].find((child) => child.tagName.toLowerCase() === 'title')?.textContent);
        else part = read(one);
      } else {
        // The letters of an icon font spell the name of the picture ("shopping_cart"); a person sees the picture.
        if (tag === 'svg' || ICON_FONT.test((style.fontFamily ?? '').split(',')[0] ?? '')) continue;
        part = read(one);
      }
      const inline = style.display === '' || style.display === 'contents' || style.display === 'inline' || (!how.spoken && style.display.startsWith('inline'));
      out += tag === 'br' || !inline ? ` ${part} ` : part;
    }
    return out + drawn(of, '::after');
  };
  return clean(read(el));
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
  return heldText(el) || heldName(el) || clean(el.getAttribute('title'));
}

/**
 * The name a control gets from what it holds when it has no text of its own: the description of
 * a picture inside it, or a label on something inside it. A link around a book cover whose
 * picture is described has a name; a screen reader reads it.
 */
function heldName(el: Element): string {
  const parts: string[] = [];
  for (const inside of el.querySelectorAll('img[alt], [aria-label], svg > title')) {
    if (inside.closest('[aria-hidden="true"]')) continue;
    parts.push(inside.tagName.toLowerCase() === 'img' ? clean(inside.getAttribute('alt')) : clean(inside.getAttribute('aria-label')) || clean(inside.textContent));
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
  if (tag === 'select') return (el as HTMLSelectElement).multiple || (el as HTMLSelectElement).size > 1 ? 'listbox' : 'combobox';
  return tag;
}

const CLICKABLE = 'button, a[href], summary, input[type=submit], input[type=button], input[type=reset], input[type=checkbox], input[type=radio], [role=button], [role=link], [role=tab], [role=menuitem], [role=checkbox], [role=radio], [role=switch]';
const FIELDS = 'input:not([type=hidden]):not([type=submit]):not([type=button]):not([type=reset]):not([type=checkbox]):not([type=radio]), textarea, select';

export interface Found {
  /** What is pressed or typed into. */
  element: HTMLElement;
  /** The control itself, when something else is pressed for it: the drawn box of a checkbox that is not shown. */
  control?: HTMLElement;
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

const BOXES = 'input[type=checkbox], input[type=radio]';

/** The name a screen reader says, which is how a replay script looks a control up. */
function spokenName(el: Element): string {
  const said = textOfIds(el, el.getAttribute('aria-labelledby') ?? '') || clean(el.getAttribute('aria-label'));
  if (said) return said;
  if (!el.matches('input, select, textarea')) return heldText(el, { spoken: true }) || clean(el.getAttribute('title'));
  return clean(labelsFor(el).map((label) => heldText(label, { spoken: true, controls: false })).join(' ')) || accessibleName(el);
}

/** Is it there for a screen reader? Its size and place do not matter. */
function spoken(el: Element): boolean {
  const view = el.ownerDocument.defaultView;
  return !!view && !el.closest('[aria-hidden="true"]') && shownInTree(el, view);
}

/** Where it stands among everything a replay script would find under the same name. Nothing when it stands alone. */
function placeAmong(twins: readonly Element[], el: Element): { nth?: number } {
  const at = twins.indexOf(el);
  return twins.length > 1 && at >= 0 ? { nth: at } : {};
}

function byRole(el: Element, role: string, name: string, among: string): ResolvedLocator {
  const twins = [...el.ownerDocument.querySelectorAll(among)].filter((other) => roleOf(other) === role && spokenName(other) === name && spoken(other));
  return { strategy: 'role', role, name, exact: true, ...placeAmong(twins, el) };
}

/** The whole text of a label as it is written, which is what a replay script compares. */
function writtenText(el: Element): string {
  const copy = el.cloneNode(true) as Element;
  copy.querySelectorAll('script, style, noscript').forEach((part) => part.remove());
  return clean(copy.textContent);
}

function byLabel(el: Element): ResolvedLocator | null {
  const namesOf = (one: Element): string[] => {
    const ids = (one.getAttribute('aria-labelledby') ?? '').split(/\s+/).flatMap((id) => (id ? (one.ownerDocument.getElementById(id) ?? []) : []));
    if (ids.length > 0) return ids.map(writtenText);
    const said = clean(one.getAttribute('aria-label'));
    return said ? [said] : one.matches('input:not([type=hidden]), select, textarea, button, meter, output, progress') ? labelsFor(one).map(writtenText) : [];
  };
  const label = namesOf(el).find((name) => name !== '');
  if (!label) return null;
  const twins = [...el.ownerDocument.querySelectorAll('[aria-label], [aria-labelledby], input, select, textarea, button, meter, output, progress')].filter((other) => namesOf(other).includes(label));
  return { strategy: 'label', label, exact: true, ...placeAmong(twins, el) };
}

/** A checkbox that the page does not show, because it draws one of its own: what a person presses for it. */
function drawnBox(control: HTMLElement, options: DomOptions): HTMLElement | null {
  const label = labelsFor(control).find((one) => isVisible(one, options)) as HTMLElement | undefined;
  if (!label) return null;
  if (!label.querySelector('a, button')) return label;
  // A press in the middle of a label could meet a link in it.
  return ([...label.children].find((part) => part !== control && !part.matches('a, button') && !part.querySelector('a, button, input') && isVisible(part, options)) as HTMLElement | undefined) ?? label;
}

export function findClickable(doc: Document, name: string, options: DomOptions): Found | null {
  const wanted = clean(name);
  if (!wanted) return null;
  const screen = new Screen(doc, options);
  const drawn = new Map<HTMLElement, HTMLElement>();
  const all = [...doc.querySelectorAll<HTMLElement>(CLICKABLE)].filter((el) => {
    const visible = isVisible(el, options);
    if (!el.matches(BOXES) || (visible && screen.boxSeen(el))) return visible;
    const box = drawnBox(el, options);
    if (box) drawn.set(el, box);
    return visible || box !== null;
  });
  const control = bestTier(all, accessibleName, wanted, onlyDecorated)[0] ?? bestTier(all, spokenName, wanted, onlyDecorated)[0];
  if (!control) return null;
  const box = drawn.get(control);
  const found = box && byLabel(control);
  if (box && found) return { element: box, control, locator: found };
  // Describe the element the way a replay script will look it up.
  const said = spokenName(control);
  // The heading of a block that opens has no role there, and a control that is kept from screen readers has no name.
  if (control.tagName === 'SUMMARY' || !spoken(control) || said === '') return { element: control, locator: byText(control) };
  return { element: control, locator: byRole(control, roleOf(control), said, CLICKABLE) };
}

function byText(el: Element): ResolvedLocator {
  const text = writtenText(el) || accessibleName(el);
  const twins = [...el.ownerDocument.querySelectorAll('body *')].filter((other) => !SKIP_TEXT.has(other.tagName.toLowerCase()) && writtenText(other) === text && ![...other.children].some((child) => writtenText(child) === text));
  const self = twins.find((other) => el.contains(other));
  return { strategy: 'text', text, exact: true, ...(self ? placeAmong(twins, self) : {}) };
}

/** A label may carry a hint after the name ("Email *", "Password (8 letters or more)"); it still holds the whole name. */
const fieldNameHolds = (wanted: string, name: string): boolean => name.toLowerCase().includes(wanted.toLowerCase()) && (onlyDecorated(wanted, name) || sameField(wanted, name));

/** The name written for a field, without the hint inside it. */
const labelName = (el: Element): string => textOfIds(el, el.getAttribute('aria-labelledby') ?? '') || clean(el.getAttribute('aria-label')) || labelText(el);

export function findField(doc: Document, name: string, options: DomOptions): Found | null {
  const wanted = clean(name);
  if (!wanted) return null;
  const all = [...doc.querySelectorAll<HTMLElement>(FIELDS)].filter((el) => isVisible(el, options));
  const named = bestTier(all, labelName, wanted, fieldNameHolds)[0];
  if (named) {
    // A list is found by its role: a replay script then knows that a choice is made, not typed.
    if (named.tagName === 'SELECT' && spoken(named)) return { element: named, locator: byRole(named, roleOf(named), spokenName(named), 'select, [role=combobox], [role=listbox]') };
    return { element: named, locator: byLabel(named) ?? { strategy: 'label', label: labelName(named), exact: true } };
  }
  const hinted = bestTier(all, (el) => clean(el.getAttribute('placeholder')), wanted, fieldNameHolds)[0];
  if (hinted) {
    const text = clean(hinted.getAttribute('placeholder'));
    const twins = [...doc.querySelectorAll('[placeholder]')].filter((el) => clean(el.getAttribute('placeholder')) === text);
    return { element: hinted, locator: { strategy: 'placeholder', text, exact: true, ...placeAmong(twins, hinted) } };
  }
  return null;
}

const SKIP_TEXT = new Set(['script', 'style', 'noscript', 'template', 'head', 'title']);

/** The deepest element whose readable text contains the wanted text (case-insensitive). See Screen for what can be read. */
export function findVisibleText(doc: Document, text: string, options: DomOptions): HTMLElement | null {
  const screen = new Screen(doc, options);
  const hit = screen.find(text);
  if (hit) return hit;
  // A page inside this page is on the screen as well. One of another website is closed to a script; the browser engine asks it by itself.
  for (const at of screen.frames()) {
    const frame = doc.querySelectorAll<HTMLIFrameElement>('iframe, frame')[at];
    try {
      if (frame?.contentDocument?.defaultView && findVisibleText(frame.contentDocument, text, options)) return frame;
    } catch {
      // Closed.
    }
  }
  return null;
}

/** The choice of a list that a person means: by what it says, or by its value in the page. */
export function choiceOf(list: HTMLSelectElement, wanted: string): HTMLOptionElement | null {
  const options = [...list.options];
  return options.find((one) => one.value === wanted) ?? options.find((one) => clean(one.label || one.textContent) === clean(wanted)) ?? null;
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
    const choice = choiceOf(el, value);
    if (choice) choice.selected = true;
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
 * The deepest element whose whole readable text is exactly the label.
 * This is the element Playwright's getByText(label, { exact: true }) picks.
 */
export function findExactText(doc: Document, label: string, options: DomOptions): HTMLElement | null {
  return new Screen(doc, options).findExact(label);
}

/** A label with the readable value that belongs to it. See Screen.valueOf for which one that is. */
export function labelledText(doc: Document, label: string, options: DomOptions): string | null {
  return new Screen(doc, options).valueOf(label)?.text ?? null;
}

/** The other values in the row of a label. One of them may be what a test means. */
export function besideLabel(doc: Document, label: string, options: DomOptions): string[] {
  return new Screen(doc, options).valueOf(label)?.row ?? [];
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
  return labelName(el) || clean(el.getAttribute('placeholder'));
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
