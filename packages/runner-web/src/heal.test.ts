import { describe, expect, it } from 'vitest';
import type { Driver, Evidence, PageSurvey, Step, StepObservation } from '@qa/core';
import { chooseControl, HealingDriver, similarity } from './heal';
import { sameControl, sameField } from './meaning';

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

  it('knows the same control by meaning, and a different one that only looks alike', () => {
    for (const [wanted, name] of [['Log in', 'Sign in'], ['Delete note', 'Remove note'], ['Cart', 'View basket'], ['حذف', 'إزالة'], ['دخول', 'تسجيل الدخول'], ['السلة', 'عرض سلة المشتريات']] as const) expect(sameControl(wanted, name), `${wanted} > ${name}`).toBe('same');
    for (const [wanted, name] of [['Log in', 'Log out'], ['Log in', 'Sign up'], ['Delete', 'Delete account'], ['Orders', 'Delete orders'], ['Plan 1', 'Plan 2'], ['Apply', 'Checkout'], ['دخول', 'خروج'], ['حفظ', 'حذف'], ['حذف', 'حذف الحساب'], ['Pay', 'Continue']] as const) expect(sameControl(wanted, name), `${wanted} > ${name}`).toBe('different');
    expect(sameField('Password', 'New password')).toBe(false);
    expect(sameField('كلمة المرور', 'كلمة المرور الجديدة')).toBe(false);
    expect(sameField('Email', 'Email (required)')).toBe(true);
  });

  it('never picks between two controls that could both be meant', () => {
    expect(chooseControl('Delete note', survey(['Remove note', 'Erase note', 'Delete the note']), null)).toBeNull();
    expect(chooseControl('Apply', survey(['Redeem', 'Apply gift']), null)).toBeNull();
    expect(chooseControl('Apply', survey(['Redeem', 'Checkout']), null)).toMatchObject({ name: 'Redeem', reason: 'same-meaning' });
  });

  it('a name with a thing added is only used when it is the button of the field just filled', async () => {
    const screen = survey(['Apply coupon', 'Checkout'], [{ name: 'Coupon code', secret: false, required: false, submit: 'Apply coupon' }]);
    const unsure = new HealingDriver(new FakeDriver(screen, ['Coupon code', 'Apply coupon', 'Checkout']));
    expect((await unsure.perform(click('Apply'))).status).toBe('not-found');
    expect(unsure.heals).toEqual([]);
    expect(unsure.stops).toEqual([{ stepId: 's1', kind: 'click', name: 'Apply', candidates: ['Apply coupon', 'Checkout'] }]);
    const driver = new HealingDriver(new FakeDriver(screen, ['Coupon code', 'Apply coupon', 'Checkout']));
    await driver.perform({ id: 's0', kind: 'fill', source: '', target: { name: 'Coupon code' }, value: 'X' });
    const seen = await driver.perform(click('Apply'));
    expect(seen).toMatchObject({ status: 'ok', note: { code: 'healed', params: { from: 'Apply', to: 'Apply coupon' } } });
    expect(driver.heals).toEqual([{ stepId: 's1', kind: 'click', from: 'Apply', to: 'Apply coupon', reason: 'submit-of-field', confidence: 0.7 }]);
  });

  it('uses the submit button of the field that was just filled when its new name means the same', async () => {
    const inner = new FakeDriver(survey(['Redeem', 'Checkout'], [{ name: 'Coupon code', secret: false, required: false, submit: 'Redeem' }]), ['Coupon code', 'Redeem', 'Checkout']);
    const driver = new HealingDriver(inner);
    await driver.perform({ id: 's1', kind: 'fill', source: '', target: { name: 'Coupon code' }, value: 'X' });
    const seen = await driver.perform({ ...click('Apply'), id: 's2' });
    expect(seen.status).toBe('ok');
    expect(driver.heals[0]).toMatchObject({ from: 'Apply', to: 'Redeem', reason: 'same-meaning' });
  });

  it('being the only button of a form is no reason to press it', async () => {
    const oneForm = survey(['Subscribe', 'Help'], [{ name: 'Email', secret: false, required: true, submit: 'Subscribe' }]);
    const inner = new FakeDriver(oneForm, ['Email', 'Subscribe', 'Help']);
    const driver = new HealingDriver(inner);
    await driver.perform({ id: 's0', kind: 'fill', source: '', target: { name: 'Email' }, value: 'x' });
    expect((await driver.perform(click('Log in'))).status).toBe('not-found');
    expect(inner.performed).toEqual(['Email', 'Log in']);
    expect(driver.heals).toEqual([]);
  });

  it('a button that only says "Enter" stands for the login when a password was typed into its form, not on a sign-up screen', async () => {
    const fields = [{ name: 'Email', secret: false, required: true, submit: 'Enter' }, { name: 'Password', secret: true, required: true, submit: 'Enter' }];
    const typed: Step = { id: 's0', kind: 'fill', source: '', target: { name: 'Password' }, value: 'x' };
    const driver = new HealingDriver(new FakeDriver(survey(['Enter', 'Help'], fields), ['Password', 'Enter', 'Help']));
    await driver.perform(typed);
    expect((await driver.perform(click('Log in'))).status).toBe('ok');
    const signUp = new HealingDriver(new FakeDriver({ ...survey(['Enter', 'Help'], fields), headings: ['Create account'] }, ['Password', 'Enter', 'Help']));
    await signUp.perform(typed);
    expect((await signUp.perform(click('Log in'))).status).toBe('not-found');
  });

  it('with nothing typed, "Enter" stands for the login only on a screen that says it is the login', () => {
    const fields = [{ name: 'Email', secret: false, required: true, submit: 'Enter' }, { name: 'Password', secret: true, required: true, submit: 'Enter' }];
    const screen = (headings: string[]): PageSurvey => ({ ...survey(['Enter', 'Help'], fields), headings });
    expect(chooseControl('Log in', screen(['Sign in']), null)).toMatchObject({ name: 'Enter' });
    expect(chooseControl('دخول', { ...screen(['تسجيل الدخول']), buttons: ['ادخل'], fields: fields.map((field) => ({ ...field, submit: 'ادخل' })) }, null)).toMatchObject({ name: 'ادخل' });
    expect(chooseControl('Log in', screen([]), null)).toBeNull();
    expect(chooseControl('Log in', screen(['Create account']), null)).toBeNull();
    expect(chooseControl('Pay', screen(['Pay']), null)).toBeNull();
  });

  it('a control that is there but switched off is not replaced', async () => {
    const inner = new FakeDriver(survey(['Submit request']), ['Submit request']);
    inner.perform = async () => ({ status: 'not-found', note: { code: 'clickable-disabled', params: { name: 'Send request' } } });
    const driver = new HealingDriver(inner);
    expect((await driver.perform(click('Send request'))).note.code).toBe('clickable-disabled');
    expect(driver.heals).toEqual([]);
  });

  it('leaves the step blocked when nothing trustworthy is found, and never touches a check', async () => {
    const driver = new HealingDriver(new FakeDriver(survey(['Checkout']), ['Checkout']));
    expect((await driver.perform(click('Pay with magic'))).status).toBe('not-found');
    const check = await driver.perform({ id: 's2', kind: 'expectVisible', source: '', text: 'Order placed' });
    expect(check.status).toBe('check-failed');
    expect(driver.heals).toEqual([]);
  });

  it('forgets repairs from an earlier attempt', async () => {
    const driver = new HealingDriver(new FakeDriver(survey(['Redeem']), ['Redeem']));
    await driver.perform(click('Apply'));
    expect(driver.heals).toHaveLength(1);
    await driver.reset('x');
    expect(driver.heals).toEqual([]);
  });
});
