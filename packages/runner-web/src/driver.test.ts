// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { runTest, type Step, type TestCase } from '@qa/core';
import { accessibleName, describeElement, findClickable, findField, findVisibleText, labelledText, namedByStyle, snapshotHtml, surveyDocument } from './dom';
import { DomDriver, type PageHost } from './driver';

const PAGE = `
  <nav><a href="#/cart">Cart (2)</a></nav>
  <form>
    <label>Email <input type="email" name="email"></label>
    <label for="pw">Password</label><input id="pw" type="password">
    <input type="text" placeholder="Search products">
    <button type="submit">Log in</button>
  </form>
  <button aria-label="Add to cart: Coffee">Add to cart</button>
  <button aria-label="Add to cart: Dates">Add to cart</button>
  <button>Remove</button><button>Remove</button>
  <p id="status" hidden>Saved</p>
  <p style="display:none">Ghost text</p>
  <div><span>Total</span> <strong>105 SAR</strong></div>
  <script>window.leak = 1</script>
`;

const dom = { useLayout: false };

function host(): PageHost & { loads: string[] } {
  return {
    loads: [],
    async hardLoad(path) {
      this.loads.push(`hard:${path}`);
      document.body.innerHTML = PAGE;
    },
    async navigate(path) {
      this.loads.push(`nav:${path}`);
    },
    document: () => document,
  };
}

beforeEach(() => {
  document.body.innerHTML = PAGE;
});

describe('finding elements by meaning', () => {
  it('computes accessible names from aria-label, labels, placeholder and text', () => {
    expect(accessibleName(document.querySelector('[type=email]')!)).toBe('Email');
    expect(accessibleName(document.querySelector('#pw')!)).toBe('Password');
    expect(accessibleName(document.querySelector('[aria-label]')!)).toBe('Add to cart: Coffee');
  });

  it('prefers an exact name, then case-insensitive, then contains', () => {
    expect(findClickable(document, 'Log in', dom)?.locator).toEqual({ strategy: 'role', role: 'button', name: 'Log in', exact: true });
    expect(findClickable(document, 'log in', dom)?.locator).toMatchObject({ name: 'Log in' });
    expect(findClickable(document, 'cart', dom)?.locator).toEqual({ strategy: 'role', role: 'link', name: 'Cart (2)', exact: true });
    expect(findClickable(document, 'Add to cart: Dates', dom)?.locator).toMatchObject({ name: 'Add to cart: Dates' });
    expect(findClickable(document, 'Nope', dom)).toBeNull();
  });

  it('records which twin was used when names repeat', () => {
    expect(findClickable(document, 'Remove', dom)?.locator).toEqual({ strategy: 'role', role: 'button', name: 'Remove', exact: true, nth: 0 });
  });

  it('finds fields by label first, then placeholder', () => {
    expect(findField(document, 'Email', dom)?.locator).toEqual({ strategy: 'label', label: 'Email', exact: true });
    expect(findField(document, 'password', dom)?.locator).toEqual({ strategy: 'label', label: 'Password', exact: true });
    expect(findField(document, 'Search', dom)?.locator).toEqual({ strategy: 'placeholder', text: 'Search products', exact: true });
  });

  it('only sees text that is visible', () => {
    expect(findVisibleText(document, '105 sar', dom)?.tagName).toBe('STRONG');
    expect(findVisibleText(document, 'Total 105 SAR', dom)?.tagName).toBe('DIV');
    expect(findVisibleText(document, 'Saved', dom)).toBeNull();
    expect(findVisibleText(document, 'Ghost text', dom)).toBeNull();
    expect(findVisibleText(document, 'window.leak', dom)).toBeNull();
  });
});

describe('DomDriver', () => {
  const driver = (): DomDriver => new DomDriver(host(), { useLayout: false, timeoutMs: 120, pollMs: 10, settleMs: 10 });

  it('fills fields, fires events and masks secrets in notes and snapshots', async () => {
    const d = driver();
    let inputs = 0;
    document.querySelector('#pw')!.addEventListener('input', () => inputs++);
    const filled = await d.perform({ id: 's1', kind: 'fill', source: '', target: { name: 'Password' }, value: 'hunter2-demo' });
    expect(filled).toMatchObject({ status: 'ok', note: { code: 'filled-secret', params: { name: 'Password' } } });
    expect(JSON.stringify(filled)).not.toContain('hunter2-demo');
    expect(inputs).toBe(1);
    expect((document.querySelector('#pw') as HTMLInputElement).value).toBe('hunter2-demo');
    await d.perform({ id: 's2', kind: 'fill', source: '', target: { name: 'Email' }, value: 'a@b.test' });
    const evidence = await d.capture();
    expect(evidence.html).toContain('a@b.test');
    expect(evidence.html).not.toContain('hunter2-demo');
    expect(evidence.html).not.toContain('<script');
    expect(evidence.visibleText).not.toContain('window.leak');
  });

  it('waits for an element that appears late', async () => {
    const d = driver();
    setTimeout(() => document.body.insertAdjacentHTML('beforeend', '<p>Order placed</p>'), 40);
    expect(await d.perform({ id: 's1', kind: 'expectVisible', source: '', text: 'Order placed' })).toMatchObject({ status: 'ok' });
  });

  it('reports a failed check, a missing element and an unexpected text distinctly', async () => {
    const d = driver();
    expect(await d.perform({ id: 'a', kind: 'expectVisible', source: '', text: 'Saved' })).toMatchObject({ status: 'check-failed', note: { code: 'text-not-seen' } });
    expect(await d.perform({ id: 'b', kind: 'click', source: '', target: { name: 'Pay now' } })).toMatchObject({ status: 'not-found' });
    expect(await d.perform({ id: 'c', kind: 'expectHidden', source: '', text: 'Total' })).toMatchObject({ status: 'check-failed', note: { code: 'text-seen-unexpectedly' } });
    expect(await d.perform({ id: 'd', kind: 'expectHidden', source: '', text: 'Saved' })).toMatchObject({ status: 'ok' });
  });

  it('runs a whole test through the shared runner with a hard reload per attempt', async () => {
    const h = host();
    const d = new DomDriver(h, { useLayout: false, timeoutMs: 60, pollMs: 10, settleMs: 10 });
    document.body.addEventListener('click', (event) => {
      if ((event.target as HTMLElement).textContent === 'Log in') document.body.insertAdjacentHTML('beforeend', '<p>Welcome</p>');
    });
    const steps: Step[] = [
      { id: 's1', kind: 'fill', source: '', target: { name: 'Email' }, value: 'a@b.test' },
      { id: 's2', kind: 'click', source: '', target: { name: 'Log in' } },
      { id: 's3', kind: 'expectVisible', source: '', text: 'Welcome' },
      { id: 's4', kind: 'expectVisible', source: '', text: 'Goodbye' },
    ];
    const test: TestCase = { id: 't', title: 't', locale: 'en', appId: 'a', startPath: 'start', source: '', steps };
    const run = await runTest(test, d);
    expect(h.loads).toEqual(['hard:start', 'hard:start']);
    expect(run.verdict).toMatchObject({ result: 'failed', cause: 'product-bug', failedStepId: 's4', attempts: 2 });
    expect(run.verdict.expectations.map((e) => e.outcome)).toEqual(['met', 'not-met']);
    expect(run.attempts[0]?.steps[1]?.locator).toEqual({ strategy: 'role', role: 'button', name: 'Log in', exact: true });
  });
});

/**
 * The reported risk: an app that reacts later than a short pause could wrongly pass.
 * The page below answers a click only after `delay` ms. Before the fix the driver
 * waited 250 ms, saw nothing, and then checked the screen from before the click.
 */
describe('a check is never passed on the screen from before the click', () => {
  const click = (name: string): Step => ({ id: 'c', kind: 'click', source: '', target: { name } });
  const later = (name: string, delay: number, react: () => void): void => {
    const button = [...document.querySelectorAll('button')].find((b) => (b.getAttribute('aria-label') ?? b.textContent) === name);
    button?.addEventListener('click', () => setTimeout(react, delay));
  };
  const slow = (): DomDriver => new DomDriver(host(), { useLayout: false, timeoutMs: 300, pollMs: 10, settleMs: 100 });

  for (const delay of [500, 1000, 3000]) {
    it(`a message that arrives ${delay} ms after the click fails "is not visible"`, { timeout: 15_000 }, async () => {
      const d = slow();
      later('Add to cart: Coffee', delay, () => document.body.insertAdjacentHTML('beforeend', '<p>Added to cart</p>'));
      expect(await d.perform(click('Add to cart: Coffee'))).toMatchObject({ status: 'ok' });
      expect(await d.perform({ id: 'h', kind: 'expectHidden', source: '', text: 'Added to cart' })).toMatchObject({ status: 'check-failed', note: { code: 'text-seen-unexpectedly' } });
    });

    it(`a value that was already true and changes ${delay} ms after the click is not passed`, { timeout: 15_000 }, async () => {
      const d = slow();
      later('Remove', delay, () => {
        const strong = document.querySelector('strong');
        if (strong) strong.textContent = '60 SAR';
      });
      // "Total 105 SAR" is on the screen before the click. The click changes it, late.
      expect(await d.perform(click('Remove'))).toMatchObject({ status: 'ok' });
      expect(await d.perform({ id: 'v', kind: 'expectValue', source: '', label: 'Total', expected: { number: 105, unit: 'SAR' } })).toMatchObject({ status: 'check-failed', note: { code: 'value-mismatch', params: { actual: '60 SAR' } } });
      expect(await d.perform({ id: 'w', kind: 'expectValue', source: '', label: 'Total', expected: { number: 60, unit: 'SAR' } })).toMatchObject({ status: 'ok' });
    });

    it(`a message that arrives ${delay} ms after the click passes "is visible"`, { timeout: 15_000 }, async () => {
      const d = slow();
      later('Add to cart: Coffee', delay, () => document.body.insertAdjacentHTML('beforeend', '<p>Added to cart</p>'));
      await d.perform(click('Add to cart: Coffee'));
      expect(await d.perform({ id: 's', kind: 'expectVisible', source: '', text: 'Added to cart' })).toMatchObject({ status: 'ok' });
    });
  }

  it('a check that holds after a click the app never reacted to is unconfirmed, and the verdict is inconclusive', async () => {
    const d = new DomDriver(host(), { useLayout: false, timeoutMs: 60, pollMs: 10, settleMs: 10, confirmMs: 200 });
    // "Remove" does nothing here. "Total 105 SAR" was already on the screen.
    const steps: Step[] = [click('Remove'), { id: 'v', kind: 'expectValue', source: '', label: 'Total', expected: { number: 105, unit: 'SAR' } }];
    const test: TestCase = { id: 't', title: 't', locale: 'en', appId: 'a', startPath: 'start', source: '', steps };
    const run = await runTest(test, d);
    expect(run.attempts[0]?.steps[1]).toMatchObject({ status: 'unconfirmed', note: { code: 'check-unconfirmed' } });
    expect(run.verdict).toMatchObject({ result: 'inconclusive', reason: 'check-unconfirmed', cause: null, failedStepId: 'v', attempts: 2 });
    expect(run.verdict.expectations.map((e) => e.outcome)).toEqual(['not-evaluated']);
  });

  it('a check that fails after a silent click still fails, and "not visible" is unconfirmed too', async () => {
    const d = new DomDriver(host(), { useLayout: false, timeoutMs: 60, pollMs: 10, settleMs: 10, confirmMs: 200 });
    await d.perform(click('Remove'));
    expect(await d.perform({ id: 'a', kind: 'expectVisible', source: '', text: 'Order placed' })).toMatchObject({ status: 'check-failed' });
    expect(await d.perform({ id: 'b', kind: 'expectHidden', source: '', text: 'Order placed' })).toMatchObject({ status: 'unconfirmed' });
    expect(await d.perform({ id: 'c2', kind: 'expectVisible', source: '', text: 'Total' })).toMatchObject({ status: 'unconfirmed' });
  });

  it('what the page does by itself, like a clock, is no answer to a click', async () => {
    const d = new DomDriver(host(), { useLayout: false, timeoutMs: 60, pollMs: 10, settleMs: 10, confirmMs: 700 });
    await d.reset('start');
    document.body.insertAdjacentHTML('beforeend', '<p id="clock">0</p>');
    const clock = document.querySelector('#clock')!;
    const ticking = setInterval(() => (clock.textContent = String(Number(clock.textContent) + 1)), 100);
    try {
      await new Promise((done) => setTimeout(done, 250));
      await d.perform(click('Remove'));
      expect(await d.perform({ id: 'a', kind: 'expectVisible', source: '', text: 'Total' })).toMatchObject({ status: 'unconfirmed' });
      // The same page with a button that does answer.
      [...document.querySelectorAll('button')].find((b) => b.textContent === 'Remove')?.addEventListener('click', () => setTimeout(() => document.body.insertAdjacentHTML('beforeend', '<p>Removed</p>'), 150));
      await d.perform(click('Remove'));
      expect(await d.perform({ id: 'b', kind: 'expectVisible', source: '', text: 'Total' })).toMatchObject({ status: 'ok' });
    } finally {
      clearInterval(ticking);
    }
  });

  it('time in which the whole computer was held up does not make a click silent', async () => {
    const d = new DomDriver(host(), { useLayout: false, timeoutMs: 60, pollMs: 10, settleMs: 10, confirmMs: 300 });
    await d.reset('start');
    [...document.querySelectorAll('button')].find((b) => b.textContent === 'Remove')?.addEventListener('click', () => {
      setTimeout(() => {
        const free = Date.now() + 600;
        while (Date.now() < free);
      }, 30);
      setTimeout(() => document.body.insertAdjacentHTML('beforeend', '<p>Removed</p>'), 200);
    });
    await d.perform(click('Remove'));
    expect(await d.perform({ id: 'a', kind: 'expectVisible', source: '', text: 'Total' })).toMatchObject({ status: 'ok' });
  });

  it('a missing text proves nothing on an empty page', async () => {
    const d = new DomDriver(host(), { useLayout: false, timeoutMs: 60, pollMs: 10, settleMs: 10 });
    await d.reset('start');
    const hidden: Step = { id: 'h', kind: 'expectHidden', source: '', text: 'Payment failed' };
    expect(await d.perform(hidden)).toMatchObject({ status: 'ok' });
    document.body.innerHTML = '<div id="root"></div>';
    expect(await d.perform(hidden)).toMatchObject({ status: 'unconfirmed', note: { code: 'page-blank' } });
  });

  it('a reaction, even a synchronous one, confirms the checks after it; a new start clears a silent click', async () => {
    const h = host();
    const d = new DomDriver(h, { useLayout: false, timeoutMs: 60, pollMs: 10, settleMs: 10, confirmMs: 200 });
    await d.perform(click('Remove'));
    expect(await d.perform({ id: 'a', kind: 'expectVisible', source: '', text: 'Total' })).toMatchObject({ status: 'unconfirmed' });
    [...document.querySelectorAll('button')].find((b) => b.textContent === 'Log in')?.addEventListener('click', (event) => {
      event.preventDefault();
      document.body.insertAdjacentHTML('beforeend', '<p>Welcome</p>');
    });
    await d.perform(click('Log in'));
    expect(await d.perform({ id: 'b', kind: 'expectVisible', source: '', text: 'Total' })).toMatchObject({ status: 'ok' });
    await d.perform(click('Remove'));
    await d.reset('start');
    expect(await d.perform({ id: 'c2', kind: 'expectVisible', source: '', text: 'Total' })).toMatchObject({ status: 'ok' });
  });

  it('waits while the app marks itself busy, even though it changed the page at once', async () => {
    const d = new DomDriver(host(), { useLayout: false, timeoutMs: 60, pollMs: 10, settleMs: 10 });
    const button = [...document.querySelectorAll('button')].find((b) => b.getAttribute('aria-label') === 'Add to cart: Dates');
    button?.addEventListener('click', () => {
      document.body.setAttribute('aria-busy', 'true');
      setTimeout(() => {
        document.body.insertAdjacentHTML('beforeend', '<p>Added to cart</p>');
        document.body.removeAttribute('aria-busy');
      }, 700);
    });
    await d.perform(click('Add to cart: Dates'));
    document.body.removeAttribute('aria-busy');
    expect(await d.perform({ id: 'h', kind: 'expectHidden', source: '', text: 'Added to cart' })).toMatchObject({ status: 'check-failed' });
  });
});

describe('snapshotHtml', () => {
  it('drops inline handlers', () => {
    document.body.innerHTML = '<button onclick="alert(1)">Go</button>';
    expect(snapshotHtml(document)).not.toContain('onclick');
  });
});

describe('the name of a control that holds no text of its own', () => {
  it('a link is named by the description of the picture inside it', () => {
    document.body.innerHTML = '<a href="/book/1"><img src="a.jpg" alt="A Light in the Attic" class="thumbnail"></a><a href="/"><img src="icon.png" alt="" aria-hidden="true"><span><img src="word.svg" alt="Wikipedia"></span></a>';
    const survey = surveyDocument(document, dom);
    expect(survey.links).toEqual(['A Light in the Attic', 'Wikipedia']);
    expect(survey.issues.filter((issue) => issue.code === 'unnamed-control')).toEqual([]);
  });

  it('a button is named by a label on what it holds', () => {
    document.body.innerHTML = '<button><svg aria-label="Close"></svg></button><button><span aria-label="Next page" class="arrow"></span></button>';
    const survey = surveyDocument(document, dom);
    expect(survey.buttons).toEqual(['Close', 'Next page']);
    expect(survey.issues.filter((issue) => issue.code === 'unnamed-control')).toEqual([]);
  });

  it('is still nameless when the picture says nothing and nothing else does', () => {
    document.body.innerHTML = '<a href="/x"><img src="a.jpg" alt=""></a><a href="/y"><img src="b.jpg"></a><button><i class="fa fa-cog"></i></button>';
    expect(surveyDocument(document, dom).issues.filter((issue) => issue.code === 'unnamed-control')).toHaveLength(3);
  });

  it('text still comes first, and a tooltip last, as before', () => {
    document.body.innerHTML = '<a href="/x"><img src="cart.png" alt="cart"> Buy</a><a href="/y" title="Tooltip"><img src="c.png" alt="Picture"></a><a href="/z" title="Only a tooltip"><i></i></a>';
    expect(surveyDocument(document, dom).links).toEqual(['Buy', 'Picture', 'Only a tooltip']);
    expect(accessibleName(document.querySelector('a') as Element)).toBe('Buy');
  });

  it('knows when the style sheet draws the text of a control, such as a numbered source link', () => {
    document.body.innerHTML = '<a href="http://example.org/" class="autonumber"></a><a href="/home" class="icon"></a>';
    const numbered = document.querySelector('a.autonumber') as Element;
    const icon = document.querySelector('a.icon') as Element;
    const real = window.getComputedStyle.bind(window);
    const spy = vi.spyOn(window, 'getComputedStyle').mockImplementation((el: Element, pseudo?: string | null) => {
      if (!pseudo) return real(el);
      // What a real browser answers: the numbered link is drawn as "[1]" by a counter; the icon is one private-use glyph.
      const content = pseudo === '::after' && el === numbered ? '"[" counter(mw-numbered-ext-link) "]"' : pseudo === '::before' && el === icon ? '"\uf015"' : 'none';
      return { content } as CSSStyleDeclaration;
    });
    expect(namedByStyle(numbered)).toBe(true);
    expect(namedByStyle(icon)).toBe(false);
    spy.mockRestore();
  });
});

describe('saying which element a problem is about', () => {
  it('describes a link with no name by where it leads and what it holds', () => {
    document.body.innerHTML = '<a href="/catalogue/a-light_1000/index.html?token=abc123abc123abc123"><img src="/media/cache/2c/da/light.jpg" class="thumbnail"></a><a href="/next" class="arrow"><i class="icon-chevron"></i></a>';
    const issues = surveyDocument(document, dom).issues.filter((issue) => issue.code === 'unnamed-control');
    // The old one-letter detail stays as it was, for everything that already reads it.
    expect(issues.map((issue) => issue.detail)).toEqual(['a', 'a']);
    expect(issues[0]?.element).toBe('<a href="/catalogue/a-light_1000/index.html"> holding <img src=".../light.jpg" class="thumbnail"> with no alt text');
    expect(issues[1]?.element).toBe('<a href="/next" class="arrow"> holding <i class="icon-chevron"> and no text');
  });

  it('describes a field with no label, and a picture with no description', () => {
    document.body.innerHTML = '<input type="text" name="q" id="search"><img src="https://cdn.example/a/b/logo.png?v=3">';
    const issues = surveyDocument(document, dom).issues;
    expect(issues.find((issue) => issue.code === 'unlabelled-field')?.element).toBe('<input type="text" id="search" name="q">');
    expect(issues.find((issue) => issue.code === 'image-without-alt')?.element).toBe('<img src=".../logo.png">');
  });

  it('names a label whose number is missing, only when its neighbours have theirs', () => {
    const missing = (rows: string[][]): string[] => {
      document.body.innerHTML = `<dl>${rows.map(([label, value]) => `<div><dt>${label ?? ''}</dt><dd>${value ?? ''}</dd></div>`).join('')}</dl>`;
      return surveyDocument(document, dom).issues.filter((issue) => issue.code === 'empty-value').map((issue) => issue.detail);
    };
    expect(missing([['Price', '10 SAR'], ['Tax', '2 SAR'], ['Total', '']])).toEqual(['Total']);
    expect(missing([['Price', '10 SAR'], ['Tax', '2 SAR'], ['Total', '12 SAR']])).toEqual([]);
    // One number beside it is no pattern, and two empty ones are a page that has not filled them in.
    expect(missing([['Price', '10 SAR'], ['Note', '']])).toEqual([]);
    expect(missing([['Price', '10 SAR'], ['Tax', '2 SAR'], ['Coupon', ''], ['Total', '']])).toEqual([]);
  });

  it('never carries a typed value or a long attribute', () => {
    document.body.innerHTML = `<input type="password" value="hunter2-secret" class="${'x'.repeat(300)}">`;
    const text = describeElement(document.querySelector('input') as Element);
    expect(text).not.toContain('hunter2');
    expect(text.length).toBeLessThanOrEqual(200);
  });
});

describe('what is on the screen right now', () => {
  it('answers by the same rule as a visible-check, without waiting', async () => {
    const driver = new DomDriver(host(), { ...dom, timeoutMs: 5000 });
    expect(await driver.seesNow('Cart (2)')).toBe(true);
    expect(await driver.seesNow('cart')).toBe(true);
    const started = Date.now();
    expect(await driver.seesNow('Welcome back')).toBe(false);
    expect(await driver.seesNow('Ghost text')).toBe(false);
    expect(Date.now() - started).toBeLessThan(500);
  });
});

describe('names and values as a person reads them', () => {
  const perform = async (html: string, step: Record<string, unknown>) => {
    document.body.innerHTML = html;
    return new DomDriver({ ...host(), hardLoad: async () => undefined }, { useLayout: false, timeoutMs: 100, confirmMs: 100, quietMs: 20 }).perform({ id: 'a', source: '', ...step } as Step);
  };

  it('hidden words and pictures are not in the way of a name', () => {
    document.body.innerHTML = '<button>Log in<span hidden>Please wait</span></button><button><img alt="cart" src="x">Buy</button><button><div>Add</div><div>to cart</div></button>';
    expect(findClickable(document, 'Log in', dom)?.element.textContent).toContain('Log in');
    // The replay script looks it up by the whole spoken name.
    expect(findClickable(document, 'Buy', dom)?.locator).toMatchObject({ strategy: 'role', name: 'cartBuy' });
    expect(findClickable(document, 'Add to cart', dom)?.locator).toMatchObject({ name: 'Add to cart' });
  });

  it('a list inside its label is named by the label, not by its choices', () => {
    document.body.innerHTML = '<label>City <select><option>Riyadh</option><option>Jeddah</option></select></label><span id="n">Phone</span><input aria-labelledby="n">';
    expect(findField(document, 'City', dom)?.locator).toEqual({ strategy: 'role', role: 'combobox', name: 'City', exact: true });
    expect(findField(document, 'Phone', dom)?.locator).toEqual({ strategy: 'label', label: 'Phone', exact: true });
    expect(surveyDocument(document, dom).fields.map((field) => field.name)).toEqual(['City', 'Phone']);
  });

  it('chooses by what the list says, and never empties a list it cannot fill', async () => {
    const list = '<label for="c">City</label><select id="c"><option value="r">Riyadh</option><option value="j">Jeddah</option></select>';
    expect((await perform(list, { kind: 'fill', target: { name: 'City' }, value: 'Jeddah' })).status).toBe('ok');
    expect(document.querySelector('select')?.value).toBe('j');
    const none = await perform(list, { kind: 'fill', target: { name: 'City' }, value: 'Paris' });
    expect(none).toMatchObject({ status: 'not-found', note: { code: 'choice-not-found', params: { name: 'City', value: 'Paris' } } });
    expect(document.querySelector('select')?.value).toBe('r');
    const secret = await perform(list, { kind: 'fill', target: { name: 'City' }, value: 'Paris', secret: 'ask' });
    expect(JSON.stringify(secret)).not.toContain('Paris');
  });

  it('presses the drawn box of a checkbox that is not shown, and a tick is an answer', async () => {
    const box = '<input id="b" type="checkbox" style="display:none"><label for="b">I agree</label>';
    expect(await perform(box, { kind: 'click', target: { name: 'I agree' } })).toMatchObject({ status: 'ok', locator: { strategy: 'label', label: 'I agree' } });
    expect(document.querySelector('input')?.checked).toBe(true);
    const off = await perform(box.replace('type=', 'disabled type='), { kind: 'click', target: { name: 'I agree' } });
    expect(off.note.code).toBe('clickable-disabled');
  });

  it('takes the value from the row, the column or the list of its label', () => {
    const value = (html: string): string | null => {
      document.body.innerHTML = html;
      return labelledText(document, 'Total', dom);
    };
    expect(value('<table><tbody><tr><td>Total</td><td>2</td><td>105 SAR</td></tr></tbody></table>')).toBe('Total 105 SAR');
    expect(value('<table><thead><tr><th>Item</th><th>Total</th></tr></thead><tbody><tr><td>Tea</td><td>105</td></tr></tbody></table>')).toBe('Total 105');
    // Two rows under one heading: nobody can say which is meant.
    expect(value('<table><thead><tr><th>Item</th><th>Total</th></tr></thead><tbody><tr><td>Tea</td><td>105</td></tr><tr><td>Milk</td><td>90</td></tr></tbody></table>')).toBeNull();
    expect(value('<dl><dt>Total</dt><dd>90</dd><dt>Tax</dt><dd>15</dd></dl>')).toBe('Total 90');
    // A value that is there and hidden belongs to the label: what stands further away is not taken for it.
    expect(value('<section><p><span>Total</span><span hidden>105</span></p><p>Tax 90</p></section>')).toBe('Total');
  });

  it('reads what stands apart as apart', () => {
    document.body.innerHTML = '<h2>Welcome<br>Sara</h2><table><tr><td>3</td><td>0</td></tr></table>';
    expect(findVisibleText(document, 'Welcome Sara', dom)?.tagName).toBe('H2');
    expect(findVisibleText(document, '30', dom)).toBeNull();
  });
});
