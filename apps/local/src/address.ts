import { cleanAddress, routeOf } from '@qa/core';
import type { Project } from './store';

/** Turns an address the user typed into a project: one website, and the page to start on. */

export const isLoopback = (hostname: string): boolean => hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '[::1]' || hostname.endsWith('.localhost');

/**
 * Is everything this test opens a page of our own two demo apps? They keep their data in the page and send
 * nothing. Only there a tester personality may press what reads like "Buy" or "Delete".
 */
export function onlyDemo(origin: string, paths: readonly string[]): boolean {
  const { hostname, protocol } = new URL(origin);
  const ours = isLoopback(hostname) || (protocol === 'https:' && hostname === 'heyamalnowaiser.github.io');
  return ours && paths.every((path) => {
    const url = URL.canParse(path, origin) ? new URL(path, origin) : null;
    return url?.origin === new URL(origin).origin && /^\/qa-platform\/demo\/(?:shop|clinic)\/(?:index\.html)?$/.test(url.pathname);
  });
}

function hash(text: string): string {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(36);
}

/** Only web addresses; a name typed without "https://" gets it. `ownPort`: the local app never tests itself, that would be a loop. */
export function projectFrom(typed: unknown, ownPort: number): Project | 'bad-address' | 'own-address' {
  if (typeof typed !== 'string' || typed.trim().length === 0 || typed.length > 500) return 'bad-address';
  const text = typed.trim();
  const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(text) ? text : `${/^(localhost|127\.0\.0\.1|\[::1\])(:|\/|$)/i.test(text) ? 'http' : 'https'}://${text}`;
  const address = cleanAddress(withScheme);
  if (!address) return 'bad-address';
  const url = new URL(address);
  if (!url.hostname.includes('.') && !isLoopback(url.hostname)) return 'bad-address';
  if (isLoopback(url.hostname) && Number(url.port || 80) === ownPort) return 'own-address';
  const origin = `${url.origin}/`;
  const startPath = routeOf(address);
  const slug = url.host.toLowerCase().replace(/^www\./, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'site';
  return { id: `${slug}-${hash(origin + startPath)}`, name: `${url.host.replace(/^www\./, '')}${startPath ? `/${startPath}` : ''}`.slice(0, 60), origin, startPath, writes: isLoopback(url.hostname) ? 'allow' : 'ask', createdAt: Date.now() };
}
