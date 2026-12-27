import type { Locale } from '@qa/core';
import { healDecisionLabel, healReviewLabel, healSummary, stamp } from '@qa/reports';
import { healStats, type HealRecord } from '@qa/workspace';
import { t, type StringKey } from './i18n';
import { currentProfile, workspace } from './session';
import { h } from './ui';

/** The user's own repairs: what was proposed, what they decided, and the one thing only a person can say, whether it was right. */

export const myHeals = (): HealRecord[] => workspace.value.heals.filter((one) => one.appId === currentProfile().id);

/** Asks about one repair, or shows what was said. `changed` draws the place it stands in again. */
export function healReview(locale: Locale, id: string, changed: () => void): HTMLElement {
  const tr = (key: StringKey, params?: Record<string, string | number>): string => t(locale, key, params);
  const heal = workspace.value.heals.find((one) => one.id === id);
  if (!heal) return h('div', {});
  const names = { from: heal.from, to: heal.to };
  const button = (key: StringKey, testId: string, onClick: () => void, cls = 'chip'): HTMLButtonElement => {
    const node = h('button', { type: 'button', class: cls, 'data-testid': testId }, tr(key, names));
    node.addEventListener('click', () => {
      onClick();
      changed();
    });
    return node;
  };
  const box = h('div', { class: 'heal-review', 'data-heal': heal.id, 'data-review': heal.review ?? 'none' });
  if (!heal.review) {
    box.append(h('p', { dir: 'auto' }, tr('hlAsk', names)), h('div', { class: 'chips' }, button('hlRight', 'heal-right', () => workspace.reviewHeal(id, 'right')), button('hlWrong', 'heal-wrong', () => workspace.reviewHeal(id, 'wrong'))));
    return box;
  }
  const chips = h('div', { class: 'chips' }, h('span', { class: `pill ${heal.review === 'right' ? 'passed' : 'failed'}` }, healReviewLabel(locale, heal.review)), button('hlTakeBack', 'heal-take-back', () => workspace.reviewHeal(id, undefined), 'ghost'));
  // A test that still presses the wrong element is worth more than a mark in a list.
  if (heal.review === 'wrong' && workspace.usesHeal(heal)) chips.append(button('hlUndo', 'heal-undo', () => void workspace.undoHeal(id), 'secondary'));
  box.append(chips);
  return box;
}

/** Both numbers with their sizes. The one place these sentences are drawn. */
export const healLines = (locale: Locale): HTMLElement => h('div', { 'data-testid': 'heal-summary' }, ...healSummary(locale, healStats(myHeals())).map((line) => h('p', {}, line)));

/** The part of the Library page. Nothing at all while no repair was ever proposed. */
export function healBox(locale: Locale, rerender: () => void): HTMLElement | null {
  const tr = (key: StringKey): string => t(locale, key);
  const heals = myHeals();
  if (heals.length === 0) return null;
  const body = h('tbody');
  const cell = (key: StringKey, ...inside: Array<HTMLElement | string>): HTMLElement => h('td', { 'data-label': tr(key), dir: 'auto' }, ...inside);
  for (const heal of [...heals].reverse()) {
    body.append(
      h(
        'tr',
        { 'data-ref': `heal:${heal.id}` },
        h('td', { dir: 'auto' }, heal.title, h('div', { class: 'muted' }, `\u2066${stamp(heal.at)}\u2069`)),
        cell('hlOld', heal.from),
        cell('hlNew', heal.to),
        cell('hlDecision', healDecisionLabel(locale, heal.decision)),
        cell('hlReview', healReview(locale, heal.id, () => {
          rerender();
          document.querySelector<HTMLElement>(`[data-heal="${CSS.escape(heal.id)}"] button`)?.focus();
        })),
      ),
    );
  }
  return h(
    'section',
    { class: 'heal-box', 'aria-labelledby': 'heals-title', 'data-testid': 'heal-box' },
    h('h2', { id: 'heals-title' }, tr('hlTitle')),
    h('p', { class: 'muted' }, tr('hlIntro')),
    healLines(locale),
    h('p', { class: 'muted' }, tr('hlMeasured'), ' ', h('a', { href: '#/quality' }, tr('navQuality'))),
    h('div', { class: 'table-wrap', tabindex: '0', role: 'region', 'aria-label': tr('hlTitle') }, h('table', { class: 'stack' }, h('thead', {}, h('tr', {}, ...(['libTest', 'hlOld', 'hlNew', 'hlDecision', 'hlReview'] as const).map((key) => h('th', { scope: 'col' }, tr(key))))), body)),
  );
}
