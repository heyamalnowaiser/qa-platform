import { cleanAddress, routeOf } from '@qa/core';
import { isRelativePath } from './guard';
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

/** Addresses of the person's own network, which hardly ever answer over https: private numbers, and names that exist only there. */
const isNearby = (hostname: string): boolean =>
  isLoopback(hostname) || /^(?:0\.0\.0\.0|10\.|192\.168\.|169\.254\.|172\.(?:1[6-9]|2\d|3[01])\.)/.test(hostname) || /\.(?:local|test|lan|internal|home\.arpa)$/.test(hostname);

/** What a browser would put before an address typed without it. A port somebody names is a server being worked on, unless it is one of the usual two of https. */
function schemeFor(text: string): 'http' | 'https' {
  if (!URL.canParse(`http://${text}`)) return 'https';
  const { hostname, port } = new URL(`http://${text}`);
  return isNearby(hostname) ? (port === '443' ? 'https' : 'http') : port === '' || port === '443' || port === '8443' ? 'https' : 'http';
}

/**
 * Only web addresses; a name typed without "https://" gets it, or "http://" when it is an address of the person's own network.
 * `ownPort`: the local app never tests itself, that would be a loop. Nothing is added that a test could not open afterwards.
 */
export function projectFrom(typed: unknown, ownPort: number): Project | 'bad-address' | 'own-address' | 'long-address' {
  if (typeof typed !== 'string' || typed.trim().length === 0) return 'bad-address';
  const text = typed.trim();
  if (text.length > 2000) return 'long-address';
  const address = cleanAddress(/^[a-z][a-z0-9+.-]*:\/\//i.test(text) ? text : `${schemeFor(text)}://${text}`);
  if (!address) return 'bad-address';
  const url = new URL(address);
  // A single word is a name in the person's own network only when they say so, with "http://" or a port. Otherwise it is a slip of the pen.
  if (!url.hostname.includes('.') && !isLoopback(url.hostname) && !/^https?:\/\//i.test(text) && url.port === '') return 'bad-address';
  if ((isLoopback(url.hostname) || url.hostname === '0.0.0.0') && Number(url.port || 80) === ownPort) return 'own-address';
  const origin = `${url.origin}/`;
  const startPath = routeOf(address);
  const tooLong = startPath.length > 300;
  if (!isRelativePath(startPath)) return tooLong ? 'long-address' : 'bad-address';
  const slug = url.host.toLowerCase().replace(/^www\./, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'site';
  return { id: `${slug}-${hash(origin + startPath)}`, name: `${url.host.replace(/^www\./, '')}${startPath ? `/${startPath}` : ''}`.slice(0, 60), origin, startPath, writes: isLoopback(url.hostname) ? 'allow' : 'ask', createdAt: Date.now() };
}
