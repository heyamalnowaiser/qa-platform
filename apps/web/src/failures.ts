import type { Locale, Step } from '@qa/core';
import { failureState, tryFailures, type FailureReport, type FailureState } from '@qa/failures';
import { failureLabel, failuresOf, failureWords } from '@qa/reports';
import { localApi } from './local';
import { workspace } from './session';
import type { Trial } from './trial';
import { h } from './ui';
import type { SavedTest } from './workspace';

/** The failure simulation in the Library: the network, the server or a quick hand goes wrong, one at a time. */
const PILL: Record<FailureState, string> = { well: 'passed', bad: 'failed', undecided: 'inconclusive', 'not-tried': 'blocked', old: 'inconclusive' };

export const failurePill = (locale: Locale, saved: SavedTest, report: FailureReport): HTMLElement => {
  const is = failureState(report, saved.test);
  return h('span', { class: `pill ${PILL[is]}`, 'data-failures': is }, failureLabel(locale, is));
};

export function failuresFound(locale: Locale, saved: SavedTest, report: FailureReport, say: (step: Step) => string): HTMLElement {
  const words = failureWords(locale, saved.test, report, say);
  return h(
    'div',
    { class: 'persona-found', 'data-testid': 'failures-found', 'data-state': words.state },
    ...words.summary.map((line) => h('p', { dir: 'auto' }, line)),
    h('ul', { class: 'mini-steps' }, ...words.lines.map((one) => h('li', { 'data-testid': 'failure-line', 'data-kind': one.kind, 'data-outcome': one.outcome }, h('p', { dir: 'auto' }, h('strong', {}, one.name), ' ', h('span', { class: `pill ${PILL[one.outcome]}` }, failureLabel(locale, one.outcome))), one.did ? h('p', { dir: 'auto' }, one.did) : null, h('p', { dir: 'auto' }, one.why), ...one.evidence.map((line) => h('p', { class: 'muted', dir: 'auto' }, line))))),
  );
}

export const failureTrial = (locale: Locale): Trial<FailureReport> => ({
  id: 'failures',
  text: { open: 'fsOpen', about: 'fsAbout', does: 'fsDoes', first: 'psFirst', step: 'fsStep', still: 'fsStill', frame: 'fsFrame', limits: 'fsLimits', onSite: 'fsOnSite' },
  inFrame: (test, driver, { stopped, first, step }) => tryFailures(test, driver, { stopped, onEvent: (event) => (event.type === 'first' ? first() : step(event.n, event.of)) }),
  inBrowser: (projectId, test, secrets, { first, step, done, error }) =>
    localApi.failures(projectId, test, secrets, (event) => {
      if (event.type === 'first') first();
      else if (event.type === 'failure') step(event.n, event.of);
      else if (event.type === 'done') done(event.report);
      else if (event.type === 'error') error(event.message);
    }),
  keep: (saved, report) => workspace.recordFailures(saved.id, report),
  kept: failuresOf,
  pill: (saved, report) => failurePill(locale, saved, report),
  found: (saved, report, say) => failuresFound(locale, saved, report, say),
});
