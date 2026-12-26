import { accessibleName, clean, describeElement, isVisible, surveyDocument, type DomOptions } from './dom';

/**
 * Looks at a whole page and writes down facts for the checks (@qa/checks turns them into an answer).
 * It only reads and measures. The shapes are plain data, so they cross from a real browser as they are.
 */

const CONTROLS = 'button, a[href], input:not([type=hidden]), select, textarea, [role=button], [role=link], [role=tab], [role=menuitem], [role=checkbox], [role=switch]';
const NOT_TEXT = new Set(['script', 'style', 'noscript', 'template', 'head', 'title', 'option', 'code', 'pre', 'kbd', 'samp', 'svg']);
const ARABIC = /[\u0620-\u064A\u0671-\u06D3]/g;
const LATIN = /[A-Za-z]/g;
/** Letters lost on the way: the replacement mark, Arabic read in the wrong encoding, or a run of question marks where words were. */
const BROKEN = /\uFFFD|(?:[\u00D8\u00D9][\u0080-\u00FF\u0152-\u2122]){3,}|\?{4,}/;
const MOST = 25;

const count = (text: string, letters: RegExp): number => (text.match(letters) ?? []).length;
const short = (text: string): string => (text.length > 90 ? `${text.slice(0, 87)}...` : text);

export interface PageLayout {
  elements: number;
  controls: number;
  sideways: number;
  widest?: string;
  clipped: Array<{ text: string; element: string }>;
  covered: Array<{ name: string; element: string; by: string }>;
  small: Array<{ name: string; element: string; size: string }>;
  brokenImages: string[];
  images: number;
  rawText: string[];
}

/** The text an element holds itself, not through its children. */
const ownText = (el: Element): string => clean([...el.childNodes].filter((node) => node.nodeType === 3).map((node) => node.nodeValue ?? '').join(' '));

export function lookAtLayout(doc: Document, options: DomOptions): PageLayout {
  const view = doc.defaultView;
  const out: PageLayout = { elements: 0, controls: 0, sideways: 0, clipped: [], covered: [], small: [], brokenImages: [], images: 0, rawText: [] };
  if (!view || !doc.body) return out;
  const cache = new Map<Element, boolean>();
  const root = doc.documentElement;
  const wide = root.clientWidth;
  out.sideways = Math.max(0, Math.max(root.scrollWidth, doc.body.scrollWidth) - wide);
  // A page that clips its own overflow cannot be pushed sideways, however wide the inside is.
  const clips = (el: Element): boolean => /^(?:hidden|clip)$/.test(view.getComputedStyle(el).overflowX);
  if (out.sideways > 0 && (clips(root) || clips(doc.body))) out.sideways = 0;
  let furthest = 1;
  for (const el of doc.body.querySelectorAll<HTMLElement>('*')) {
    if (NOT_TEXT.has(el.tagName.toLowerCase()) || el.closest('svg') || !isVisible(el, options, cache)) continue;
    out.elements++;
    const box = el.getBoundingClientRect();
    if (out.sideways > 1) {
      const past = Math.max(box.right - wide, -box.left);
      if (past > furthest) {
        furthest = past;
        out.widest = describeElement(el);
      }
    }
    // A box of one pixel holds text for screen readers only.
    if (out.clipped.length < MOST && box.width > 4 && box.height > 4 && el.scrollWidth > el.clientWidth + 2 && el.clientWidth > 0) {
      const text = ownText(el);
      if (text && /^(?:hidden|clip)$/.test(view.getComputedStyle(el).overflowX)) out.clipped.push({ text: short(text), element: describeElement(el) });
    }
  }
  const small: Array<{ x: number; y: number; name: string; element: string; size: string }> = [];
  const centres: Array<{ x: number; y: number }> = [];
  for (const el of doc.body.querySelectorAll<HTMLElement>(CONTROLS)) {
    if (!isVisible(el, options, cache)) continue;
    out.controls++;
    const style = view.getComputedStyle(el);
    const box = el.getBoundingClientRect();
    if (box.width <= 4 || box.height <= 4 || Number(style.opacity) === 0) continue;
    const name = short(accessibleName(el) || (el.getAttribute('name') ?? '') || el.tagName.toLowerCase());
    const x = box.left + box.width / 2;
    const y = box.top + box.height / 2;
    if (out.covered.length < MOST && style.pointerEvents !== 'none' && x > 0 && y > 0 && x < view.innerWidth && y < view.innerHeight && typeof doc.elementFromPoint === 'function') {
      const top = doc.elementFromPoint(x, y);
      const label = top?.closest('label');
      const mine = !top || el.contains(top) || top.contains(el) || (label !== null && label !== undefined && (label.contains(el) || (el.id !== '' && label.getAttribute('for') === el.id))) || (el.getRootNode() !== doc);
      if (!mine) out.covered.push({ name, element: describeElement(el), by: describeElement(top) });
    }
    centres.push({ x, y });
    const type = (el.getAttribute('type') ?? '').toLowerCase();
    const inText = style.display === 'inline';
    if (!inText && type !== 'checkbox' && type !== 'radio' && (box.width < 24 || box.height < 24)) small.push({ x, y, name, element: describeElement(el), size: `${Math.round(box.width)}x${Math.round(box.height)}` });
  }
  // WCAG 2.5.8 lets a small control be when nothing else to press is within 24 pixels of its middle.
  for (const { x, y, ...one } of small) if (out.small.length < MOST && centres.some((other) => (other.x !== x || other.y !== y) && Math.hypot(other.x - x, other.y - y) < 24)) out.small.push(one);
  for (const image of doc.images) {
    if (!isVisible(image, { useLayout: false }, cache) || !(image.currentSrc || image.src)) continue;
    out.images++;
    if (image.complete && image.naturalWidth === 0 && out.brokenImages.length < MOST) out.brokenImages.push(short(image.getAttribute('src') ?? ''));
  }
  out.rawText = [...new Set(surveyDocument(doc, options).issues.filter((issue) => issue.code === 'raw-text').map((issue) => short(issue.detail)))].slice(0, MOST);
  return out;
}

export interface PageArabic {
  lang: string;
  dir: string;
  arabicLetters: number;
  latinLetters: number;
  texts: number;
  leftToRight: Array<{ text: string; element: string }>;
  spaced: Array<{ text: string; element: string }>;
  broken: string[];
  foreign: string[];
  digits: { arabic: number; western: number };
}

export function lookAtArabic(doc: Document, options: DomOptions): PageArabic {
  const view = doc.defaultView;
  const root = doc.documentElement;
  const out: PageArabic = { lang: root.getAttribute('lang') ?? '', dir: '', arabicLetters: 0, latinLetters: 0, texts: 0, leftToRight: [], spaced: [], broken: [], foreign: [], digits: { arabic: 0, western: 0 } };
  if (!view || !doc.body) return out;
  // The body's direction is the one the words follow, wherever it was set.
  out.dir = view.getComputedStyle(doc.body).direction || root.getAttribute('dir') || '';
  const cache = new Map<Element, boolean>();
  const seen = new Set<string>();
  for (const el of doc.body.querySelectorAll<HTMLElement>('*')) {
    if (NOT_TEXT.has(el.tagName.toLowerCase()) || el.closest('svg, code, pre')) continue;
    const text = ownText(el);
    if (!text || !isVisible(el, options, cache)) continue;
    out.texts++;
    const arabic = count(text, ARABIC);
    const latin = count(text, LATIN);
    out.arabicLetters += arabic;
    out.latinLetters += latin;
    if (/[\u0660-\u0669]/.test(text)) out.digits.arabic++;
    if (/[0-9]/.test(text)) out.digits.western++;
    if (BROKEN.test(text) && out.broken.length < MOST) out.broken.push(short(text));
    if (arabic <= latin || arabic < 3 || seen.has(text)) continue;
    seen.add(text);
    const style = view.getComputedStyle(el);
    const spacing = Number.parseFloat(style.letterSpacing);
    if (Number.isFinite(spacing) && Math.abs(spacing) >= 0.3 && out.spaced.length < MOST) out.spaced.push({ text: short(text), element: describeElement(el) });
    if (style.direction === 'ltr' && style.unicodeBidi !== 'plaintext' && /\s/.test(text) && out.leftToRight.length < MOST) out.leftToRight.push({ text: short(text), element: describeElement(el) });
  }
  out.foreign = [...new Set(surveyDocument(doc, options).issues.filter((issue) => issue.code === 'foreign-text' && !new RegExp(ARABIC.source).test(issue.detail)).map((issue) => short(issue.detail)))].slice(0, MOST);
  return out;
}

/** Every link a visitor can see, with or without a readable name. */
export function lookAtLinks(doc: Document, options: DomOptions): Array<{ name: string; href: string; here: boolean | null }> {
  const cache = new Map<Element, boolean>();
  const out = new Map<string, { name: string; href: string; here: boolean | null }>();
  const page = doc.defaultView?.location.href.replace(/#.*$/, '') ?? '';
  for (const link of doc.querySelectorAll<HTMLAnchorElement>('a[href]')) {
    if (!/^https?:/i.test(link.href) || !isVisible(link, options, cache) || out.has(link.href)) continue;
    const at = link.href.indexOf('#');
    const mark = at >= 0 && link.href.slice(0, at) === page ? decoded(link.href.slice(at + 1)) : null;
    // A place on this very page: it is there or it is not. "#" and "#top" go to the top; "#/x" is a screen of the app.
    const here = mark === null || mark.startsWith('/') || mark.startsWith('!') ? null : mark === '' || mark === 'top' || doc.getElementById(mark) !== null || doc.getElementsByName(mark).length > 0;
    out.set(link.href, { name: short(accessibleName(link) || link.getAttribute('href') || ''), href: link.href, here });
  }
  return [...out.values()];
}

function decoded(text: string): string {
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
}
