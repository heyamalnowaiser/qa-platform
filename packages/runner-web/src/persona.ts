import { accessibleName, clean, findClickable, findField, isVisible, namedByStyle, type DomOptions } from './dom';

/**
 * What the tester personalities (@qa/personas) need to know about a page. Everything here only reads.
 */

/** Two presses further apart than this are not a quick double press any more, and prove nothing about one. */
export const QUICK_MS = 400;
/** A hand presses twice within about this time. */
const HAND_MS = 120;

/**
 * Was it no quick double press after all? `made`: the second press found the control. When it did not, the app took
 * the control away, which is the app's own guard only if a hand would have met it as well. On a slow computer the
 * answer to the first press may simply have come before our second one, and that says nothing about the app.
 */
export const cameLate = (gapMs: number, made: boolean): boolean => gapMs > (made ? QUICK_MS : HAND_MS);

const bareHash = (hash: string): string => (hash === '#/' || hash === '#' ? '' : hash);

/** The same page, however its address is written: "/", "#/" and no hash at all are one start page. */
export function sameAddress(a: string, b: string): boolean {
  if (!URL.canParse(a) || !URL.canParse(b)) return false;
  const [one, two] = [new URL(a), new URL(b)];
  const path = (url: URL): string => url.pathname.replace(/\/(?:index\.html?)?$/, '');
  return one.origin === two.origin && path(one) === path(two) && one.search === two.search && bareHash(one.hash) === bareHash(two.hash);
}

/** The first visible link that leads to this address. */
export function linkTo(doc: Document, address: string, options: DomOptions): HTMLAnchorElement | null {
  for (const link of doc.querySelectorAll<HTMLAnchorElement>('a[href]')) if (sameAddress(link.href, address) && isVisible(link, options)) return link;
  return null;
}

/**
 * The browser itself is telling the user what is missing: a form with rules of its own ("required")
 * was not sent, and the browser shows a small message that is not part of the page.
 */
export function browserAsks(pressed: Element): boolean {
  const form = pressed.closest('form');
  if (!form || form.noValidate || pressed.hasAttribute('formnovalidate')) return false;
  const tag = pressed.tagName.toLowerCase();
  const type = (pressed.getAttribute('type') ?? '').toLowerCase();
  const submits = (tag === 'button' && (type === '' || type === 'submit')) || (tag === 'input' && (type === 'submit' || type === 'image'));
  return submits && !form.checkValidity();
}

const hasWords = (text: string): boolean => /[\p{L}\p{N}]/u.test(text);

/** The text a person can read in an element, without what is hidden. */
function readable(el: Element, options: DomOptions): string {
  let out = '';
  for (const node of el.childNodes) {
    if (node.nodeType === 3) out += node.textContent ?? '';
    else if (node.nodeType === 1 && isVisible(node as Element, options)) out += ` ${readable(node as Element, options)}`;
  }
  return clean(out);
}

/** Far off the screen or one dot wide: text kept for screen readers only. */
function unseen(el: Element, options: DomOptions): boolean {
  if (!isVisible(el, options)) return true;
  if (!options.useLayout) return false;
  const box = el.getBoundingClientRect();
  return box.width <= 2 || box.height <= 2;
}

/**
 * Is the control named in words on the screen? "no-words": a button that shows only a sign or a
 * picture. "no-label": a field with nothing readable beside it or just before it, not even a hint
 * inside. Anything doubtful is not reported.
 */
export function namelessOnScreen(doc: Document, kind: 'click' | 'fill', name: string, options: DomOptions): 'no-words' | 'no-label' | null {
  if (kind === 'click') {
    const el = findClickable(doc, name, options)?.element;
    if (!el) return null;
    const type = (el.getAttribute('type') ?? '').toLowerCase();
    if (el.tagName.toLowerCase() === 'input') return type === 'checkbox' || type === 'radio' || hasWords(el.getAttribute('value') ?? '') || type === 'submit' ? null : 'no-words';
    const seen = [...el.querySelectorAll('*')].filter((child) => child.children.length === 0 && !unseen(child, options));
    const own = [...el.childNodes].some((node) => node.nodeType === 3 && hasWords(node.textContent ?? ''));
    return own || seen.some((child) => hasWords(child.textContent ?? '')) || namedByStyle(el) || seen.some((child) => namedByStyle(child)) ? null : 'no-words';
  }
  const el = findField(doc, name, options)?.element as HTMLInputElement | undefined;
  if (!el) return null;
  if (hasWords(el.getAttribute('placeholder') ?? '')) return null;
  const labels = [...(el.labels ?? []), ...(el.getAttribute('aria-labelledby') ?? '').split(/\s+/).flatMap((id) => (id ? [doc.getElementById(id)] : []))];
  if (labels.some((label) => label && !unseen(label, options) && hasWords(readable(label, options)))) return null;
  // Words right beside it, or just before the box it sits in, do the work of a label for the eye, whatever the markup says.
  const names = (node: Node | null): boolean => {
    if (!node || node.contains(el)) return false;
    if (node.nodeType === 3) return hasWords(node.textContent ?? '');
    const one = node as Element;
    return node.nodeType === 1 && !one.matches('button, a, input, select, textarea, table, ul, ol') && !one.querySelector('button, input, select, textarea, table') && !unseen(one, options) && hasWords(readable(one, options)) && readable(one, options).length <= 80;
  };
  const box = el.parentElement;
  if (box && ([...box.childNodes].some(names) || (box !== doc.body && names(box.previousElementSibling)))) return null;
  return accessibleName(el) ? 'no-label' : null;
}
