// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { DomDriver } from './driver';
import { browserAsks, cameLate, linkTo, namelessOnScreen, sameAddress } from './persona';

const DOM = { useLayout: false };
const show = (html: string): void => void (document.body.innerHTML = html);

describe('what a personality needs to know about a page', () => {
  it('one page is one page however its address is written, and another is another', () => {
    expect(sameAddress('http://a/x/', 'http://a/x/index.html#/')).toBe(true);
    for (const other of ['http://b/x/', 'http://a/y/', 'http://a/x/?q=1', 'http://a/x/#/cart', 'nonsense']) expect(sameAddress('http://a/x/', other)).toBe(false);
  });
  it('a link counts only when it can be seen', () => {
    show('<a href="#/cart" hidden>Cart</a>');
    const cart = new URL('#/cart', document.baseURI).href;
    expect(linkTo(document, cart, DOM)).toBeNull();
    show('<a href="#/cart">Cart</a>');
    expect(linkTo(document, cart, DOM)?.textContent).toBe('Cart');
  });
  it('a field without words on the screen is named as such, and anything doubtful is not', () => {
    const field = (html: string) => (show(html), namelessOnScreen(document, 'fill', 'Phone', DOM));
    expect(field('<h1>Order</h1><table><tr><td>Tea</td></tr></table><div><input aria-label="Phone"><button>Go</button></div><p>Total 5</p>')).toBe('no-label');
    expect(field('<div><input aria-label="Phone"><label hidden>Phone</label></div>')).toBe('no-label');
    for (const fine of ['<label>Phone <input></label>', '<input aria-label="Phone" placeholder="05...">', '<div><span>Phone</span><input aria-label="Phone"></div>', '<table><tr><td>Phone</td><td><input aria-label="Phone"></td></tr></table>', '<p>Phone</p><div><input aria-label="Phone"></div>']) expect(field(fine), fine).toBeNull();
  });
  it('a button without words is named as such: an icon is not a word', () => {
    const button = (html: string) => (show(html), namelessOnScreen(document, 'click', 'Delete', DOM));
    expect(button('<button aria-label="Delete">✕</button>')).toBe('no-words');
    expect(button('<button aria-label="Delete"><svg></svg></button>')).toBe('no-words');
    expect(button('<button>Delete</button>')).toBeNull();
    expect(button('<button aria-label="Delete"><span>Remove</span></button>')).toBeNull();
  });
  it('the browser asks for what is missing by itself only when the form lets it', () => {
    show('<form><input required><button>Send</button><button type="button">Help</button></form>');
    const [send, help] = [...document.querySelectorAll('button')] as unknown as [HTMLElement, HTMLElement];
    expect([browserAsks(send), browserAsks(help)]).toEqual([true, false]);
    (document.querySelector('form') as HTMLFormElement).noValidate = true;
    expect(browserAsks(send)).toBe(false);
  });
});

describe('presses', () => {
  const driver = (): DomDriver => new DomDriver({ hardLoad: async () => undefined, navigate: async () => undefined, document: () => document }, { useLayout: false, timeoutMs: 200, pollMs: 5, settleMs: 5, confirmMs: 60, quietMs: 5, doubleMs: 5 });
  const press = { id: 's1', kind: 'click' as const, source: '', target: { name: 'Buy' } };
  it('twice is two presses, unless the app took the button away or switched it off', async () => {
    for (const [after, presses] of [['', 2], ['off', 1], ['gone', 1]] as const) {
      show('<button>Buy</button><div id="out"></div>');
      let count = 0;
      const button = document.querySelector('button') as HTMLButtonElement;
      button.addEventListener('click', () => {
        count++;
        if (after === 'off') button.disabled = true;
        if (after === 'gone') button.remove();
      });
      const seen = await driver().press(press, 'twice');
      expect([seen.status, count, seen.late ?? false]).toEqual(['ok', presses, false]);
    }
  });
  it('a second press that came after the answer, because this computer was slow, is no quick double press', async () => {
    show('<button>Buy</button><div id="out"></div>');
    const button = document.querySelector('button') as HTMLButtonElement;
    let count = 0;
    button.addEventListener('click', () => {
      count++;
      setTimeout(() => button.remove(), 10);
      // The computer is busy for a while: the answer is there before the second press can be.
      for (const end = Date.now() + 150; Date.now() < end; );
    });
    const seen = await driver().press(press, 'twice');
    expect([seen.status, count, seen.late]).toEqual(['ok', 1, true]);
    expect([cameLate(100, false), cameLate(130, false), cameLate(130, true), cameLate(401, true)]).toEqual([false, true, false, true]);
  });
  it('a page that does not move at all is noticed', async () => {
    show('<button>Buy</button><div id="out"></div>');
    expect((await driver().press(press, 'once')).reacted).toBe(false);
    document.querySelector('button')?.addEventListener('click', () => ((document.querySelector('#out') as HTMLElement).textContent = 'Bought'));
    expect((await driver().press(press, 'once')).reacted).toBe(true);
  });
});
