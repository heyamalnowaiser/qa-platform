import { isSafeApiBase, OPENROUTER } from './models';

/**
 * OAuth PKCE sign-in for OpenRouter, as documented at
 * https://openrouter.ai/docs/use-cases/oauth-pkce (read on 2026-12-24):
 *
 * 1. Make a random verifier and its S256 challenge.
 * 2. Send the person to `https://openrouter.ai/auth?callback_url=...&code_challenge=...&code_challenge_method=S256`.
 * 3. OpenRouter sends them back to the callback address with `?code=...` (and `state`, when one was sent).
 * 4. POST `{ code, code_verifier, code_challenge_method: "S256" }` to
 *    `https://openrouter.ai/api/v1/auth/keys`; the answer is `{ "key": "..." }`.
 *
 * Nothing in this file keeps the key, the code or the verifier, and no error text
 * ever contains any of them.
 */

const VERIFIER = /^[A-Za-z0-9\-._~]{43,128}$/;
const CHALLENGE = /^[A-Za-z0-9_-]{43}$/;
const LOCAL_CALLBACK = /^http:\/\/(localhost|127\.0\.0\.1):(\d{1,5})(\/[^\s#\\]*)?$/;
const STATE = /^[A-Za-z0-9\-._~]{8,200}$/;
const DEFAULT_TIMEOUT_MS = 30_000;

function base64Url(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** A fresh random verifier: 32 random bytes as 43 URL-safe characters (RFC 7636 allows 43 to 128). */
export function createVerifier(): string {
  return base64Url(crypto.getRandomValues(new Uint8Array(32)));
}

/** A random value to send as `state` and to compare with the one that comes back. */
export function createState(): string {
  return base64Url(crypto.getRandomValues(new Uint8Array(16)));
}

/** The S256 challenge for a verifier: base64url(SHA-256(verifier)) without padding. */
export async function challengeFor(verifier: string): Promise<string> {
  if (!VERIFIER.test(verifier)) throw new Error('The PKCE verifier must be 43 to 128 URL-safe characters.');
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
  return base64Url(new Uint8Array(digest));
}

/**
 * True only for `http://localhost:<port>/...` and `http://127.0.0.1:<port>/...`.
 * The port must be written out. No other host, no https, no user name, no fragment.
 * (OpenRouter documents "localhost" callbacks on any port; 127.0.0.1 is accepted here
 * because it is the same computer, but only "localhost" is confirmed by the documentation.)
 */
export function isLocalCallbackUrl(callbackUrl: string): boolean {
  const match = LOCAL_CALLBACK.exec(callbackUrl);
  if (!match) return false;
  const port = Number(match[2]);
  if (!Number.isInteger(port) || port < 1 || port > 65_535) return false;
  try {
    const parsed = new URL(callbackUrl);
    return parsed.protocol === 'http:' && parsed.hostname === match[1] && parsed.username === '' && parsed.password === '' && parsed.hash === '';
  } catch {
    return false;
  }
}

export type KeyExpiration = '1-hour' | '1-day' | '7-days' | '30-days' | '90-days' | '180-days' | '1-year' | 'never';

export interface AuthorizeOptions {
  /** Where OpenRouter sends the person back. Must be on this computer. */
  callbackUrl: string;
  /** From `challengeFor(verifier)`. */
  challenge: string;
  /** Returned unchanged on the callback, to match the answer to this request. */
  state?: string;
  /** Prefills the name of the key the person is about to create. */
  keyLabel?: string;
  /** Prefills the key's own spending limit, in US dollars. The person can change it. */
  limitUsd?: number;
  /** Prefills when the key expires. The person can change it. */
  expiration?: KeyExpiration;
  authUrl?: string;
}

/** The address to open in the person's browser so they can sign in and approve a key. */
export function authorizeUrl(options: AuthorizeOptions): string {
  if (!isLocalCallbackUrl(options.callbackUrl)) {
    throw new Error('The sign-in callback must be http://localhost:<port>/... or http://127.0.0.1:<port>/... on this computer.');
  }
  if (!CHALLENGE.test(options.challenge)) throw new Error('The PKCE challenge must be a base64url SHA-256 value (43 characters).');
  const authUrl = options.authUrl ?? OPENROUTER.authUrl;
  if (!isSafeApiBase(authUrl)) throw new Error('The sign-in address must use https.');

  const query = new URLSearchParams();
  query.set('callback_url', options.callbackUrl);
  query.set('code_challenge', options.challenge);
  query.set('code_challenge_method', 'S256');
  if (options.state !== undefined) {
    if (!STATE.test(options.state)) throw new Error('The sign-in state must be 8 to 200 URL-safe characters.');
    query.set('state', options.state);
  }
  if (options.keyLabel !== undefined && options.keyLabel.trim() !== '') query.set('key_label', options.keyLabel.trim().slice(0, 100));
  if (options.limitUsd !== undefined) {
    const limit = Math.round(options.limitUsd * 100) / 100;
    if (!Number.isFinite(limit) || limit <= 0 || limit >= 1_000_000) throw new Error('The key limit must be more than 0 and less than 1,000,000 US dollars.');
    query.set('limit', String(limit));
  }
  if (options.expiration !== undefined) query.set('expiration', options.expiration);
  return `${authUrl}?${query.toString()}`;
}

export interface ExchangeOptions {
  /** The `code` query value OpenRouter added to the callback address. Single use; it expires after 10 minutes. */
  code: string;
  /** The verifier made before sending the person to sign in. */
  verifier: string;
  fetch?: typeof fetch;
  apiBase?: string;
  timeoutMs?: number;
}

const FAILED = 'OpenRouter sign-in failed';

/**
 * Trades the one-time code for a key and returns the key. The caller must put it
 * straight into a KeyVault and nowhere else.
 *
 * Throws a plain error when anything goes wrong. The error names the HTTP status at
 * most: never the code, the verifier, the key or any text the service sent back.
 */
export async function exchangeCode(options: ExchangeOptions): Promise<string> {
  const apiBase = options.apiBase ?? OPENROUTER.apiBase;
  if (!isSafeApiBase(apiBase)) throw new Error(`${FAILED}: the service address must use https.`);
  if (typeof options.code !== 'string' || options.code.trim() === '') throw new Error(`${FAILED}: no authorization code was given.`);
  if (!VERIFIER.test(options.verifier)) throw new Error(`${FAILED}: the PKCE verifier is not valid.`);

  const send = options.fetch ?? ((input: RequestInfo | URL, init?: RequestInit) => globalThis.fetch(input, init));
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<'timeout'>((resolve) => {
    timer = setTimeout(() => {
      controller.abort();
      resolve('timeout');
    }, options.timeoutMs ?? DEFAULT_TIMEOUT_MS);
  });

  // Every failure becomes a fixed word here, so nothing the service or the network
  // said (which could repeat the code) can reach an error message.
  const work = (async (): Promise<{ key: string } | { status: number } | 'unreachable' | 'no-key'> => {
    let response: Response;
    try {
      response = await send(`${apiBase}/auth/keys`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: options.code, code_verifier: options.verifier, code_challenge_method: 'S256' }),
        signal: controller.signal,
      });
    } catch {
      return 'unreachable';
    }
    if (!response.ok) return { status: response.status };
    try {
      const body: unknown = await response.json();
      if (typeof body === 'object' && body !== null && 'key' in body && typeof body.key === 'string' && body.key.trim() !== '') return { key: body.key };
    } catch {
      // Not JSON: handled as "no key" below.
    }
    return 'no-key';
  })();

  let outcome: Awaited<typeof work> | 'timeout';
  try {
    outcome = await Promise.race([work, timeout]);
  } finally {
    clearTimeout(timer);
  }

  if (outcome === 'timeout') throw new Error(`${FAILED}: the service did not answer in time.`);
  if (outcome === 'unreachable') throw new Error(`${FAILED}: the service could not be reached.`);
  if (outcome === 'no-key') throw new Error(`${FAILED}: the answer held no key.`);
  if ('status' in outcome) throw new Error(`${FAILED}: the service answered HTTP ${outcome.status}.`);
  return outcome.key;
}
