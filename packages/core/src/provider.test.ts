import { describe, expect, it } from 'vitest';
import type { PageSurvey } from './model';
import { PROVIDER_OFF, redactRequest, ScriptedFakeModel, selectProvider, validateModelSteps, type UnderstandRequest } from './provider';

const survey: PageSurvey = {
  url: '', title: '', buttons: ['Apply', 'Checkout'], links: ['Cart'], headings: [], messages: [], values: [], texts: [], issues: [],
  fields: [
    { name: 'Coupon code', secret: false, required: false },
    { name: 'Password', secret: true, required: true },
  ],
};

describe('the model-provider interface (switched off, tested with a scripted fake)', () => {
  it('is off by default: no provider is used without being enabled and having a key', () => {
    const fake = new ScriptedFakeModel();
    expect(selectProvider(PROVIDER_OFF, [fake])).toBeNull();
    expect(selectProvider({ enabled: true, providerId: fake.id }, [fake])).toBeNull();
    expect(selectProvider({ enabled: true, providerId: 'other', hasKey: true }, [fake])).toBeNull();
    expect(selectProvider({ enabled: true, providerId: fake.id, hasKey: true }, [fake])).toBe(fake);
  });

  it('the fake answers from its script, records what it was asked and never calls itself AI', async () => {
    const fake = new ScriptedFakeModel({
      understand: { 'apply the coupon': { steps: [{ kind: 'click', target: { name: 'Apply' } }] } },
      explore: [{ action: { kind: 'click', name: 'Cart' }, why: 'not visited yet' }],
      scenarios: { cart: [{ title: 'Empty cart', text: 'Open the cart', why: 'edge' }] },
      failure: { cause: 'product-bug', explanation: 'the message is a code' },
    });
    expect(fake.isAI).toBe(false);
    const request: UnderstandRequest = { kind: 'understand', locale: 'en', instruction: 'apply the coupon', pageData: { survey } };
    expect((await fake.understand(request))?.steps).toHaveLength(1);
    expect(await fake.understand({ ...request, instruction: 'something else' })).toBeNull();
    expect((await fake.explore({ kind: 'explore', locale: 'en', goal: 'cart', pageData: {}, tried: [] }))?.action).toEqual({ kind: 'click', name: 'Cart' });
    expect(await fake.explore({ kind: 'explore', locale: 'en', goal: 'cart', pageData: {}, tried: [] })).toBeNull();
    expect(await fake.scenarios({ kind: 'scenarios', locale: 'en', feature: 'cart', pageData: {} })).toHaveLength(1);
    expect((await fake.failure({ kind: 'failure', locale: 'en', testSource: 'x', result: 'failed', pageData: {} }))?.cause).toBe('product-bug');
    expect(fake.calls).toHaveLength(6);
  });

  it('removes secrets before a request could leave the engine', () => {
    const clean = redactRequest({ kind: 'failure', locale: 'en', testSource: 'Type "demo1234" in "Password"', result: 'failed', note: 'typed demo1234', pageData: { visibleText: 'your password is demo1234', survey: { ...survey, issues: [{ code: 'console-error', detail: 'token demo1234' }] } } }, ['demo1234']);
    expect(JSON.stringify(clean)).not.toContain('demo1234');
    expect(clean.testSource).toBe('Type "[hidden]" in "Password"');
  });

  it('rejects steps that name things the page does not have, so page text cannot steer a run', () => {
    const fromInjectedText = validateModelSteps([{ kind: 'click', target: { name: 'Delete everything' } }, { kind: 'open', pageId: 'admin', path: 'x' }], survey, ['cart']);
    expect(fromInjectedText.ok).toBe(false);
    expect(fromInjectedText.problems).toHaveLength(2);
    expect(validateModelSteps([{ kind: 'fill', target: { name: 'Password' }, value: 'x' }], survey, []).problems[0]).toContain('secret field');
    expect(validateModelSteps([{ kind: 'click', target: { name: 'Apply' } }, { kind: 'fill', target: { name: 'Coupon code' }, value: 'SAVE10' }, { kind: 'expectVisible', text: 'anything' }], survey, []).ok).toBe(true);
  });
});
