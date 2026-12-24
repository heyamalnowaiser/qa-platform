import type { Locale } from '@qa/core';
import type { Mutation, Names } from './mutate';
import { hostFor, token } from './set';

/**
 * A plain reader of the demo apps, written for this benchmark and sharing nothing with the engine.
 * It proves the expected answers against the apps themselves BEFORE the engine is scored:
 * tests hold on the correct app, and do not hold when a fault they should catch is on.
 */
export async function plainRun(steps: string[], locale: Locale, query = 'bugs=none', mutations: Mutation[] = [], renames: Array<{ from: Names; to: Names }> = [], autoOpen: string[] = [], start = 'products'): Promise<string | null> {
  const host = hostFor(locale, query, mutations);
  const base = (page: string): string => {
    const routes: Record<string, [string, string]> = { products: ['shop', '#/'], login: ['shop', '#/login'], cart: ['shop', '#/cart'], doctors: ['clinic', '#/'], signin: ['clinic', '#/signin'], mine: ['clinic', '#/mine'] };
    const [app, hash] = routes[page] ?? ['', ''];
    return `demo/${app}/?lang=${locale}${hash}`;
  };
  const wait = (): Promise<void> => new Promise((done) => setTimeout(done, 25));
  /** Waits for something to become true, so a busy computer cannot make a right answer look wrong. */
  const soon = async (is: () => boolean): Promise<boolean> => {
    for (let i = 0; i < 20; i++) {
      if (is()) return true;
      await wait();
    }
    return is();
  };
  const clean = (text: string | null | undefined): string => (text ?? '').replace(/\s+/g, ' ').trim();
  const now = (name: string): string => renames.reduce((n, r) => (r.from[locale] === n ? r.to[locale] : n), name);
  const all = (selector: string): HTMLElement[] => [...host.document().querySelectorAll<HTMLElement>(selector)].filter((e) => e.style.display !== 'none');
  const find = (t: { kind: string; name: string }): HTMLElement | undefined => {
    const name = now(t.name);
    if (t.kind === 'click') return all('button,[role=button],a').find((b) => clean(b.getAttribute('aria-label') ?? b.textContent) === name);
    return all('label').find((l) => clean([...l.childNodes].filter((c) => c.nodeType === 3).map((c) => c.nodeValue).join(' ')) === name)?.querySelector('input') ?? undefined;
  };
  const sees = (text: string): boolean => all('#app *').some((e) => clean(e.textContent).toLowerCase().includes(text.toLowerCase()));
  const valueAt = (label: string): string | undefined => {
    const hit = all('main span').find((e) => clean(e.textContent) === label);
    return hit ? clean(hit.nextElementSibling?.textContent) : undefined;
  };
  try {
    await host.hardLoad(base(steps[0]?.startsWith('open:') ? token(steps[0]).name : (autoOpen[0] ?? start)));
    await wait();
    for (const step of steps) {
      const t = token(step);
      const present = (): boolean => (t.kind === 'click' || t.kind === 'fill' ? !!find(t) : t.kind === 'see' ? sees(t.name) : t.kind === 'value' ? valueAt(t.name) !== undefined : true);
      if (t.kind !== 'open' && !(await soon(present)) && autoOpen.length > 0) {
        // Only for sentences, whose expected steps do not list the pages opened on the way.
        for (const page of autoOpen) {
          await host.navigate(base(page));
          await wait();
          if (present()) break;
        }
      }
      if (t.kind === 'open') await host.navigate(base(t.name));
      else if (t.kind === 'click') {
        const button = find(t);
        if (!button) return `not there: ${step}`;
        button.click();
      } else if (t.kind === 'fill') {
        const field = find(t) as HTMLInputElement | undefined;
        if (!field) return `not there: ${step}`;
        field.value = t.value;
        field.dispatchEvent(new (host.document().defaultView as Window & typeof globalThis).Event('input', { bubbles: true }));
      } else if (t.kind === 'see' && !sees(t.name)) return `not shown: ${step}`;
      else if (t.kind === 'nosee' && sees(t.name)) return `shown: ${step}`;
      else if (t.kind === 'value') {
        const number = (v: string | undefined): number => Number(/-?\d+(?:\.\d+)?/.exec(v ?? '')?.[0] ?? NaN);
        if (!(await soon(() => number(valueAt(t.name)) === number(t.value)))) return `is "${valueAt(t.name)}": ${step}`;
      }
      await wait();
    }
    return null;
  } finally {
    host.close();
  }
}
