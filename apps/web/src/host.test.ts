// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { demoAddress, IframeHost } from './host';

describe('what the frame of the Lab may open', () => {
  const at = (base: string, path: string): string | null => {
    try {
      return demoAddress(base, path).pathname;
    } catch {
      return null;
    }
  };
  it('opens the demo apps, under any base', () => {
    expect(at('/', 'demo/shop/?lang=en#/cart')).toBe('/demo/shop/');
    expect(at('/qa-platform/', 'demo/clinic/')).toBe('/qa-platform/demo/clinic/');
  });
  it('never opens the app itself, another page of the same owner or another site', () => {
    for (const base of ['/', '/qa-platform/']) for (const path of ['', '#/settings', '?x=1#/library', 'index.html', 'demo', 'demo/../#/settings', 'demo/%2e%2e/index.html', '../other-project/', '/elsewhere.invalid/', '..//elsewhere.invalid/demo/']) expect([base, path, at(base, path)]).toEqual([base, path, null]);
  });
  it('refuses before the frame is touched', async () => {
    const frame = document.createElement('iframe');
    await expect(new IframeHost(frame, '/').hardLoad('#/settings')).rejects.toThrow('demo apps');
    expect(frame.getAttribute('src')).toBeNull();
  });
});
