import { plainText, textHolds } from '@qa/core';
import type { DomOptions } from './dom';

/**
 * What a person can read on the page. A check is about the screen, not about the document: text that is
 * transparent, clipped away, outside the page or in a closed block is not there for anybody, and neither is
 * the hidden half of a sentence. Generated Playwright code asks the same questions (SEEN_HELPER in @qa/codegen).
 *
 * Known limits: text under another layer, and text in the colour of what is behind it, still count as seen.
 */

const NO_TEXT = new Set(['script', 'style', 'noscript', 'template', 'head', 'title']);
const BUTTON_INPUT = 'input[type=submit], input[type=button], input[type=reset]';
const SHOWS_SOMETHING = 'img, svg, canvas, video, picture, input, button, select, textarea, iframe, object, embed';

const clean = (text: string): string => text.replace(/\s+/g, ' ').trim();
/** A label with or without its colon is the same label. */
const labelOf = (text: string): string => plainText(text).replace(/\s*[:\uFF1A]$/, '');
const CELL = 'td, th, [role=cell], [role=gridcell], [role=rowheader], [role=columnheader]';
const ROW = 'tr, [role=row]';

interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** One look at the screen. Styles are read once per element, so a whole page stays quick. */
export class Screen {
  private readonly styles = new Map<Element, CSSStyleDeclaration>();
  private readonly texts = new Map<Element, string>();
  private readonly view: Window & typeof globalThis;

  constructor(
    private readonly doc: Document,
    private readonly options: DomOptions,
  ) {
    this.view = doc.defaultView as Window & typeof globalThis;
  }

  private style(el: Element): CSSStyleDeclaration {
    let style = this.styles.get(el);
    if (!style) this.styles.set(el, (style = this.view.getComputedStyle(el)));
    return style;
  }

  /** Does it stand apart from the text around it? A line break, a cell and a block do; a word drawn letter by letter does not. */
  private apart(el: Element): boolean {
    const { display } = this.style(el);
    return el.tagName === 'BR' || !(display === '' || display === 'contents' || display.startsWith('inline'));
  }

  /** The text of an element as it can be read: what stands apart on the screen has a space between. */
  textOf(el: Element): string {
    const known = this.texts.get(el);
    if (known !== undefined) return known;
    let text = '';
    if (el.matches(BUTTON_INPUT)) text = this.boxSeen(el) ? (el as HTMLInputElement).value : '';
    else if (!NO_TEXT.has(el.tagName.toLowerCase())) {
      for (const node of el.childNodes) {
        if (node.nodeType === 1) {
          const part = this.textOf(node as Element);
          text += this.apart(node as Element) ? ` ${part} ` : part;
        }
        else if (node.nodeType === 3) {
          const value = node.nodeValue ?? '';
          text += value.trim() === '' ? value : this.textSeen(node as Text, el) ? value : ' ';
        }
      }
    }
    this.texts.set(el, text);
    return text;
  }

  private textSeen(node: Text, parent: Element): boolean {
    if (!this.styleShows(parent)) return false;
    if (!this.options.useLayout) return this.placeSeen(null, parent);
    const range = this.doc.createRange();
    range.selectNodeContents(node);
    return [...range.getClientRects()].some((box) => box.width > 0 && box.height > 0 && this.placeSeen(box, parent));
  }

  boxSeen(el: Element): boolean {
    if (!this.styleShows(el)) return false;
    if (!this.options.useLayout) return this.placeSeen(null, el);
    return [...el.getClientRects()].some((box) => box.width > 0 && box.height > 0 && this.placeSeen(box, el));
  }

  private styleShows(el: Element): boolean {
    const style = this.style(el);
    if (style.visibility === 'hidden' || style.visibility === 'collapse') return false;
    // Letters cut out of a picture have a transparent colour and are perfectly readable.
    return !(style.color === 'rgba(0, 0, 0, 0)' && style.backgroundClip !== 'text');
  }

  /** Walks up from the text: is it transparent, clipped away or outside the page? Without layout only the styles are asked. */
  private placeSeen(start: Box | null, from: Element): boolean {
    let box = start;
    /** How the part we came from is placed: some of what is around it does not hold it, and cannot clip it. */
    let placed = 'static';
    for (let el: Element | null = from; el; el = el.parentElement) {
      const style = this.style(el);
      if (style.opacity !== '' && Number(style.opacity) < 0.01) return false;
      if (style.display === 'none') return false;
      if (!box && el.hasAttribute('hidden')) return false;
      // Text written straight into a closed block, or anything in it but its heading.
      if (el === from && el.tagName === 'DETAILS' && !el.hasAttribute('open')) return false;
      const outer: Element | null = el.parentElement;
      if (outer?.tagName === 'DETAILS' && !outer.hasAttribute('open') && outer.querySelector(':scope > summary') !== el) return false;
      if (!box || el === this.doc.body || el === this.doc.documentElement) continue;
      const moved = style.transform !== '' && style.transform !== 'none';
      const holds = placed === 'fixed' ? moved : placed === 'absolute' ? moved || style.position !== 'static' : true;
      if (!holds) continue;
      const [x, y] = [style.overflowX, style.overflowY];
      if (style.display !== 'inline' && style.display !== 'contents' && (x !== 'visible' || y !== 'visible')) {
        const around = el.getBoundingClientRect();
        // What stands in a box that scrolls can be brought into it, so the box answers for it.
        if ([x, y].some((one) => one === 'auto' || one === 'scroll')) box = around;
        else box = { left: Math.max(box.left, around.left), top: Math.max(box.top, around.top), right: Math.min(box.right, around.right), bottom: Math.min(box.bottom, around.bottom) };
        // One point is the usual size of a text that is only there for a screen reader.
        if (box.right - box.left <= 1 || box.bottom - box.top <= 1) return false;
      }
      placed = style.position === 'fixed' || style.position === 'absolute' ? style.position : 'static';
    }
    return !box || this.inReach(box, placed === 'fixed');
  }

  /** Can the page be scrolled to it? Nothing can be scrolled to before the start of a page. */
  private inReach(box: Box, fixed: boolean): boolean {
    const { innerWidth, innerHeight, scrollX, scrollY } = this.view;
    if (fixed) return box.right > 0 && box.bottom > 0 && box.left < innerWidth && box.top < innerHeight;
    if (box.bottom + scrollY <= 0) return false;
    if (this.style(this.doc.body ?? this.doc.documentElement).direction === 'rtl' || this.style(this.doc.documentElement).direction === 'rtl') return box.left + scrollX < this.doc.documentElement.clientWidth;
    return box.right + scrollX > 0;
  }

  /** The smallest element whose readable text holds the wanted text. */
  find(text: string): HTMLElement | null {
    const wanted = plainText(text).toLowerCase();
    const { body } = this.doc;
    if (!wanted || !body) return null;
    // Most looks find nothing. When a word is nowhere in the page, nothing has to be measured.
    const all = `${body.textContent ?? ''} ${[...body.querySelectorAll<HTMLInputElement>(BUTTON_INPUT)].map((one) => one.value).join(' ')}`;
    const known = plainText(all).toLowerCase();
    if (!wanted.split(' ').every((word) => known.includes(word))) return null;
    const visit = (el: Element): Element | null => {
      if (!textHolds(clean(this.textOf(el)), wanted)) return null;
      for (const child of el.children) {
        const hit = visit(child);
        if (hit) return hit;
      }
      return el;
    };
    return visit(body) as HTMLElement | null;
  }

  /** The smallest elements whose whole readable text is the label. */
  private labelsOf(label: string): HTMLElement[] {
    const wanted = labelOf(label);
    if (!wanted || !this.doc.body) return [];
    const first = wanted.split(' ')[0] ?? '';
    const is = (el: Element): boolean => plainText(el.textContent ?? '').includes(first) && labelOf(this.textOf(el)) === wanted;
    return [...this.doc.body.querySelectorAll<HTMLElement>('*')].filter((el) => is(el) && ![...el.children].some(is));
  }

  findExact(label: string): HTMLElement | null {
    return this.labelsOf(label)[0] ?? null;
  }

  /**
   * The label with the value that belongs to it: the last cell of its row, the one cell under it when it heads
   * a column, what follows it in a list, or else whatever stands with it in the same element. `row` are the
   * other cells of that row: a value that is only there may belong to another column.
   */
  valueOf(label: string): { text: string; row: string[] } | null {
    const wanted = labelOf(label);
    let bare: { text: string; row: string[] } | null = null;
    for (const el of this.labelsOf(label)) {
      let box: Element = el;
      // What only wraps the label. A hidden value beside it is still a value that belongs here.
      while (box.parentElement && box.parentElement !== this.doc.body && labelOf(box.parentElement.textContent ?? '') === wanted) box = box.parentElement;
      const found = this.besides(box, clean(this.textOf(el)));
      if (!found) continue;
      if (labelOf(found.text) !== wanted) return found;
      bare ??= found;
    }
    return bare;
  }

  private besides(box: Element, label: string): { text: string; row: string[] } | null {
    const row = box.matches(CELL) ? box.closest(ROW) : null;
    const after = (stop: string): Element[] => {
      const out: Element[] = [];
      for (let next = box.nextElementSibling; next && !next.matches(stop); next = next.nextElementSibling) out.push(next);
      return out;
    };
    if (row) {
      const heads = row.closest('thead') !== null || (row.children.length > 1 && [...row.children].every((cell) => cell.matches('th, [role=columnheader]')));
      if (heads) {
        const at = [...row.children].indexOf(box);
        const under = [...(row.closest('table, [role=table], [role=grid]')?.querySelectorAll(ROW) ?? [])].filter((one) => one !== row && !one.closest('thead, tfoot'));
        // With more than one row under it, nobody can say which one is meant.
        return under.length === 1 ? { text: clean(`${label} ${under[0]?.children[at] ? this.textOf(under[0].children[at]) : ''}`), row: [] } : null;
      }
      const cells = after('nothing')
        .filter((cell) => !cell.querySelector('button, input, select, textarea, [role=button]'))
        .map((cell) => clean(this.textOf(cell)))
        .filter((text) => text !== '');
      return { text: clean(`${label} ${cells.pop() ?? ''}`), row: cells };
    }
    if (box.tagName === 'DT') return { text: clean(`${label} ${after('dt').map((one) => this.textOf(one)).join(' ')}`), row: [] };
    return box.parentElement && { text: clean(this.textOf(box.parentElement)), row: [] };
  }

  /** Which of the pages inside this page a person can see, by their place among all of them. */
  frames(): number[] {
    return [...this.doc.querySelectorAll('iframe, frame')].flatMap((el, at) => (this.boxSeen(el) ? [at] : []));
  }

  /** Nothing to read and nothing to look at. */
  blank(): boolean {
    const { body } = this.doc;
    if (!body) return true;
    return clean(this.textOf(body)) === '' && ![...body.querySelectorAll(SHOWS_SOMETHING)].some((el) => this.boxSeen(el));
  }
}

/** Why a missing text says nothing here: the page itself is not there. */
export type PageTrouble = 'blank' | 'error-page';

export function pageTrouble(doc: Document, options: DomOptions): PageTrouble | null {
  if (new Screen(doc, options).blank()) return 'blank';
  // Not every browser tells the status of a page; then only an empty page is noticed.
  const loaded = doc.defaultView?.performance?.getEntriesByType?.('navigation')[0] as { responseStatus?: number } | undefined;
  return (loaded?.responseStatus ?? 0) >= 400 ? 'error-page' : null;
}

/** A field for a password that can be seen: the mark of a sign-in page. */
export const asksToSignIn = (doc: Document, options: DomOptions): boolean => {
  const view = doc.defaultView;
  return !!view && [...doc.querySelectorAll('input[type=password]')].some((el) => view.getComputedStyle(el).visibility !== 'hidden' && (!options.useLayout || el.getClientRects().length > 0));
};
