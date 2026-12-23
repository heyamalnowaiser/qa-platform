import { describe, expect, it } from 'vitest';
import type { Driver, Evidence, PageSurvey, Step, StepObservation } from '@qa/core';
import { HealingDriver, pickSimilar, similarity } from './heal';

const survey = (buttons: string[], fields: PageSurvey['fields'] = []): PageSurvey => ({ url: '', title: '', buttons, links: [], fields, headings: [], messages: [], values: [], texts: [], issues: [] });

class FakeDriver implements Driver {
  readonly kind = 'in-page' as const;
  performed: string[] = [];
  constructor(
    private readonly screen: PageSurvey,
    private readonly names: string[],
  ) {}
  async reset(): Promise<void> {}
  async capture(): Promise<Evidence> {
    return { takenAt: 0, url: '', title: '', visibleText: '' };
  }
  async survey(): Promise<PageSurvey> {
    return this.screen;
  }
  async perform(step: Step): Promise<StepObservation> {
    if (step.kind !== 'click' && step.kind !== 'fill') return { status: 'check-failed', note: { code: 'text-not-seen', params: {} } };
    this.performed.push(step.target.name);
    return this.names.includes(step.target.name) ? { status: 'ok', note: { code: 'clicked', params: {} } } : { status: 'not-found', note: { code: 'clickable-not-found', params: {} } };
  }
}

const click = (name: string): Step => ({ id: 's1', kind: 'click', source: '', target: { name } });

describe('healing', () => {
  it('scores names by shared words, in English and Arabic', () => {
    expect(similarity('Apply', 'Apply coupon')).toBe(0.5);
    expect(similarity('إتمام الطلب', 'اتمام طلب')).toBe(1);
    expect(similarity('Apply', 'Checkout')).toBe(0);
  });

  it('never picks between two equally close names', () => {
    expect(pickSimilar('Apply', ['Apply coupon', 'Apply gift'])).toBeNull();
    expect(pickSimilar('Apply', ['Apply coupon', 'Checkout'])?.name).toBe('Apply coupon');
  });

  it('repairs a renamed button and reports the repair', async () => {
    const driver = new HealingDriver(new FakeDriver(survey(['Apply coupon', 'Checkout']), ['Apply coupon', 'Checkout']));
    const seen = await driver.perform(click('Apply'));
    expect(seen.status).toBe('ok');
    expect(seen.note).toEqual({ code: 'healed', params: { from: 'Apply', to: 'Apply coupon' } });
    expect(driver.heals).toEqual([{ stepId: 's1', kind: 'click', from: 'Apply', to: 'Apply coupon', reason: 'similar-name', confidence: 0.5 }]);
  });

  it('uses the submit button of the field that was just filled when the name is entirely new', async () => {
    const inner = new FakeDriver(survey(['Redeem', 'Checkout'], [{ name: 'Coupon code', secret: false, required: false, submit: 'Redeem' }]), ['Coupon code', 'Redeem', 'Checkout']);
    const driver = new HealingDriver(inner);
    await driver.perform({ id: 's1', kind: 'fill', source: '', target: { name: 'Coupon code' }, value: 'X' });
    const seen = await driver.perform({ ...click('Apply'), id: 's2' });
    expect(seen.status).toBe('ok');
    expect(driver.heals[0]).toMatchObject({ from: 'Apply', to: 'Redeem', reason: 'submit-of-field' });
  });

  it('uses the only form button on the screen when nothing was typed first', async () => {
    const oneForm = survey(['Enter', 'Help'], [{ name: 'Email', secret: false, required: true, submit: 'Enter' }, { name: 'Password', secret: true, required: true, submit: 'Enter' }]);
    const driver = new HealingDriver(new FakeDriver(oneForm, ['Enter', 'Help']));
    expect((await driver.perform(click('Log in'))).status).toBe('ok');
    expect(driver.heals[0]).toMatchObject({ from: 'Log in', to: 'Enter', reason: 'only-form-button' });
    // Two forms on one screen: nobody knows which button is meant, so nothing is repaired.
    const twoForms = survey(['Enter', 'Search'], [{ name: 'Email', secret: false, required: true, submit: 'Enter' }, { name: 'Query', secret: false, required: false, submit: 'Search' }]);
    const unsure = new HealingDriver(new FakeDriver(twoForms, ['Enter', 'Search']));
    expect((await unsure.perform(click('Log in'))).status).toBe('not-found');
  });

  it('leaves the step blocked when nothing trustworthy is found, and never touches a check', async () => {
    const driver = new HealingDriver(new FakeDriver(survey(['Checkout']), ['Checkout']));
    expect((await driver.perform(click('Pay with magic'))).status).toBe('not-found');
    const check = await driver.perform({ id: 's2', kind: 'expectVisible', source: '', text: 'Order placed' });
    expect(check.status).toBe('check-failed');
    expect(driver.heals).toEqual([]);
  });

  it('forgets repairs from an earlier attempt', async () => {
    const driver = new HealingDriver(new FakeDriver(survey(['Apply coupon']), ['Apply coupon']));
    await driver.perform(click('Apply'));
    await driver.reset('x');
    expect(driver.heals).toEqual([]);
  });
});
