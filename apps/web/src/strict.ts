import { hideSecrets, type Locale } from '@qa/core';
import { stamp, strictChecks, strictKind, strictSay, strictWhat, totalsLine } from '@qa/reports';
import { isOpenDrop, openDrops, totalsOf, type StrictEntry } from '@qa/workspace';
import { hiddenValues } from './exports';
import { t } from './i18n';
import { currentProfile, workspace } from './session';
import { h } from './ui';

/** The strictness ledger: in the Library, where a person can accept a drop, and in the Report, where it is only read. */

const SHOWN = 10;

export function strictBox(locale: Locale, rerender: (() => void) | null): HTMLElement | null {
  const app = currentProfile().id;
  const ws = workspace.value;
  const log = ws.ledger.log.filter((one) => one.appId === app).reverse();
  if (log.length === 0) return null;
  const hidden = hiddenValues();
  const plain = (line: string): string => hideSecrets(line, hidden);
  const list = (lines: readonly string[]): HTMLElement => h('ul', { class: 'mini-steps' }, ...lines.map((line) => h('li', { dir: 'auto' }, plain(line))));
  const count = (one: StrictEntry['now']): string => (one ? String(one.checks.length) : '-');
  const open = openDrops(ws, app);

  const waiting = open.map((entry) => {
    const accept = h('button', { type: 'button', class: 'secondary no-print', 'data-testid': 'strict-accept', 'aria-label': `${t(locale, 'slAccept')}: ${plain(entry.title)}` }, t(locale, 'slAccept'));
    accept.addEventListener('click', () => {
      workspace.acceptDrop(entry.id);
      rerender?.();
      document.querySelector<HTMLElement>('[data-testid="strict-title"]')?.focus();
    });
    return h(
      'li',
      { 'data-testid': 'strict-open', 'data-ref': `drop:${entry.id}`, 'data-drops': entry.drops.join(' ') },
      h('strong', { dir: 'auto' }, plain(entry.title)),
      h('p', {}, strictWhat(locale, entry)),
      h('p', { class: 'muted' }, strictSay(locale, 'before')),
      list(strictChecks(locale, entry.was)),
      h('p', { class: 'muted' }, strictSay(locale, 'after')),
      list(strictChecks(locale, entry.now)),
      rerender ? accept : null,
    );
  });
  const table = (entries: readonly StrictEntry[], name: string, suite: boolean): HTMLElement =>
    h(
      'div',
      { class: 'table-wrap', tabindex: '0', role: 'region', 'aria-label': name },
      h(
        'table',
        {},
        h('thead', {}, h('tr', {}, ...(suite ? (['slWhen', 'libTest', 'slWhat', 'slTest', 'slSuite', 'slExact', 'slAbsent', 'slSkipped'] as const) : (['slWhen', 'slWhat', 'slTest'] as const)).map((key) => h('th', { scope: 'col' }, t(locale, key))))),
        h('tbody', {}, ...entries.map((one) => h('tr', { 'data-kind': one.kind, 'data-waiting': String(isOpenDrop(one)) }, h('td', { dir: 'ltr' }, stamp(one.at)), suite ? h('td', { dir: 'auto' }, plain(one.title)) : null, h('td', {}, strictWhat(locale, one)), h('td', { dir: 'ltr' }, one.was ? `${count(one.was)} \u2192 ${count(one.now)}` : count(one.now)), ...(suite ? [one.suite.checks, one.suite.exact, one.suite.absent, one.suite.skipped].map((n) => h('td', {}, String(n))) : [])))),
      ),
    );
  const tests = [...new Map(log.map((one) => [one.testId, one.title])).entries()];
  const rest = log.slice(SHOWN);

  return h(
    'section',
    { 'data-testid': 'strict', 'aria-labelledby': 'strict-title' },
    h('h2', { id: 'strict-title', tabindex: '-1', 'data-testid': 'strict-title' }, strictSay(locale, 'title')),
    h('p', {}, strictSay(locale, 'about')),
    h('p', { 'data-testid': 'strict-totals' }, totalsLine(locale, totalsOf(ws.tests, app))),
    h('p', { 'data-testid': 'strict-waiting', 'data-waiting': String(open.length) }, open.length > 0 ? h('strong', {}, strictSay(locale, 'open', { n: open.length })) : strictSay(locale, 'none')),
    waiting.length > 0 ? h('ul', { class: 'answers' }, ...waiting) : null,
    h('h3', {}, strictSay(locale, 'trend')),
    table(log.slice(0, SHOWN), strictSay(locale, 'trend'), true),
    rest.length > 0 ? h('details', {}, h('summary', {}, t(locale, 'slOlder', { n: rest.length })), table(rest, t(locale, 'slOlder', { n: rest.length }), true)) : null,
    h('details', { 'data-testid': 'strict-by-test' }, h('summary', {}, t(locale, 'slByTest')), ...tests.map(([id, title]) => h('div', { 'data-test': id }, h('h4', { dir: 'auto' }, plain(title)), table(log.filter((one) => one.testId === id), `${strictKind(locale, 'change')}: ${plain(title)}`, false)))),
    h('p', { class: 'muted' }, strictSay(locale, 'limits')),
  );
}
