type Child = Node | string | null | undefined | false;

/** Tiny DOM builder. Text always goes in as text, never as HTML. */
export function h<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Record<string, string | boolean | undefined> = {}, ...children: Child[]): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (value === undefined || value === false) continue;
    if (key === 'class') node.className = String(value);
    else node.setAttribute(key, value === true ? '' : value);
  }
  for (const child of children) {
    if (child === null || child === undefined || child === false) continue;
    node.append(child);
  }
  return node;
}

/** Only for trusted, static markup from our own config (the logo). */
export function trustedSvg(markup: string): HTMLElement {
  const span = document.createElement('span');
  span.className = 'logo';
  span.innerHTML = markup;
  return span;
}
