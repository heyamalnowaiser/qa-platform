import type { Locale } from '@qa/core';
import { pick, TRUST_ABOUT, trustOf, trustWords, type Trust } from '@qa/reports';
import { t } from './i18n';
import { workspace } from './session';
import { h } from './ui';
import type { SavedTest } from './workspace';

/** The Trust Score of one saved test: the number never stands without its parts, the reasons and what would raise it. */

const PILL = { high: 'passed', medium: 'inconclusive', low: 'failed' } as const;

export const trustFor = (saved: SavedTest): Trust => trustOf(saved, workspace.value.heals);
export const trustAbout = (locale: Locale): HTMLElement => h('p', { class: 'muted' }, pick(TRUST_ABOUT, locale));

/** Open from the start on paper and in the report, where nobody can press; folded in the Library. */
export function trustView(locale: Locale, saved: SavedTest, open: boolean): HTMLElement {
  const trust = trustFor(saved);
  const words = trustWords(locale, trust);
  const parts = h('ul', { class: 'mini-steps' }, ...words.parts.map((part) => h('li', { 'data-part': part.part }, h('strong', {}, part.points ? `${part.name}: ${part.points}. ` : `${part.name}. `), part.why)));
  const inside = [parts, words.cap ? h('p', {}, words.cap) : null];
  return h(
    'div',
    { class: 'trust', 'data-testid': 'trust', 'data-trust': trust.level ?? 'not-enough', 'data-score': String(trust.score ?? '') },
    h('span', { class: `pill ${trust.level ? PILL[trust.level] : ''}` }, words.label),
    open ? h('div', {}, ...inside) : h('details', { 'data-testid': 'trust-why' }, h('summary', {}, t(locale, 'trWhy')), ...inside),
    h('p', { class: 'trust-next', 'data-testid': 'trust-next' }, h('strong', {}, t(locale, 'trNext')), ' ', words.next),
  );
}
