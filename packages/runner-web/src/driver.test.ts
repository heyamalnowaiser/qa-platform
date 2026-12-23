// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { runTest, type Step, type TestCase } from '@qa/core';
import { accessibleName, findClickable, findField, findVisibleText, snapshotHtml } from './dom';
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

describe('snapshotHtml', () => {
  it('drops inline handlers', () => {
    document.body.innerHTML = '<button onclick="alert(1)">Go</button>';
    expect(snapshotHtml(document)).not.toContain('onclick');
  });
});
