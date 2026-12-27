import { describe, expect, it } from 'vitest';
import { isRelativePath, isSafeId, pathOf, refusalFor, safeFilePath, type RequestFacts } from './guard';

const config = { port: 4173, token: 'a'.repeat(64) };
const ask = (over: Partial<RequestFacts> = {}): RequestFacts => ({ method: 'GET', path: '/api/state', host: '127.0.0.1:4173', origin: undefined, fetchSite: 'same-origin', token: config.token, contentType: undefined, ...over });

describe('refusalFor', () => {
  it('lets the app talk to itself', () => {
    expect(refusalFor(ask(), config)).toBeNull();
    expect(refusalFor(ask({ host: 'localhost:4173', origin: 'http://localhost:4173', method: 'POST', contentType: 'application/json' }), config)).toBeNull();
    expect(refusalFor(ask({ method: 'DELETE', path: '/api/projects/x' }), config)).toBeNull();
  });
  it('refuses a domain that was pointed at this computer', () => {
    expect(refusalFor(ask({ host: 'evil.test:4173' }), config)).toBe('bad-host');
    expect(refusalFor(ask({ host: '127.0.0.1:9999' }), config)).toBe('bad-host');
    expect(refusalFor(ask({ host: undefined }), config)).toBe('bad-host');
  });
  it('refuses a request sent by another website', () => {
    expect(refusalFor(ask({ origin: 'https://evil.test' }), config)).toBe('cross-site');
    expect(refusalFor(ask({ fetchSite: 'cross-site' }), config)).toBe('cross-site');
    expect(refusalFor(ask({ fetchSite: 'same-site' }), config)).toBe('cross-site');
    expect(refusalFor(ask({ origin: 'null' }), config)).toBe('cross-site');
  });
  it('refuses the api without the token, even from this computer', () => {
    expect(refusalFor(ask({ token: undefined }), config)).toBe('no-token');
    expect(refusalFor(ask({ token: 'b'.repeat(64) }), config)).toBe('no-token');
    expect(refusalFor(ask({ token: 'a' }), config)).toBe('no-token');
  });
  it('refuses the api to an address typed or linked from outside', () => {
    expect(refusalFor(ask({ fetchSite: 'none' }), config)).toBe('cross-site');
  });
  it('refuses data that a plain web form could send', () => {
    expect(refusalFor(ask({ method: 'POST', contentType: 'text/plain' }), config)).toBe('bad-type');
    expect(refusalFor(ask({ method: 'POST', contentType: 'application/x-www-form-urlencoded' }), config)).toBe('bad-type');
    expect(refusalFor(ask({ method: 'PUT', contentType: undefined }), config)).toBe('bad-type');
  });
  it('serves pages to the user who opens the address, and only reads there', () => {
    expect(refusalFor(ask({ path: '/', token: undefined, fetchSite: 'none' }), config)).toBeNull();
    expect(refusalFor(ask({ path: '/assets/app.js', token: undefined }), config)).toBeNull();
    expect(refusalFor(ask({ path: '/', token: undefined, method: 'POST' }), config)).toBe('bad-method');
  });
  it('answers the ping without a token, and nothing else', () => {
    expect(refusalFor(ask({ path: '/api/ping', token: undefined, fetchSite: undefined }), config)).toBeNull();
    expect(refusalFor(ask({ path: '/api/ping', token: undefined, host: 'evil.test' }), config)).toBe('bad-host');
    expect(refusalFor(ask({ path: '/api/quit', token: undefined, fetchSite: undefined, method: 'POST', contentType: 'application/json' }), config)).toBe('no-token');
  });
});

describe('paths and ids', () => {
  it('never serves a file outside its folder', () => {
    expect(safeFilePath('/assets/app.js')).toBe('assets/app.js');
    expect(safeFilePath('/')).toBe('');
    for (const bad of ['/../secret', '/a/%2e%2e/b', '/a\\b', '/.env', '/c:/windows', '/a/%00', '/%E0%A4%A']) expect(safeFilePath(bad), bad).toBeNull();
  });
  it('names the path of a request, and says so when it is no address at all', () => {
    expect([pathOf('/api/state?x=1'), pathOf(undefined), pathOf('*'), pathOf('/%')]).toEqual(['/api/state', '/', '/*', '/%']);
    expect(['//', '//:80/', '/\\', 'http://['].map(pathOf)).toEqual([null, null, null, null]);
  });
  it('accepts only plain ids for folders', () => {
    expect(isSafeId('example-com-1x2y')).toBe(true);
    for (const bad of ['', '../x', 'A', 'a/b', 'a.b', '-a', 'a'.repeat(61)]) expect(isSafeId(bad), bad).toBe(false);
  });
  it('accepts only paths inside the site for a test', () => {
    expect(isRelativePath('')).toBe(true);
    expect(isRelativePath('a/b?x=1#/c')).toBe(true);
    for (const bad of ['https://evil.test/', '//evil.test/', 'javascript:alert(1)', 'a\\b', 5, null]) expect(isRelativePath(bad), String(bad)).toBe(false);
  });
});
