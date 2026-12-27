import { hideSecrets, type Locale } from '@qa/core';
import { detectLocale } from '@qa/language';
import { conditionText, situationCounts, situationLabel, situationSay, situationsOf, situationWhy } from '@qa/reports';
import { readSituation, SITUATION_MAX, type SituationState } from '@qa/situations';
import { hiddenValues } from './exports';
import { t } from './i18n';
import { currentProfile, lexiconFor, workspace } from './session';
import { h } from './ui';

/** Must-reach situations: written in the Library, shown there and in the Report. */

const TONE: Record<SituationState['state'], string> = { reached: 'passed', never: 'failed', 'no-run': '', unread: 'inconclusive' };

export function situationList(locale: Locale, rerender: (() => void) | null): HTMLElement | null {
  const list = situationsOf(workspace.value, currentProfile().id);
  if (list.length === 0) return null;
  const hidden = hiddenValues();
  const plain = (line: string): string => hideSecrets(line, hidden);
  return h(
    'div',
    { 'data-testid': 'situations-list' },
    h('p', { 'data-testid': 'situations-counts' }, situationCounts(locale, list)),
    h(
      'ul',
      { class: 'answers' },
      ...list.map(({ one, is }) => {
        const remove = h('button', { type: 'button', class: 'ghost no-print', 'data-testid': 'situation-remove', 'aria-label': `${t(locale, 'siRemove')}: ${plain(one.text)}` }, t(locale, 'siRemove'));
        remove.addEventListener('click', () => {
          workspace.removeSituation(one.id);
          rerender?.();
          document.querySelector<HTMLElement>('[data-testid="situation-text"]')?.focus();
        });
        return h(
          'li',
          { 'data-testid': 'situation', 'data-state': is.state, 'data-ref': `situation:${one.id}` },
          h('strong', { dir: 'auto' }, plain(one.text)),
          ' ',
          h('span', { class: `pill ${TONE[is.state]}` }, situationLabel(locale, is.state)),
          one.condition ? h('p', { class: 'muted', dir: 'auto' }, plain(conditionText(locale, one.condition))) : null,
          ...situationWhy(locale, is).map((line) => h('p', { dir: 'auto' }, plain(line))),
          rerender ? remove : null,
        );
      }),
    ),
    h('p', { class: 'muted' }, situationSay(locale, 'limits')),
  );
}

export function situationBox(locale: Locale, rerender: () => void): HTMLElement {
  const profile = currentProfile();
  const words = h('textarea', { id: 'situation-text', rows: '3', dir: 'auto', required: true, 'data-testid': 'situation-text' });
  const status = h('p', { role: 'status', 'data-testid': 'situation-status' });
  const form = h('form', {}, h('label', { for: 'situation-text' }, t(locale, 'siLabel')), words, h('div', { class: 'chips' }, h('button', { type: 'submit', class: 'primary', 'data-testid': 'situation-add' }, t(locale, 'siAdd'))), status);
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const lines = words.value.split('\n').map((line) => line.replace(/\s+/g, ' ').trim()).filter(Boolean);
    if (lines.some((line) => line.length > SITUATION_MAX)) return void (status.textContent = t(locale, 'siLong', { max: SITUATION_MAX }));
    const hidden = hiddenValues();
    for (const line of lines) {
      const spoken = detectLocale(line);
      const lexicon = lexiconFor(profile, spoken);
      const read = readSituation(line, { profile, locale: spoken, glossary: workspace.value.glossary, ...(lexicon ? { lexicon } : {}) }, hidden);
      workspace.addSituation({ appId: profile.id, locale: spoken, text: 'why' in read && read.why === 'secret' ? hideSecrets(line, hidden) : line, ...('condition' in read ? { condition: read.condition } : { condition: null, why: read.why }) });
    }
    rerender();
    document.querySelector<HTMLElement>('[data-testid="situation-text"]')?.focus();
  });
  return h('section', { 'data-testid': 'situations', 'aria-labelledby': 'situations-title' }, h('h2', { id: 'situations-title' }, situationSay(locale, 'title')), h('p', {}, t(locale, 'siIntro')), form, situationList(locale, rerender));
}
