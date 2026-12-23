import type { Locale } from '@qa/core';
import { LATER, t } from './i18n';
import { h } from './ui';

interface CloudTest {
  title: string;
  status: string;
  durationMs: number;
  screenshot?: string;
}
interface CloudSuite {
  id: string;
  tests: CloudTest[];
}
export interface CloudResults {
  generatedAt: string;
  commit: string;
  commitUrl: string;
  runUrl: string;
  suites: CloudSuite[];
  totals: { passed: number; failed: number; other: number; total: number };
}

const SAFE_SHOT = /^evidence\/[\w.-]+\.png$/;
const SAFE_GITHUB = /^https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/(?:commit\/[0-9a-f]{7,40}|actions\/runs\/\d+)$/;

function isCloudResults(value: unknown): value is CloudResults {
  if (typeof value !== 'object' || value === null) return false;
  const v = value as Partial<CloudResults>;
  return typeof v.generatedAt === 'string' && typeof v.commit === 'string' && Array.isArray(v.suites) && typeof v.totals === 'object' && v.totals !== null;
}

function renderResults(locale: Locale, base: string, data: CloudResults): HTMLElement {
  const date = new Date(data.generatedAt);
  const dateText = Number.isNaN(date.getTime()) ? data.generatedAt : new Intl.DateTimeFormat(locale === 'ar' ? 'ar-SA-u-ca-gregory-nu-latn' : 'en-GB', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC' }).format(date) + ' UTC';
  const meta = h(
    'dl',
    { class: 'meta' },
    h('div', {}, h('dt', {}, t(locale, 'runsDate')), h('dd', { 'data-testid': 'cloud-date' }, dateText)),
    h('div', {}, h('dt', {}, t(locale, 'runsCommit')), h('dd', {}, SAFE_GITHUB.test(data.commitUrl) ? h('a', { href: data.commitUrl, rel: 'noopener', 'data-testid': 'cloud-commit' }, data.commit.slice(0, 7)) : data.commit.slice(0, 7))),
  );
  const box = h('div', { class: 'runs' }, meta, h('p', { class: 'totals', 'data-testid': 'cloud-totals' }, t(locale, 'runsTotals', data.totals)));
  if (SAFE_GITHUB.test(data.runUrl)) box.append(h('p', {}, h('a', { href: data.runUrl, rel: 'noopener' }, t(locale, 'runsLink'))));
  const body = h('tbody');
  for (const suite of data.suites) {
    for (const test of suite.tests) {
      const status = ['passed', 'failed', 'flaky', 'skipped'].includes(test.status) ? test.status : 'other';
      const shot = test.screenshot && SAFE_SHOT.test(test.screenshot) ? h('a', { href: `${base}cloud/${test.screenshot}` }, t(locale, 'runsScreenshot')) : null;
      body.append(
        h(
          'tr',
          {},
          h('td', { dir: 'auto' }, test.title, suite.id === 'generated' ? h('span', { class: 'tag' }, t(locale, 'runsGenerated')) : null),
          h('td', {}, h('span', { class: `pill ${status === 'passed' ? 'passed' : status === 'failed' ? 'failed' : 'inconclusive'}` }, test.status)),
          h('td', {}, t(locale, 'ms', { n: Math.round(test.durationMs) })),
          h('td', {}, shot),
        ),
      );
    }
  }
  box.append(
    h('div', { class: 'table-wrap', tabindex: '0', role: 'region', 'aria-label': t(locale, 'runsTitle') }, h('table', {}, h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, t(locale, 'runsTest')), h('th', { scope: 'col' }, t(locale, 'runsResult')), h('th', { scope: 'col' }, t(locale, 'runsTime')), h('th', { scope: 'col' }, t(locale, 'runsScreenshot')))), body)),
    h('p', { class: 'muted' }, t(locale, 'runsWebOnly')),
  );
  return box;
}

export function runsPage(locale: Locale, base: string): HTMLElement {
  const slot = h('div', { 'aria-live': 'polite' }, h('p', { class: 'state' }, t(locale, 'runsLoading')));
  const page = h('section', { class: 'page', 'aria-labelledby': 'runs-title' }, h('h1', { id: 'runs-title' }, t(locale, 'runsTitle')), h('p', { class: 'lead' }, t(locale, 'runsIntro')), slot);
  fetch(`${base}cloud/results.json`, { cache: 'no-store' })
    .then(async (response) => {
      if (response.status === 404) return null;
      if (!response.ok) throw new Error(String(response.status));
      const type = response.headers.get('content-type') ?? '';
      if (!type.includes('json')) return null;
      return (await response.json()) as unknown;
    })
    .then((data) => {
      if (data === null) slot.replaceChildren(h('p', { class: 'state', 'data-testid': 'cloud-empty' }, t(locale, 'runsEmpty')));
      else if (isCloudResults(data)) slot.replaceChildren(renderResults(locale, base, data));
      else throw new Error('unexpected shape');
    })
    .catch(() => {
      slot.replaceChildren(h('p', { class: 'state error', role: 'alert' }, t(locale, 'runsError')));
    });
  return page;
}

export function laterPage(locale: Locale): HTMLElement {
  const list = h('ul', { class: 'later' });
  for (const item of LATER) {
    list.append(h('li', {}, h('span', { class: 'tag' }, t(locale, 'laterStage', { n: item.stage })), locale === 'ar' ? item.ar : item.en));
  }
  return h('section', { class: 'page', 'aria-labelledby': 'later-title' }, h('h1', { id: 'later-title' }, t(locale, 'laterTitle')), h('p', { class: 'lead' }, t(locale, 'laterIntro')), list);
}
