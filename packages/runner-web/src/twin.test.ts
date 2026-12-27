// @vitest-environment jsdom
import type { Step } from '@qa/core';
import { afterEach, describe, expect, it } from 'vitest';
import { namedPage, placeOfStep, readTwin, type TwinNode } from './twin';

const DOM = { useLayout: false };
const show = (html: string, lang = 'en'): void => { document.documentElement.lang = lang; document.body.innerHTML = html; };
const all = (node: TwinNode): TwinNode[] => [node, ...node.kids.flatMap(all)];
const read = (secrets: string[] = []): TwinNode[] => all(readTwin(document, DOM, secrets).body);
afterEach(() => { document.head.innerHTML = ''; });

describe('a page read for a twin run', () => {
  it('holds what can be seen, with its place, and leaves out code and hidden things', () => {
    show('<h1>Cart</h1><p hidden>Gone</p><script>var x = "Code"</script><code>npm run</code><div><button aria-label="Close">x</button></div>');
    expect(read().filter((one) => one.text || one.name).map((one) => [one.path, one.tag, one.text, one.name])).toEqual([['0', 'h1', 'Cart', undefined], ['4/0', 'button', 'x', 'Close']]);
  });
  it('knows a thing by its code name, without the part that names the language', () => {
    show('<p id="total" class="msg lang-ar big">1</p>');
    expect(read()[1]?.mark).toBe('id=total .big .msg');
  });
  it('marks what the page itself says is in another language', () => {
    show('<p lang="ar">مرحبا</p><p translate="no">Nawa</p><p>Hello</p>');
    expect(read().slice(1).map((one) => one.keep ?? false)).toEqual([true, true, false]);
  });
  it('hides a password that the page shows', () => {
    show('<p>Your password is demo1234</p>');
    expect(JSON.stringify(read(['demo1234']))).not.toContain('demo1234');
  });
});

describe('the place of a step', () => {
  const step = (more: object): Step => ({ id: 's', source: '', ...more }) as Step;
  it('is found by the rules of the step itself, and is nothing when it is not there', () => {
    show('<main><button>Pay</button><label>Email <input></label><p>Thank you</p></main>');
    expect(placeOfStep(document, step({ kind: 'click', target: { name: 'Pay' } }), DOM)).toBe('0/0');
    expect(placeOfStep(document, step({ kind: 'fill', target: { name: 'Email' }, value: 'x' }), DOM)).toBe('0/1/0');
    expect(placeOfStep(document, step({ kind: 'expectVisible', text: 'Thank you' }), DOM)).toBe('0/2');
    expect(placeOfStep(document, step({ kind: 'click', target: { name: 'Cancel' } }), DOM)).toBeNull();
    expect(placeOfStep(document, step({ kind: 'expectHidden', text: 'Thank you' }), DOM)).toBeNull();
  });
});

describe('the page in the other language', () => {
  it('is the one the page names itself, and never a script address', () => {
    expect(namedPage(document, 'ar')).toBeNull();
    document.head.innerHTML = '<link rel="alternate" hreflang="ar-SA" href="https://shop.test/ar/">';
    expect(namedPage(document, 'ar')).toBe('https://shop.test/ar/');
    expect(namedPage(document, 'en')).toBeNull();
    document.head.innerHTML = '';
    show('<a href="javascript:alert(1)" hreflang="ar">ع</a>');
    expect(namedPage(document, 'ar')).toBeNull();
  });
});
