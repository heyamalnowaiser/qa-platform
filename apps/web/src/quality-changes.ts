import type { Locale } from '@qa/core';
import { t } from './i18n';
import { h } from './ui';

/** The Quality page's part about change-aware testing. Both files are written by `npm run benchmark:changes`; the first try is kept as it was. */
interface Score { projects: number; cases: number; affected: number; wronglySkipped: string[]; notAffected: number; chosenNeedlessly: number; everything: number }
const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;
const isScore = (value: unknown): value is Score => isObject(value) && ['projects', 'cases', 'affected', 'notAffected', 'chosenNeedlessly', 'everything'].every((key) => typeof value[key] === 'number') && Array.isArray(value.wronglySkipped) && value.wronglySkipped.every((line) => typeof line === 'string');

export function changeQuality(locale: Locale, base: string): HTMLElement {
  const box = h('div', { 'data-testid': 'quality-changes' });
  const read = async (name: string): Promise<Score | null> => {
    const response = await fetch(`${base}quality/${name}`, { cache: 'no-store' });
    const data: unknown = response.ok && (response.headers.get('content-type') ?? '').includes('json') ? await response.json() : null;
    const first = isObject(data) && Array.isArray(data.sets) ? (data.sets as unknown[])[0] : null;
    return isScore(first) ? first : null;
  };
  void Promise.all([read('changes.json'), read('changes-first-try.json')])
    .then(([now, before]) => {
      if (!now) return;
      const title = t(locale, 'qdTitle');
      const of = (n: number, all: number): HTMLElement => h('td', {}, t(locale, 'qcOf', { n, all }));
      const row = (name: string, one: Score): HTMLElement => h('tr', {}, h('th', { scope: 'row' }, name), of(one.wronglySkipped.length, one.affected), of(one.chosenNeedlessly, one.notAffected), of(one.everything, one.cases));
      box.append(
        h('h2', {}, title),
        h('p', { class: 'muted' }, t(locale, 'qdIntro', { cases: now.cases, projects: now.projects })),
        h('div', { class: 'table-wrap', tabindex: '0', role: 'region', 'aria-label': title }, h('table', {}, h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, t(locale, 'qWhen')), ...(['qdMissed', 'qdExtra', 'qdAll'] as const).map((key) => h('th', { scope: 'col' }, t(locale, key))))), h('tbody', {}, ...(before ? [row(t(locale, 'qdBefore'), before)] : []), row(t(locale, 'qdNow'), now)))),
        h('p', { class: 'honest' }, t(locale, 'qdLimits')),
      );
      if (now.wronglySkipped.length > 0) box.append(h('ul', { class: 'mini-steps' }, ...now.wronglySkipped.map((line) => h('li', { dir: 'auto' }, line))));
    })
    .catch(() => undefined);
  return box;
}
