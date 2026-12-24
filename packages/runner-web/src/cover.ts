import { holdsSecret, secretSpans } from '@qa/core';
import { isSecretField } from './dom';

/**
 * Where a page shows a secret, as boxes on the screen, so a picture of it can be painted over
 * afterwards. Nothing in the page is changed: it is only read and measured.
 *
 * Read: text (also split over several elements), values and placeholders of fields, the text a broken
 * picture shows, open shadow trees. A place that shows something no code can read (a drawing surface,
 * a video, a picture made inside the page) is covered whole.
 */

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}
export interface Coverage {
  boxes: Box[];
  /** The secret shows in a place whose position is not known: no picture can be trusted. */
  unsafe: boolean;
  /** Everything readable on the page, for asking later whether it showed a value. */
  text: string;
  width: number;
  height: number;
}

const SKIP = new Set(['script', 'style', 'noscript', 'template', 'head', 'title']);
const PAY_FIELD = 'input[autocomplete^="cc-" i], input[name*="card" i], input[name*="cvv" i], input[name*="cvc" i], input[name*="iban" i]';
const UNREADABLE = new Set(['canvas', 'video', 'object', 'embed']);
/** Letters may reach a little outside their line box. */
const PAD = 3;

export function coverage(doc: Document, secrets: readonly string[]): Coverage {
  const view = doc.defaultView;
  const width = view?.innerWidth ?? 0;
  const height = view?.innerHeight ?? 0;
  const boxes: Box[] = [];
  let unsafe = false;
  const hiding = secrets.length > 0;

  const add = (rect: DOMRect): void => {
    if (rect.width <= 0 || rect.height <= 0 || rect.right < 0 || rect.bottom < 0 || rect.left > width || rect.top > height) return;
    boxes.push({ x: Math.floor(rect.left) - PAD, y: Math.floor(rect.top) - PAD, w: Math.ceil(rect.width) + 2 * PAD + 1, h: Math.ceil(rect.height) + 2 * PAD + 1 });
  };

  const pieces: Array<{ text: string; node?: Text; el?: Element }> = [];
  const alone: string[] = [];
  const range = doc.createRange();

  const visit = (node: Node): void => {
    if (node.nodeType === 3) {
      range.selectNodeContents(node);
      // A text that takes no room on the screen is not in the picture, and does not come between two that are.
      if (range.getClientRects().length > 0) pieces.push({ text: (node as Text).data, node: node as Text });
      return;
    }
    if (node.nodeType !== 1 && node.nodeType !== 11) return;
    if (node.nodeType === 1) {
      const el = node as HTMLElement;
      const tag = el.tagName.toLowerCase();
      if (SKIP.has(tag)) return;
      if (tag === 'input' || tag === 'textarea' || tag === 'select') {
        if (isSecretField(el) || el.matches(PAY_FIELD)) add(el.getBoundingClientRect());
        else if (el.getClientRects().length > 0) {
          const field = el as HTMLInputElement;
          const shown = tag === 'select' ? [...(el as HTMLSelectElement).options].map((option) => option.text).join('\n') : field.type === 'hidden' ? '' : field.value || field.placeholder;
          pieces.push({ text: shown, el });
        }
        return;
      }
      if (hiding) {
        const made = tag === 'img' && /^(?:data|blob):/i.test((el as HTMLImageElement).currentSrc || (el as HTMLImageElement).src);
        if (UNREADABLE.has(tag) || made) add(el.getBoundingClientRect());
        const alt = tag === 'img' ? (el.getAttribute('alt') ?? '') : '';
        if (alt) {
          alone.push(alt);
          if (holdsSecret(alt, secrets)) add(el.getBoundingClientRect());
        }
        for (const pseudo of ['::before', '::after', '::marker']) {
          const content = view?.getComputedStyle(el, pseudo).content ?? '';
          if (content === '' || content === 'none' || content === 'normal') continue;
          const drawn = content.replace(/attr\(\s*([\w-]+)[^)]*\)/g, (_all, name: string) => el.getAttribute(name) ?? '').replace(/"\s*"/g, '').replace(/\\(["'\\])/g, '$1');
          alone.push(drawn);
          // Text drawn by the style sheet has no position the page can be asked for.
          if (holdsSecret(drawn, secrets)) unsafe = true;
        }
      }
      if (el.shadowRoot) return visit(el.shadowRoot);
      if (tag === 'slot') {
        const given = (el as HTMLSlotElement).assignedNodes({ flatten: true });
        if (given.length > 0) return given.forEach(visit);
      }
    }
    node.childNodes.forEach(visit);
  };
  if (doc.body) visit(doc.body);

  for (const spans of secretSpans(pieces.map((piece) => piece.text), secrets)) {
    let placed = false;
    for (const span of spans) {
      const piece = pieces[span.piece];
      if (piece?.el) {
        add(piece.el.getBoundingClientRect());
        placed = true;
      } else if (piece?.node) {
        range.setStart(piece.node, span.start);
        range.setEnd(piece.node, span.end);
        const rects = [...range.getClientRects()];
        rects.forEach(add);
        placed ||= rects.length > 0;
      }
    }
    if (!placed) unsafe = true;
  }
  return { boxes, unsafe, text: [pieces.map((piece) => piece.text).join(''), ...alone].join('\n'), width, height };
}
