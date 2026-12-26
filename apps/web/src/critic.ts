import type { Locale } from '@qa/core';
import { BLANK, criticize, linesOf, type CriticLine, type Critique, type Finding } from '@qa/critic';
import { criticCounts, criticLimits, criticSay, findingAsk, findingKindLabel, findingWhy, quoted, requirementLines } from '@qa/reports';
import { t, type StringKey } from './i18n';
import { workspace } from './session';
import { h } from './ui';

/**
 * "Check the requirements": the rules read pasted lines, or the requirements kept in this project, and point at
 * words. Nothing is changed until the person accepts a wording, one at a time.
 */
export const CRITIC_TEXT_MAX = 60_000;

/** Outlives a language switch. Pasted text is in memory only: a reload forgets it. */
const fresh = () => ({ source: 'pasted' as 'pasted' | 'kept', text: '', asked: false, open: false, app: '' });
let state = fresh();
export const resetCritic = (): void => void (state = fresh());

/** The pasted text with one line in new words. What stood in front of the line, such as a number, stays. */
export function withLine(text: string, id: string, before: string, after: string): string {
  return text
    .split(/\r?\n/)
    .map((raw, i) => {
      const at = String(i + 1) === id ? raw.lastIndexOf(before) : -1;
      return at < 0 ? raw : raw.slice(0, at) + after.replace(/\s*\r?\n\s*/g, ' ').trim() + raw.slice(at + before.length);
    })
    .join('\n');
}

/** A wording can be accepted once it says something else and leaves no value open. */
export const canAccept = (before: string, after: string): boolean => after.trim() !== '' && after.trim() !== before.trim() && !after.includes(BLANK);

/** The line with the exact words marked, so that the eye finds them. */
function marked(text: string, words: string): Array<Node | string> {
  const at = text.indexOf(words);
  return at < 0 || words === '' ? [text] : [text.slice(0, at), h('mark', {}, words), text.slice(at + words.length)];
}

export function criticBox(locale: Locale, appId: string, onKept: () => void): HTMLElement {
  const tr = (key: StringKey, params?: Record<string, string | number>): string => t(locale, key, params);
  if (state.app !== appId) state = { ...fresh(), app: appId, source: requirementLines(workspace.value, appId).length > 0 ? 'kept' : 'pasted' };
  const kept = (): CriticLine[] => requirementLines(workspace.value, appId);
  const lines = (): CriticLine[] => (state.source === 'kept' ? kept() : linesOf(state.text));

  const view = h('div', { class: 'critic-result', 'data-testid': 'critic-result' });
  const say = h('p', { class: 'muted', role: 'status', 'data-testid': 'critic-said' });
  const box = h('textarea', { id: 'critic-text', rows: '6', dir: 'auto', maxlength: String(CRITIC_TEXT_MAX), spellcheck: 'false', placeholder: tr('crPlaceholder'), 'data-testid': 'critic-text' });
  box.value = state.text;
  const paste = h('div', { class: 'builder-field' }, h('label', { for: 'critic-text' }, tr('crLabel')), box);
  const run = h('button', { type: 'button', class: 'primary', 'data-testid': 'critic-run' }, tr('crRun'));

  const accept = (line: CriticLine, words: string): void => {
    if (state.source === 'pasted') {
      state.text = withLine(state.text, line.id, line.text, words);
      box.value = state.text;
    } else {
      const feature = workspace.value.features.find((one) => one.requirements.some((r) => r.id === line.id));
      if (!feature) return;
      workspace.saveFeature({ ...feature, requirements: feature.requirements.map((r) => (r.id === line.id ? { ...r, text: words.trim().slice(0, 4000) } : r)) });
      onKept();
    }
    draw();
    say.textContent = tr(state.source === 'kept' ? 'crTakenKept' : 'crTaken');
    (view.querySelector<HTMLElement>('[data-testid="critic-counts"]') ?? view).focus();
  };

  const nameOf = (line: CriticLine): string => {
    if (state.source === 'pasted') return criticSay(locale, 'line', { n: line.id });
    for (const feature of workspace.value.features) {
      const one = feature.requirements.find((r) => r.id === line.id);
      if (one) return one.ref ? `${feature.name} \u00B7 ${one.ref}` : feature.name;
    }
    return '';
  };

  const findingView = (finding: Finding, all: readonly CriticLine[], index: number): HTMLElement => {
    const sides = finding.quotes.flatMap((quote) => {
      const line = all.find((one) => one.id === quote.line);
      return line ? [{ line, words: quote.words }] : [];
    });
    const same = sides.length === 2 && sides[0]?.line.id === sides[1]?.line.id;
    const item = h('li', { class: `critic-finding ${finding.kind}`, 'data-testid': 'critic-finding', 'data-rule': finding.rule, 'data-kind': finding.kind },
      h('strong', { class: 'critic-kind' }, findingKindLabel(locale, finding.kind)),
      ...(same ? sides.slice(0, 1) : sides).map(({ line, words }) => h('div', { class: 'critic-side' }, h('span', { class: 'muted' }, h('bdi', {}, nameOf(line))), h('p', { dir: 'auto', class: 'critic-line' }, ...marked(line.text, words)))),
      h('p', { class: 'visually-hidden' }, tr('crWords', { words: finding.quotes.map((one) => quoted(locale, one.words)).join(' / ') })),
      h('p', {}, findingWhy(locale, finding)),
      h('p', { class: 'critic-ask' }, h('strong', {}, findingAsk(locale, finding))));
    const first = sides[0];
    if (!first) return item;
    // Who is right in a conflict is a decision; either line may be the one to change.
    const forms = (same ? [first] : sides).map(({ line }, side) => {
      const id = `critic-wording-${index}-${side}`;
      const wording = h('textarea', { id, rows: '2', dir: 'auto', maxlength: '4000', 'data-testid': 'critic-wording' });
      wording.value = side === 0 ? (finding.wording ?? line.text) : line.text;
      const take = h('button', { type: 'button', class: 'secondary', 'data-testid': 'critic-accept' }, tr('crAccept'));
      const hint = h('p', { class: 'muted', id: `${id}-hint` });
      wording.setAttribute('aria-describedby', hint.id);
      const look = (): void => {
        take.disabled = !canAccept(line.text, wording.value);
        hint.textContent = wording.value.includes(BLANK) ? tr('crFill') : take.disabled ? tr('crEdit') : tr('crReady');
      };
      wording.addEventListener('input', look);
      take.addEventListener('click', () => {
        if (canAccept(line.text, wording.value)) accept(line, wording.value);
      });
      look();
      return h('div', { class: 'builder-field' }, h('label', { for: id }, sides.length > 1 && !same ? tr('crWordingOf', { line: nameOf(line) }) : tr('crWording')), wording, hint, h('div', { class: 'chips' }, take));
    });
    item.append(finding.wording ? h('div', { class: 'critic-edit' }, ...forms) : h('details', { class: 'critic-edit' }, h('summary', {}, tr('crWrite')), ...forms));
    return item;
  };

  const draw = (): void => {
    say.textContent = '';
    paste.hidden = state.source !== 'pasted';
    view.replaceChildren();
    if (!state.asked) return;
    const all = lines();
    if (all.length === 0) return void view.append(h('p', { class: 'state', 'data-testid': 'critic-empty' }, tr(state.source === 'kept' ? 'crNoKept' : 'crNoText')));
    const critique: Critique = criticize(all);
    view.append(
      h('p', { class: critique.findings.length === 0 ? 'honest' : '', tabindex: '-1', 'data-testid': 'critic-counts', 'data-findings': String(critique.findings.length) }, h('strong', {}, criticCounts(locale, critique))),
      ...(critique.skipped.length > 0 ? [h('p', { class: 'muted', 'data-testid': 'critic-skipped' }, criticSay(locale, 'skipped', { n: critique.skipped.length }))] : []),
      h('ul', { class: 'critic-list' }, ...critique.findings.map((one, i) => findingView(one, all, i))),
      h('details', { 'data-testid': 'critic-limits', open: critique.findings.length === 0 }, h('summary', {}, tr('crLimits')), h('ul', { class: 'mini-steps' }, ...criticLimits(locale).map((one) => h('li', {}, one)))),
    );
  };

  box.addEventListener('input', () => {
    state.text = box.value;
    // An answer about other words must not stay beside the new ones.
    state.asked = false;
    draw();
  });
  run.addEventListener('click', () => {
    state.asked = true;
    draw();
    view.querySelector<HTMLElement>('[data-testid="critic-counts"]')?.focus();
  });
  const choice = (value: 'pasted' | 'kept', label: string): HTMLElement => {
    const input = h('input', { type: 'radio', name: 'critic-source', value, checked: state.source === value, 'data-testid': `critic-source-${value}` });
    input.addEventListener('change', () => {
      state.source = value;
      state.asked = false;
      draw();
    });
    return h('label', { class: 'critic-source' }, input, ' ', label);
  };
  draw();
  const element = h('details', { class: 'editor', open: state.open, 'data-testid': 'critic' },
    h('summary', {}, tr('crTitle')),
    h('p', { class: 'muted' }, tr('crHelp')),
    h('fieldset', { class: 'critic-sources' }, h('legend', {}, tr('crWhat')), choice('kept', tr('crKept', { n: kept().length })), choice('pasted', tr('crPasted'))),
    paste, h('div', { class: 'chips' }, run), say, view);
  element.addEventListener('toggle', () => (state.open = element.open));
  return element;
}
