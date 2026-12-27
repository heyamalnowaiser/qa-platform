import { adviseRelease, FRESH_DAYS, type Answer, type EvidenceRef, type Reason, type ReleaseAdvice } from '@qa/advisor';
import { hideSecrets, type Locale } from '@qa/core';
import { adviceReason, adviceSay, answerLabel, answerMeans, EVIDENCE_SHOWN, evidenceTitle, stamp, versionLine, weightLabel } from '@qa/reports';
import { VERSION_MAX } from '@qa/workspace';
import { hiddenValues } from './exports';
import { t } from './i18n';
import { currentProfile, workspace } from './session';
import { h } from './ui';

/** The release advisor on Home and in the Report: what was not tested first, then the answer, and a link from every reason to its evidence. */

const TONE: Record<Answer, string> = { go: 'passed', 'no-go': 'failed', 'needs-review': 'inconclusive' };
const WEIGHT_TONE = { 'no-go': 'failed', review: 'inconclusive', note: '' } as const;
const PAGE: Record<EvidenceRef['kind'], string> = { test: 'library', heal: 'library', issue: '', case: 'manual', requirement: 'manual', check: 'checks', drop: 'library', situation: 'library' };

/** Where a piece of evidence is shown. The row there carries the same mark in `data-ref`. */
export const evidenceHref = (ref: EvidenceRef): string => `#/${PAGE[ref.kind]}?at=${encodeURIComponent(`${ref.kind}:${ref.id}`)}`;

/** After a page was drawn: brings the row that a link asked for into view and puts the focus on it. */
export function showEvidence(): void {
  const asked = new URLSearchParams(window.location.hash.split('?')[1] ?? '').get('at');
  if (!asked) return;
  const row = document.querySelector<HTMLElement>(`[data-ref="${CSS.escape(asked)}"]`);
  if (!row) return;
  for (let box = row.closest('details'); box; box = box.parentElement?.closest('details') ?? null) box.open = true;
  row.tabIndex = -1;
  row.classList.add('asked-for');
  row.scrollIntoView({ block: 'center' });
  row.focus({ preventScroll: true });
}

export function adviceView(locale: Locale, testId: string, rerender: () => void): HTMLElement {
  const ws = workspace.value;
  const app = currentProfile().id;
  const advice: ReleaseAdvice = adviseRelease(ws, app, Date.now());
  const hidden = hiddenValues();
  const say = (key: Parameters<typeof adviceSay>[1], params?: Record<string, string | number>): string => adviceSay(locale, key, params);
  const link = (ref: EvidenceRef): HTMLElement => h('li', {}, h('a', { href: evidenceHref(ref), dir: 'auto', 'data-evidence': `${ref.kind}:${ref.id}` }, hideSecrets(evidenceTitle(locale, ws, ref), hidden) || ref.id), ref.at === undefined ? null : h('span', { class: 'muted' }, ` \u2066${stamp(ref.at)}\u2069`));
  const links = (refs: readonly EvidenceRef[]): Array<HTMLElement | null> => {
    const rest = refs.slice(EVIDENCE_SHOWN);
    return [refs.length > 0 ? h('ul', { class: 'mini-steps' }, ...refs.slice(0, EVIDENCE_SHOWN).map(link)) : null, rest.length > 0 ? h('details', {}, h('summary', {}, say('more', { n: rest.length })), h('ul', { class: 'mini-steps' }, ...rest.map(link))) : null];
  };
  const reasons = (list: readonly Reason[], id: string): HTMLElement =>
    h('ul', { class: 'answers', 'data-testid': id }, ...list.map((one) => h('li', { 'data-reason': one.code, 'data-weight': one.weight }, h('strong', {}, adviceReason(locale, one, advice)), ' ', h('span', { class: `pill ${WEIGHT_TONE[one.weight]}` }, weightLabel(locale, one.weight)), ...links(one.evidence))));

  const name = h('input', { type: 'text', id: `${testId}-version`, dir: 'auto', maxlength: String(VERSION_MAX), required: true, 'data-testid': 'version-name' });
  const form = h('form', { class: 'version-form no-print' }, h('label', { for: `${testId}-version` }, t(locale, 'adVersionLabel')), h('div', { class: 'chips' }, name, h('button', { type: 'submit', class: 'secondary', 'data-testid': 'version-save' }, t(locale, 'adVersionSave'))), h('p', { class: 'muted' }, t(locale, 'adVersionHint')));
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    if (!workspace.setVersion(app, name.value)) return;
    rerender();
    document.querySelector<HTMLElement>('[data-testid="version-name"]')?.focus();
  });

  return h(
    'div',
    { class: 'advice', 'data-testid': testId, 'data-release': advice.answer },
    h('h3', {}, say('untested')),
    reasons(advice.untested, 'advice-untested'),
    h('p', {}, h('strong', { class: `stamp ${TONE[advice.answer]}`, 'data-testid': 'advice-answer' }, answerLabel(locale, advice.answer))),
    h('p', { 'data-testid': 'report-why' }, answerMeans(locale, advice.answer)),
    h('p', { class: 'muted', 'data-testid': 'advice-decides' }, say('decides')),
    h('h3', {}, say('found')),
    advice.found.length > 0 ? reasons(advice.found, 'advice-found') : h('p', {}, say('nothingFound')),
    h('details', { 'data-testid': 'advice-passed' }, h('summary', {}, say('passed', { n: advice.passed.length, days: FRESH_DAYS })), ...links(advice.passed)),
    advice.oldest === null ? null : h('p', { class: 'muted' }, say('oldest', { at: stamp(advice.oldest) })),
    h('p', { 'data-testid': 'advice-version' }, versionLine(locale, advice)),
    form,
  );
}
