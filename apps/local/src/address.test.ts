import { describe, expect, it } from 'vitest';
import { projectFrom } from './address';
import { isRelativePath } from './guard';
import type { Project } from './store';

const made = (typed: string): Project => {
  const found = projectFrom(typed, 4817);
  if (typeof found === 'string') throw new Error(`${typed}: ${found}`);
  return found;
};

describe('an address the person typed', () => {
  it('gets http when it is one of their own network or names a port, and https otherwise', () => {
    const http = ['localhost:3000', '127.0.0.1:8080/a', '[::1]:3000', 'app.localhost', '192.168.1.20', '10.0.0.5:3000/shop', '172.16.4.4', '172.31.0.1', '0.0.0.0:5173', 'shop.local', 'shop.test/cart', 'example.com:8080', 'myserver:3000'];
    for (const typed of http) expect(made(typed).origin, typed).toMatch(/^http:/);
    for (const typed of ['example.com', 'example.com/a:80', '172.32.0.1', '11.0.0.1', 'mylocal.com', 'example.com:8443', 'https://192.168.1.20', 'https://shop.test']) expect(made(typed).origin, typed).toMatch(/^https:/);
  });

  it('may be changed freely only on this computer, not in the rest of the network', () => {
    expect(made('localhost:3000').writes).toBe('allow');
    for (const typed of ['192.168.1.20', 'shop.local', 'shop.test', 'myserver:3000', '0.0.0.0:5173']) expect(made(typed).writes, typed).toBe('ask');
  });

  it('is only taken when its page can be opened afterwards', () => {
    const colon = made('https://example.com/Talk:Main');
    expect(isRelativePath(colon.startPath)).toBe(true);
    expect(new URL(colon.startPath, colon.origin).href).toBe('https://example.com/Talk:Main');
    expect(projectFrom(`https://example.com/${'x'.repeat(300)}`, 1)).not.toBeTypeOf('string');
    expect(projectFrom(`https://example.com/${'x'.repeat(301)}`, 1)).toBe('long-address');
    expect(projectFrom(`https://example.com/${'x'.repeat(5000)}`, 1)).toBe('long-address');
  });

  it('is refused when it is no address, or the app itself', () => {
    for (const typed of ['', '  ', 'hello', 'file:///etc/passwd', 'ftp://example.com', 7]) expect(projectFrom(typed, 4817), String(typed)).toBe('bad-address');
    for (const typed of ['localhost:4817', 'http://127.0.0.1:4817/x', '0.0.0.0:4817']) expect(projectFrom(typed, 4817), typed).toBe('own-address');
  });
});
