// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { runTest, type RunResult, type Step, type ValueSpec } from '@qa/core';
import { DomDriver } from './driver';

/** A test that adds an item and then checks a labelled value; `after` is what the app shows once the button was pressed. */
async function checked(after: string, label: string, expected: ValueSpec): Promise<RunResult> {
  const load = async (): Promise<void> => {
    document.body.innerHTML = '<h1>Shop</h1><button type="button">Add</button><div id="out"></div>';
    document.querySelector('button')?.addEventListener('click', () => ((document.querySelector('#out') as HTMLElement).innerHTML = after));
  };
  const driver = new DomDriver({ hardLoad: load, navigate: () => Promise.resolve(), document: () => document }, { useLayout: false, timeoutMs: 40, pollMs: 5, settleMs: 5, confirmMs: 60, quietMs: 5 });
  const steps: Step[] = [
    { id: 's1', kind: 'click', source: '', target: { name: 'Add' } },
    { id: 's2', kind: 'expectValue', source: '', label, expected },
  ];
  return runTest({ id: 't', title: 't', locale: 'en', appId: 'a', startPath: '', source: '', steps }, driver);
}
const last = (run: RunResult) => run.attempts.at(-1)?.steps.at(-1);
const row = (label: string, value: string): string => `<div><span>${label}</span><strong>${value}</strong></div>`;
const sar = (number: number): ValueSpec => ({ number, unit: 'SAR' });

describe('a labelled value the app does not show', () => {
  for (const [language, after, label] of [
    ['English', `<p>1 item added</p>${row('Delivery', 'Free')}`, 'Total'],
    ['Arabic', `<p>انضاف منتج</p>${row('التوصيل', 'مجاني')}`, 'المجموع'],
  ] as const) {
    it(`is a failed check with its evidence when neither the label nor the value is anywhere (${language})`, async () => {
      const run = await checked(after, label, sar(105));
      expect(run.verdict).toMatchObject({ result: 'failed', reason: 'check-failed', cause: 'product-bug', failedStepId: 's2', attempts: 2 });
      expect(run.verdict.expectations).toEqual([{ stepId: 's2', kind: 'expectValue', text: label, outcome: 'not-met', evidenceStepIds: ['s1', 's2'], attempt: 2 }]);
      expect(last(run)?.note).toEqual({ code: 'value-missing', params: { label, expected: '105 SAR' } });
    });
  }

  it('a word of the label in an ordinary sentence does not make it unclear', async () => {
    expect((await checked('<p>Your order was changed</p>', 'Order total', sar(105))).verdict.result).toBe('failed');
  });

  for (const [why, after, label, expected] of [
    ['the value stands under another name', row('Amount due', '105 SAR'), 'Total', sar(105)],
    ['the value stands there alone', '<p>105.00 SAR</p>', 'Total', sar(105)],
    ['the value stands there in Arabic digits', '<p>١٠٥ ريال</p>', 'المجموع', { number: 105, unit: 'ريال' }],
    ['a value with a similar name is there', row('Grand total', '90 SAR'), 'Total', sar(105)],
    ['a value with a similar name is there, in Arabic', row('المجموع الكلي', '٩٠ ريال'), 'المجموع', { number: 105 }],
    ['label and value stand in one text', '<p>Total to pay is 90 SAR</p>', 'Total', sar(105)],
    ['the text that is expected stands elsewhere', '<p>Shipped</p>', 'Status', { text: 'Shipped' }],
    ['part of the page cannot be read', '<iframe title="summary"></iframe>', 'Total', sar(105)],
    ['the page is still loading', '<div aria-busy="true">Please wait</div>', 'Total', sar(105)],
  ] as const) {
    it(`stays blocked, never failed or passed, when ${why}`, async () => {
      const run = await checked(after, label, expected);
      expect(run.verdict).toMatchObject({ result: 'blocked', reason: 'element-not-found' });
      expect(run.verdict.expectations[0]?.outcome).toBe('not-evaluated');
      // A page that says it is busy is waited for, twice.
    }, 20_000);
  }

  it('names what was seen instead when it is unclear', async () => {
    expect(last(await checked(row('Grand total', '90 SAR'), 'Total', sar(105)))?.note).toEqual({ code: 'label-unclear', params: { label: 'Total', seen: 'Grand total' } });
  });

  it('a control that is missing before the check is reached stays blocked', async () => {
    const run = await runTest(
      { id: 't', title: 't', locale: 'en', appId: 'a', startPath: '', source: '', steps: [{ id: 's1', kind: 'click', source: '', target: { name: 'Pay' } }, { id: 's2', kind: 'expectValue', source: '', label: 'Total', expected: sar(1) }] },
      new DomDriver({ hardLoad: async () => void (document.body.innerHTML = '<p>Empty</p>'), navigate: () => Promise.resolve(), document: () => document }, { useLayout: false, timeoutMs: 20, pollMs: 5 }),
    );
    expect(run.verdict).toMatchObject({ result: 'blocked', reason: 'element-not-found', failedStepId: 's1' });
  });
});
