import { isInsidePath } from '@qa/core';

/**
 * Who may talk to the local app. It listens on this computer only, but a browser will happily let
 * any website the user visits send requests to 127.0.0.1, so "local" alone protects nothing.
 * Every request must therefore pass all of these, and the rules are plain functions so each is tested:
 *
 *  1. The Host header names this app on this computer (stops a domain that was re-pointed at 127.0.0.1).
 *  2. A request that says where it comes from must come from this app's own pages.
 *  3. Everything under /api/ carries the token that only this app's own page was given at launch.
 *  4. A request that carries data must be JSON, a type no plain web form can send across sites.
 *
 * The app never sends permission headers for other sites (CORS), so another site cannot read
 * an answer either.
 */

export interface RequestFacts {
  method: string;
  /** The path with no query. */
  path: string;
  host: string | undefined;
  origin: string | undefined;
  fetchSite: string | undefined;
  token: string | undefined;
  contentType: string | undefined;
}

export interface GuardConfig {
  port: number;
  token: string;
}

export type Refusal = 'bad-host' | 'cross-site' | 'bad-method' | 'no-token' | 'bad-type';

const READS = new Set(['GET', 'HEAD']);
/** The one address under /api/ that answers without the token: it says only "QA Platform is here". */
export const PING = '/api/ping';

function sameText(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export function refusalFor(facts: RequestFacts, config: GuardConfig): Refusal | null {
  const hosts = [`127.0.0.1:${config.port}`, `localhost:${config.port}`];
  if (!facts.host || !hosts.includes(facts.host.toLowerCase())) return 'bad-host';
  if (facts.origin !== undefined && !hosts.map((host) => `http://${host}`).includes(facts.origin.toLowerCase())) return 'cross-site';
  // "none" is the user opening the address themselves; anything else from outside is another site.
  if (facts.fetchSite !== undefined && facts.fetchSite !== 'same-origin' && facts.fetchSite !== 'none') return 'cross-site';
  const api = facts.path === '/api' || facts.path.startsWith('/api/');
  if (!api) return READS.has(facts.method) ? null : 'bad-method';
  if (facts.path === PING) return facts.method === 'GET' ? null : 'bad-method';
  if (facts.fetchSite === 'none') return 'cross-site';
  if (!facts.token || !sameText(facts.token, config.token)) return 'no-token';
  if (!READS.has(facts.method) && facts.method !== 'DELETE' && !/^application\/json\b/i.test(facts.contentType ?? '')) return 'bad-type';
  return null;
}

/** The path a request names, without its query. Null for a target that is no address at all ("//"), which must be refused and not trip the server. */
export function pathOf(target: string | undefined): string | null {
  const address = target ?? '/';
  return URL.canParse(address, 'http://local.invalid') ? new URL(address, 'http://local.invalid').pathname : null;
}

/** A file path inside the folder being served, or null when the request tries to leave it. */
export function safeFilePath(urlPath: string): string | null {
  let decoded: string;
  try {
    decoded = decodeURIComponent(urlPath);
  } catch {
    return null;
  }
  if (decoded.includes('\0') || decoded.includes('\\') || !decoded.startsWith('/')) return null;
  const parts = decoded.split('/').filter((part) => part.length > 0);
  if (parts.some((part) => part === '..' || part === '.' || part.startsWith('.') || part.includes(':'))) return null;
  return parts.join('/');
}

/** Ids that become folder names: letters, digits and dashes only. */
export const isSafeId = (id: string): boolean => /^[a-z0-9][a-z0-9-]{0,59}$/.test(id);

/** A path inside the site, never an address of its own: what a test step may open. */
export const isRelativePath = isInsidePath;
