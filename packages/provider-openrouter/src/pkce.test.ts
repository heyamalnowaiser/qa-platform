import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { fakeServer, jsonAnswer } from './fake-server';
import { authorizeUrl, challengeFor, createState, createVerifier, exchangeCode, isLocalCallbackUrl } from './pkce';

// The worked example from RFC 7636, Appendix B.
const RFC_VERIFIER = 'dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk';
const RFC_CHALLENGE = 'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM';

const CALLBACK = 'http://localhost:51423/callback';
const CODE = 'fake-code-1';
const KEY = 'fake-key-1';

describe('PKCE verifier and challenge', () => {
  it('matches the RFC 7636 test vector', async () => {
    expect(await challengeFor(RFC_VERIFIER)).toBe(RFC_CHALLENGE);
  });

  it('makes a random, URL-safe verifier of an allowed length', async () => {
    const first = createVerifier();
    const second = createVerifier();
    expect(first).toMatch(/^[A-Za-z0-9_-]{43,128}$/);
    expect(first).toHaveLength(43);
    expect(second).not.toBe(first);
    // Checked against Node's own SHA-256, independently of the code under test.
    expect(await challengeFor(first)).toBe(createHash('sha256').update(first).digest('base64url'));
  });

  it('refuses a verifier that is too short or has other characters', async () => {
    await expect(challengeFor('short')).rejects.toThrow(/43 to 128/);
    await expect(challengeFor(`${'a'.repeat(42)}+`)).rejects.toThrow(/43 to 128/);
    await expect(challengeFor('a'.repeat(129))).rejects.toThrow(/43 to 128/);
  });

  it('makes a random state value', () => {
    expect(createState()).toMatch(/^[A-Za-z0-9_-]{22}$/);
    expect(createState()).not.toBe(createState());
  });
});

describe('the sign-in address', () => {
  it('is the documented address with the three documented parameters', () => {
    const url = new URL(authorizeUrl({ callbackUrl: CALLBACK, challenge: RFC_CHALLENGE }));
    expect(`${url.origin}${url.pathname}`).toBe('https://openrouter.ai/auth');
    expect(Object.fromEntries(url.searchParams.entries())).toEqual({
      callback_url: CALLBACK,
      code_challenge: RFC_CHALLENGE,
      code_challenge_method: 'S256',
    });
  });

  it('adds the optional parameters only when asked', () => {
    const url = new URL(authorizeUrl({ callbackUrl: CALLBACK, challenge: RFC_CHALLENGE, state: 'state-1234', keyLabel: 'QA Platform', limitUsd: 5, expiration: '30-days' }));
    expect(url.searchParams.get('state')).toBe('state-1234');
    expect(url.searchParams.get('key_label')).toBe('QA Platform');
    expect(url.searchParams.get('limit')).toBe('5');
    expect(url.searchParams.get('expiration')).toBe('30-days');
    expect(new URL(authorizeUrl({ callbackUrl: CALLBACK, challenge: RFC_CHALLENGE, limitUsd: 12.5 })).searchParams.get('limit')).toBe('12.5');
  });

  it('refuses a bad challenge, state or limit', () => {
    expect(() => authorizeUrl({ callbackUrl: CALLBACK, challenge: 'too-short' })).toThrow(/challenge/);
    expect(() => authorizeUrl({ callbackUrl: CALLBACK, challenge: RFC_CHALLENGE, state: 'a b' })).toThrow(/state/);
    expect(() => authorizeUrl({ callbackUrl: CALLBACK, challenge: RFC_CHALLENGE, limitUsd: 0 })).toThrow(/limit/);
    expect(() => authorizeUrl({ callbackUrl: CALLBACK, challenge: RFC_CHALLENGE, limitUsd: 1_000_000 })).toThrow(/limit/);
    expect(() => authorizeUrl({ callbackUrl: CALLBACK, challenge: RFC_CHALLENGE, authUrl: 'http://example.test/auth' })).toThrow(/https/);
  });

  it('accepts a callback only on this computer', () => {
    for (const good of [
      'http://localhost:51423/callback',
      'http://localhost:3000/',
      'http://localhost:3000',
      'http://127.0.0.1:8123/auth/callback',
      'http://127.0.0.1:8123/auth/callback?from=settings',
    ]) {
      expect(isLocalCallbackUrl(good), good).toBe(true);
    }
    for (const bad of [
      'https://localhost:3000/callback',
      'http://localhost/callback',
      'http://localhost:0/callback',
      'http://localhost:70000/callback',
      'http://example.com:3000/callback',
      'http://localhost.example.com:3000/callback',
      'http://127.0.0.1.example.com:3000/callback',
      'http://localhost:3000@example.com/callback',
      'http://user@localhost:3000/callback',
      'http://localhost:3000\\@example.com/',
      'http://localhost:3000/callback#fragment',
      'http://[::1]:3000/callback',
      'http://0.0.0.0:3000/callback',
      'http://192.168.1.10:3000/callback',
      'HTTP://LOCALHOST:3000/callback',
      'javascript:alert(1)',
      ' http://localhost:3000/callback',
      '',
    ]) {
      expect(isLocalCallbackUrl(bad), bad).toBe(false);
      expect(() => authorizeUrl({ callbackUrl: bad, challenge: RFC_CHALLENGE }), bad).toThrow(/this computer/);
    }
  });
});

describe('trading the code for a key (fake server only)', () => {
  it('posts the documented body to the documented address and returns the key', async () => {
    const server = fakeServer(() => jsonAnswer({ key: KEY }));
    const key = await exchangeCode({ code: CODE, verifier: RFC_VERIFIER, fetch: server.fetch });
    expect(key).toBe(KEY);
    expect(server.requests).toHaveLength(1);
    const request = server.requests[0]!;
    expect(request.url).toBe('https://openrouter.ai/api/v1/auth/keys');
    expect(request.method).toBe('POST');
    expect(request.headers['content-type']).toBe('application/json');
    expect(request.headers.authorization).toBeUndefined();
    expect(request.body).toEqual({ code: CODE, code_verifier: RFC_VERIFIER, code_challenge_method: 'S256' });
  });

  it('uses another service address when given one', async () => {
    const server = fakeServer(() => jsonAnswer({ key: KEY }));
    await exchangeCode({ code: CODE, verifier: RFC_VERIFIER, fetch: server.fetch, apiBase: 'http://127.0.0.1:9911/api/v1' });
    expect(server.requests[0]!.url).toBe('http://127.0.0.1:9911/api/v1/auth/keys');
  });

  async function failure(run: Promise<string>): Promise<string> {
    try {
      await run;
    } catch (error) {
      const text = `${String(error)} ${JSON.stringify(error, Object.getOwnPropertyNames(error as object))}`;
      // Whatever went wrong, the error must not carry the code, the verifier or a key.
      expect(text).not.toContain(CODE);
      expect(text).not.toContain(RFC_VERIFIER);
      expect(text).not.toContain(KEY);
      return (error as Error).message;
    }
    throw new Error('expected the exchange to fail');
  }

  it('fails clearly on a refusal, naming only the status', async () => {
    const server = fakeServer((request) => jsonAnswer({ error: { code: 403, message: `Invalid code ${CODE} or code_verifier ${RFC_VERIFIER}`, echo: request.rawBody } }, 403));
    expect(await failure(exchangeCode({ code: CODE, verifier: RFC_VERIFIER, fetch: server.fetch }))).toBe('OpenRouter sign-in failed: the service answered HTTP 403.');
  });

  it('fails clearly when the answer holds no key', async () => {
    for (const body of [{}, { key: '' }, { key: 42 }, { key: null }, [KEY], 'nothing']) {
      const server = fakeServer(() => jsonAnswer(body));
      expect(await failure(exchangeCode({ code: CODE, verifier: RFC_VERIFIER, fetch: server.fetch }))).toMatch(/held no key/);
    }
    const notJson = fakeServer(() => new Response(`<html>${CODE}</html>`, { status: 200 }));
    expect(await failure(exchangeCode({ code: CODE, verifier: RFC_VERIFIER, fetch: notJson.fetch }))).toMatch(/held no key/);
  });

  it('fails clearly when the service cannot be reached, without repeating what the network said', async () => {
    const server = fakeServer(() => {
      throw new Error(`connect failed while sending ${CODE} and ${RFC_VERIFIER}`);
    });
    expect(await failure(exchangeCode({ code: CODE, verifier: RFC_VERIFIER, fetch: server.fetch }))).toMatch(/could not be reached/);
  });

  it('fails clearly when the service does not answer in time', async () => {
    const server = fakeServer(() => new Promise<Response>(() => undefined));
    expect(await failure(exchangeCode({ code: CODE, verifier: RFC_VERIFIER, fetch: server.fetch, timeoutMs: 20 }))).toMatch(/in time/);
    expect(server.requests[0]!.signal?.aborted).toBe(true);
  });

  it('sends nothing when the input is not usable', async () => {
    const server = fakeServer(() => jsonAnswer({ key: KEY }));
    expect(await failure(exchangeCode({ code: '', verifier: RFC_VERIFIER, fetch: server.fetch }))).toMatch(/no authorization code/);
    expect(await failure(exchangeCode({ code: CODE, verifier: 'short', fetch: server.fetch }))).toMatch(/verifier/);
    expect(await failure(exchangeCode({ code: CODE, verifier: RFC_VERIFIER, fetch: server.fetch, apiBase: 'http://example.test/api/v1' }))).toMatch(/https/);
    expect(server.requests).toHaveLength(0);
  });
});
