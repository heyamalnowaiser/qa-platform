export type Names = Record<'en' | 'ar', string>;
export type Mutation =
  | { do: 'retext'; from: Names; to: Names }
  | { do: 'remove' | 'dead' | 'wrap' | 'asLinkRole'; name: Names }
  | { do: 'redirect'; name: Names; to: Names }
  | { do: 'scale' | 'shift'; label: Names; by: number }
  | { do: 'addButton'; name: Names; after: Names; label?: string }
  | { do: 'addText'; text: Names; role?: 'status' | 'none'; hidden?: boolean }
  | { do: 'addField'; name: Names }
  | { do: 'echoSecret' };

/**
 * Changes the running demo app from the outside, after each of its redraws. The app's own code is untouched.
 * Self-contained on purpose: the same source is also injected into a real browser as text.
 */
export function applyMutations(win: Window & typeof globalThis, mutations: Mutation[], lang: 'en' | 'ar'): void {
  const doc = win.document;
  const done = new WeakMap<Node, Set<number>>();
  const first = (node: Node, i: number): boolean => {
    const seen = done.get(node) ?? new Set<number>();
    if (seen.has(i)) return false;
    seen.add(i);
    done.set(node, seen);
    return true;
  };
  const clean = (text: string | null | undefined): string => (text ?? '').replace(/\s+/g, ' ').trim();
  const nameOf = (node: Element): string => clean(node.getAttribute('aria-label') ?? node.textContent);
  const buttons = (): HTMLElement[] => [...doc.querySelectorAll<HTMLElement>('button,[role=button]')];
  const button = (name: string): HTMLElement | undefined => buttons().find((b) => nameOf(b) === name);
  const ownText = (node: Element): string => clean([...node.childNodes].filter((c) => c.nodeType === 3).map((c) => c.nodeValue).join(' '));
  const texts = (): Text[] => {
    const walker = doc.createTreeWalker(doc.body, 4);
    const out: Text[] = [];
    while (walker.nextNode()) out.push(walker.currentNode as Text);
    return out;
  };
  let typedSecret = '';
  let busy = false;
  doc.addEventListener('input', (event) => {
    const field = event.target as HTMLInputElement;
    if (field.type === 'password') typedSecret = field.value;
  }, true);

  const run = (): void => {
    mutations.forEach((m, i) => {
      if (m.do === 'retext') {
        for (const node of texts()) if (clean(node.nodeValue) === m.from[lang]) node.nodeValue = m.to[lang];
        for (const node of doc.querySelectorAll('[aria-label]')) if (clean(node.getAttribute('aria-label')) === m.from[lang]) node.setAttribute('aria-label', m.to[lang]);
      } else if (m.do === 'remove') {
        button(m.name[lang])?.remove();
        for (const label of doc.querySelectorAll('label')) if (ownText(label) === m.name[lang]) label.remove();
        for (const node of doc.querySelectorAll('main *')) if (node.children.length === 0 && clean(node.textContent) === m.name[lang]) node.remove();
      } else if (m.do === 'wrap') {
        const b = button(m.name[lang]);
        if (b && first(b, i)) {
          const outer = doc.createElement('div');
          const inner = doc.createElement('div');
          b.replaceWith(outer);
          outer.append(inner);
          inner.append(b);
        }
      } else if (m.do === 'asLinkRole') {
        const b = button(m.name[lang]);
        if (b && b.tagName === 'BUTTON') {
          const swap = doc.createElement('div');
          swap.setAttribute('role', 'button');
          swap.setAttribute('tabindex', '0');
          if (b.hasAttribute('aria-label')) swap.setAttribute('aria-label', b.getAttribute('aria-label') ?? '');
          swap.textContent = b.textContent;
          const form = b.closest('form');
          const submits = (b as HTMLButtonElement).type === 'submit';
          swap.addEventListener('click', () => (form && submits ? form.requestSubmit() : b.click()));
          b.replaceWith(swap);
        }
      } else if (m.do === 'scale' || m.do === 'shift') {
        for (const label of doc.querySelectorAll('main span')) {
          const value = label.nextElementSibling;
          if (clean(label.textContent) !== m.label[lang] || !value || !first(value, i)) continue;
          value.textContent = clean(value.textContent).replace(/-?\d+(?:\.\d+)?/, (n) => {
            const next = Math.round((m.do === 'scale' ? Number(n) * m.by : Number(n) + m.by) * 100) / 100;
            return Number.isInteger(next) ? String(next) : next.toFixed(2);
          });
        }
      } else if (m.do === 'addButton') {
        const b = button(m.after[lang]);
        if (b && first(b, i)) {
          const extra = doc.createElement('button');
          extra.type = 'button';
          extra.textContent = m.name[lang];
          if (m.label !== undefined) extra.setAttribute('aria-label', m.label);
          b.after(extra);
        }
      } else if (m.do === 'addText' || m.do === 'addField' || m.do === 'echoSecret') {
        const main = doc.querySelector('main');
        if (!main || !first(main, i)) return;
        if (m.do === 'addField') {
          const label = doc.createElement('label');
          label.append(m.name[lang], doc.createElement('input'));
          main.prepend(label);
          return;
        }
        if (m.do === 'echoSecret' && typedSecret === '') return;
        const line = doc.createElement('p');
        line.textContent = m.do === 'addText' ? m.text[lang] : `debug ${typedSecret}`;
        if (m.do === 'addText' && m.role === 'status') line.setAttribute('role', 'status');
        if (m.do === 'addText' && m.hidden) line.style.display = 'none';
        main.prepend(line);
      }
    });
  };
  win.addEventListener('click', (event) => {
    if (busy) return;
    const hit = (event.target as Element | null)?.closest?.('button,[role=button]');
    if (!hit) return;
    for (const m of mutations) {
      if ((m.do !== 'dead' && m.do !== 'redirect') || nameOf(hit) !== m.name[lang]) continue;
      event.preventDefault();
      event.stopImmediatePropagation();
      if (m.do === 'redirect') {
        busy = true;
        button(m.to[lang])?.click();
        busy = false;
      }
      return;
    }
  }, true);
  const watch = { childList: true, subtree: true, characterData: true };
  const observer = new win.MutationObserver(() => {
    observer.disconnect();
    run();
    observer.observe(doc.documentElement, watch);
  });
  run();
  observer.observe(doc.documentElement, watch);
}
