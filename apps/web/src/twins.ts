import type { Locale, Step } from '@qa/core';
import { twinLabel, twinsOf, twinWords } from '@qa/reports';
import { twinState, tryTwins, type TwinReport, type TwinState } from '@qa/twins';
import { localApi } from './local';
import { workspace } from './session';
import type { Trial } from './trial';
import { h } from './ui';
import type { SavedTest } from './workspace';

/** Twin runs in the Library: one test in Arabic and in English, and only what differs. */
const PILL: Record<TwinState, string> = { same: 'passed', differs: 'failed', part: 'inconclusive', none: 'blocked', old: 'inconclusive' };

export const twinPill = (locale: Locale, saved: SavedTest, report: TwinReport): HTMLElement => {
  const is = twinState(report, saved.test);
  return h('span', { class: `pill ${PILL[is]}`, 'data-twins': is }, twinLabel(locale, is));
};

export function twinsFound(locale: Locale, saved: SavedTest, report: TwinReport, say: (step: Step) => string): HTMLElement {
  const words = twinWords(locale, saved.test, report, say);
  return h(
    'div',
    { class: 'persona-found', 'data-testid': 'twins-found', 'data-state': words.state },
    ...words.summary.map((line) => h('p', { dir: 'auto' }, line)),
    words.lines.length > 0 ? h('ul', { class: 'mini-steps' }, ...words.lines.map((one) => h('li', { 'data-testid': 'twin-line', 'data-kind': one.kind, 'data-in': one.in }, h('p', { dir: 'auto' }, h('strong', {}, one.name)), h('p', { dir: 'auto' }, one.what), h('p', { class: 'muted', dir: 'auto' }, one.where)))) : null,
    ...words.open.map((line) => h('p', { class: 'muted', dir: 'auto', 'data-testid': 'twin-open' }, line)),
  );
}

export const twinTrial = (locale: Locale): Trial<TwinReport> => ({
  id: 'twins',
  text: { open: 'twOpen', about: 'twAbout', does: 'twDoes', first: 'psFirst', step: 'twStep', still: 'twStill', frame: 'twFrame', limits: 'twLimits', onSite: 'twOnSite' },
  inFrame: (test, driver, { stopped, first, step }) => tryTwins(test, driver, { stopped, onEvent: (event) => (event.type === 'first' ? first() : step(event.n, event.of)) }),
  inBrowser: (projectId, test, secrets, { first, step, done, error }) =>
    localApi.twins(projectId, test, secrets, (event) => {
      if (event.type === 'first') first();
      else if (event.type === 'twin') step(event.n, event.of);
      else if (event.type === 'done') done(event.report);
      else if (event.type === 'error') error(event.message);
    }),
  keep: (saved, report) => workspace.recordTwins(saved.id, report),
  kept: twinsOf,
  pill: (saved, report) => twinPill(locale, saved, report),
  found: (saved, report, say) => twinsFound(locale, saved, report, say),
});
