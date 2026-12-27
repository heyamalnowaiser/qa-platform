import type { Locale } from '@qa/core';

/**
 * The same address in the other language, when the address itself says its language: "?lang=en", "/en/about",
 * "/en-US/". Anything else is not guessed; the page may still name its other language (a link with `hreflang`).
 */
const QUERY = /^(?:lang|language|locale|hl|lng)$/i;
const names = (part: string, locale: Locale): boolean => new RegExp(`^${locale}(?:[-_][a-z]{2})?$`, 'i').test(part);

export function otherAddress(path: string, from: Locale, to: Locale): string | null {
  const [, before = '', query = '', hash = ''] = /^([^?#]*)(\?[^#]*)?(#.*)?$/.exec(path) ?? [];
  let changed = false;
  const parts = before.split('/').map((part) => {
    if (changed || !names(part, from)) return part;
    changed = true;
    return to;
  });
  const asked = query.slice(1).split('&').map((pair) => {
    const [name = '', value = ''] = pair.split('=');
    if (!QUERY.test(name) || !names(value, from)) return pair;
    changed = true;
    return `${name}=${to}`;
  });
  return changed ? `${parts.join('/')}${query ? `?${asked.join('&')}` : ''}${hash}` : null;
}
