// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { findVisibleText } from './dom';
import { DomDriver, type PageHost } from './driver';
import { PageFaults } from './faults';

const dom = { useLayout: false };
const host: PageHost = { hardLoad: async () => undefined, navigate: async () => undefined, document: () => document };
const driver = (): DomDriver => new DomDriver(host, { useLayout: false, confirmMs: 60, quietMs: 5, timeoutMs: 40, settleMs: 10, pollMs: 5 });

beforeEach(() => {
  document.body.innerHTML = '<main><button>Buy</button><form><label>Name <input></label></form><p hidden>Secret offer</p><p style="display: flex">Prices</p></main>';
});

describe('faults on a page', () => {
  it('a swallowed press never reaches the app, and the page still shows that something stirred', async () => {
    const heard = vi.fn();
    const button = document.querySelector('button')!;
    button.addEventListener('click', heard);
    const page = driver();
    await page.ignore();
    await page.perform({ id: 's1', kind: 'click', source: '', target: { name: 'Buy' } });
    expect(await page.heed()).toBe(true);
    expect(heard).not.toHaveBeenCalled();
    // Not a "silent" press: a check that holds now is a real "noticed nothing", not "could not tell".
    expect((await page.perform({ id: 's2', kind: 'expectVisible', source: '', text: 'Buy' })).status).toBe('ok');
    expect(document.documentElement.hasAttribute('data-qa-fault')).toBe(false);
    await page.perform({ id: 's3', kind: 'click', source: '', target: { name: 'Buy' } });
    expect(heard).toHaveBeenCalledTimes(1);
    // Nothing was pressed: nothing was swallowed, and the fault says so.
    await page.ignore();
    expect(await page.heed()).toBe(false);
  });

  it('swallowed typing is not heard either', async () => {
    const heard = vi.fn();
    const field = document.querySelector('input')!;
    for (const name of ['input', 'change']) field.addEventListener(name, heard);
    const page = driver();
    await page.ignore();
    await page.perform({ id: 's1', kind: 'fill', source: '', target: { name: 'Name' }, value: 'Sara' });
    expect(await page.heed()).toBe(true);
    expect(heard).not.toHaveBeenCalled();
  });

  it('a failed page shows only the error, also when the app draws more, and is put back exactly as it was', async () => {
    const before = document.body.innerHTML;
    const faults = new PageFaults(window as Window & typeof globalThis);
    faults.failPage();
    expect(findVisibleText(document, 'Prices', dom)).toBeNull();
    expect(findVisibleText(document, 'This page did not open', dom)).not.toBeNull();
    const late = document.createElement('div');
    late.textContent = 'Late message';
    document.body.append(late);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(findVisibleText(document, 'Late message', dom)).toBeNull();
    expect(faults.pageFailed()).toBe(true);
    late.remove();
    faults.mendPage();
    expect(faults.pageFailed()).toBe(false);
    expect(findVisibleText(document, 'Prices', dom)).not.toBeNull();
    expect(findVisibleText(document, 'Secret offer', dom)).toBeNull();
    expect(document.body.innerHTML.replaceAll(' style=""', '')).toBe(before);
    faults.remove();
  });

  it('notices when a page shook the error off', () => {
    const faults = new PageFaults(window as Window & typeof globalThis);
    faults.failPage();
    document.body.innerHTML = '<p>Fresh</p>';
    expect(faults.pageFailed()).toBe(false);
    faults.remove();
  });
});
