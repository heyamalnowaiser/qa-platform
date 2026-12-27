import { DIFF_MAX, selectTests } from '@qa/changes';
import { hideSecrets, type Locale, type TestCase } from '@qa/core';
import { changeSay, whyChosen } from '@qa/reports';
import { testsAndPages } from '@qa/workspace';
import { hiddenValues } from './exports';
import { t } from './i18n';
import { currentProfile, workspace } from './session';
import { h } from './ui';

/** The Library's "What does a code change touch?": a diff goes in as text, the tests worth running come out, each with its reason. */

let diff = '';
let open = false;

export function changesBox(locale: Locale, rerender: () => void, run: (tests: TestCase[]) => void): HTMLElement {
  const text = h('textarea', { id: 'change-diff', rows: '8', dir: 'ltr', spellcheck: 'false', 'data-testid': 'change-diff' });
  text.value = diff;
  const status = h('p', { role: 'status', 'data-testid': 'change-status' });
  const choose = (value: string): void => {
    diff = value;
    open = true;
    rerender();
    document.querySelector<HTMLElement>('[data-testid="change-result"]')?.focus();
  };
  const go = h('button', { type: 'button', class: 'primary', 'data-testid': 'change-choose' }, t(locale, 'cdChoose'));
  go.addEventListener('click', () => {
    if (text.value.trim() === '') return void (status.textContent = t(locale, 'cdEmpty'));
    choose(text.value);
  });
  const file = h('input', { type: 'file', accept: '.diff,.patch,text/plain', id: 'change-file', class: 'visually-hidden', 'data-testid': 'change-file' });
  file.addEventListener('change', () => {
    const chosen = file.files?.[0];
    if (!chosen) return;
    if (chosen.size > DIFF_MAX) return void (status.textContent = t(locale, 'cdTooLarge'));
    void chosen.text().then(choose);
  });
  const box = h('details', { class: 'editor', 'data-testid': 'changes', ...(open ? { open: true } : {}) }, h('summary', {}, changeSay(locale, 'title')), h('p', {}, t(locale, 'cdIntro')), h('label', { for: 'change-diff' }, t(locale, 'cdLabel')), text, h('div', { class: 'chips' }, go, file, h('label', { for: 'change-file', class: 'button secondary' }, t(locale, 'cdFile'))), status);
  box.addEventListener('toggle', () => (open = box.open));
  if (diff === '') return box;

  const profile = currentProfile();
  const { tests, routes } = testsAndPages(workspace.value, profile.id, profile.pages.map((page) => page.route), profile.basePath);
  const selection = selectTests(diff, tests, routes);
  const hidden = hiddenValues();
  const plain = (line: string): string => hideSecrets(line, hidden);
  const row = (id: string, title: string, why: string[], state: string): HTMLElement => h('li', { 'data-test': id, 'data-change': state }, h('strong', { dir: 'auto' }, plain(title)), ...why.map((line) => h('div', { class: 'muted', dir: 'auto' }, plain(line))));
  const all = tests.length;
  const result = h(
    'div',
    { tabindex: '-1', 'data-testid': 'change-result', 'data-everything': String(selection.everything) },
    selection.everything ? h('p', { class: 'honest' }, changeSay(locale, 'everything')) : null,
    h('h3', {}, changeSay(locale, 'chosen', { n: selection.selected.length, all })),
    selection.selected.length === 0 ? h('p', {}, changeSay(locale, 'none')) : h('ul', { class: 'answers' }, ...selection.selected.map((one) => row(one.id, one.title, one.why.map((why) => whyChosen(locale, why)), 'chosen'))),
  );
  const wanted = new Set(selection.selected.map((one) => one.id));
  const runnable = workspace.value.tests.filter((one) => wanted.has(one.id) && one.type === 'automation').map((one) => one.test);
  if (runnable.length > 0) {
    const start = h('button', { type: 'button', class: 'primary', 'data-testid': 'change-run' }, t(locale, 'cdRun', { n: runnable.length }));
    start.addEventListener('click', () => run(runnable));
    result.append(start);
  }
  result.append(
    h('h3', {}, changeSay(locale, 'skipped', { n: selection.skipped.length, all })),
    selection.skipped.length === 0 ? h('p', {}, changeSay(locale, 'none')) : h('ul', { class: 'answers' }, ...selection.skipped.map((one) => row(one.id, one.title, [changeSay(locale, one.why)], 'skipped'))),
    h('p', { class: 'muted' }, changeSay(locale, 'limits')),
  );
  box.append(result);
  return box;
}
