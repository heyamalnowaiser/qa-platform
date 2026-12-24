import { clean, isVisible, surveyDocument, type DomOptions } from './dom';
import { valueShows, type ValueSpec } from '@qa/core';
import { similarity } from './heal';
import { words } from './meaning';

/**
 * A check asked for the value next to a label, and the label is not on the screen. Two very different
 * things look like that: the app does not show the value (a bug), or the test calls it by another name
 * or the engine cannot read it (not a bug). This decides which, and only says "missing" when nothing
 * on the screen could be the value: not under the label's words, not under a similar label, not alone,
 * and nothing that could hold it is out of reach.
 */
export interface MissingLabel {
  missing: boolean;
  /** What could be the value under another name. */
  seen: string[];
}

const UNREADABLE = 'iframe, frame, canvas, object, embed';

export function missingLabel(doc: Document, label: string, expected: ValueSpec, options: DomOptions): MissingLabel {
  if (!doc.body) return { missing: false, seen: [] };
  const elements = [...doc.body.querySelectorAll<HTMLElement>('*')];
  // Something on the page that cannot be read, or a page that says it is still working.
  if (elements.some((el) => (el.matches(UNREADABLE) || el.shadowRoot !== null || el.tagName.includes('-') || el.getAttribute('aria-busy') === 'true') && isVisible(el, options))) return { missing: false, seen: [] };

  // The visible text of every element that holds text of its own, whole: "Total to pay is <b>90</b>".
  const texts = elements.filter((el) => !el.matches('script, style, noscript, template') && [...el.childNodes].some((node) => node.nodeType === 3 && clean(node.nodeValue) !== '') && isVisible(el, options)).map((el) => clean(el.textContent));
  // An empty page tells nothing about one value.
  if (texts.length === 0) return { missing: false, seen: [] };
  const wanted = words(label);
  const holds = (text: string): boolean => {
    const row = words(text);
    return wanted.length > 0 && wanted.every((word) => row.includes(word));
  };
  const survey = surveyDocument(doc, options);
  const close = survey.values.filter((pair) => holds(pair.label) || words(pair.label).every((word) => wanted.includes(word)) || similarity(label, pair.label) >= 0.5 || valueShows(pair.value, expected)).map((pair) => pair.label);
  const seen = [...close, ...texts.filter((text) => holds(text) || valueShows(text, expected))];
  return { missing: seen.length === 0, seen: [...new Set(seen)].map((text) => (text.length > 80 ? `${text.slice(0, 80)}...` : text)).slice(0, 3) };
}
