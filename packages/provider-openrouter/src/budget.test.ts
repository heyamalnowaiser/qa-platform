import { describe, expect, it } from 'vitest';
import { costFromUsage, RunBudget, worstCaseCost } from './budget';
import { ceilingFor, isSafeApiBase, MODELS, OPENROUTER, PRICE_CEILINGS, UNKNOWN_MODEL_CEILING } from './models';
import { MemoryVault } from './vault';

const WORST = { promptTokens: 1000, completionTokens: 4000 };

describe('the cost cap for one run', () => {
  it('allows spending until the cap is reached, then refuses', () => {
    const budget = new RunBudget(0.05);
    expect(budget.canSpend()).toBe(true);
    expect(budget.spent).toBe(0);
    expect(budget.remaining).toBe(0.05);
    budget.record(0.02);
    expect(budget.canSpend()).toBe(true);
    expect(budget.remaining).toBeCloseTo(0.03, 10);
    budget.record(0.03);
    expect(budget.spent).toBeCloseTo(0.05, 10);
    expect(budget.canSpend()).toBe(false);
    budget.record(0.5);
    expect(budget.remaining).toBe(0);
    expect(budget.canSpend()).toBe(false);
  });

  it('never allows spending with no cap, a zero cap or a broken cap', () => {
    for (const cap of [0, -1, Number.NaN, Number.POSITIVE_INFINITY]) {
      const budget = new RunBudget(cap);
      expect(budget.capUsd).toBe(0);
      expect(budget.canSpend()).toBe(false);
    }
  });

  it('closes when a cost cannot be trusted, instead of counting it as zero', () => {
    for (const cost of [Number.NaN, -0.01, Number.POSITIVE_INFINITY]) {
      const budget = new RunBudget(1);
      budget.record(cost);
      expect(budget.canSpend()).toBe(false);
    }
  });
});

describe('the cost of one answer', () => {
  it('uses the cost the service reports', () => {
    expect(costFromUsage({ prompt_tokens: 900, completion_tokens: 100, total_tokens: 1000, cost: 0.0123 }, MODELS.default, WORST)).toEqual({ usd: 0.0123, estimated: false });
  });

  it('adds what the upstream provider charged when the person used their own provider key', () => {
    const usage = { cost: 0.001, is_byok: true, cost_details: { upstream_inference_cost: 0.02 } };
    expect(costFromUsage(usage, MODELS.default, WORST).usd).toBeCloseTo(0.021, 10);
    // Not the person's own provider key: the reported cost already is the total.
    expect(costFromUsage({ ...usage, is_byok: false }, MODELS.default, WORST).usd).toBe(0.001);
  });

  it('estimates from the token counts and the price ceiling when no cost is given', () => {
    const ceiling = ceilingFor(MODELS.default);
    const figure = costFromUsage({ prompt_tokens: 1000, completion_tokens: 200 }, MODELS.default, WORST);
    expect(figure.estimated).toBe(true);
    expect(figure.usd).toBeCloseTo(1000 * ceiling.promptUsdPerToken + 200 * ceiling.completionUsdPerToken, 12);
    expect(figure.usd).toBeGreaterThan(0);
  });

  it('never counts a missing, zero or broken cost as zero', () => {
    const worst = worstCaseCost(MODELS.default, WORST).usd;
    expect(worst).toBeGreaterThan(0);
    for (const usage of [undefined, null, 'x', [], {}, { cost: 0 }, { cost: null }, { cost: '0.01' }, { cost: -1 }, { cost: Number.NaN }, { prompt_tokens: 0, completion_tokens: 0 }]) {
      const figure = costFromUsage(usage, MODELS.default, WORST);
      expect(figure.usd, JSON.stringify(usage)).toBe(worst);
      expect(figure.estimated).toBe(true);
    }
    const tokensOnly = costFromUsage({ cost: 0, prompt_tokens: 500, completion_tokens: 50 }, MODELS.default, WORST);
    expect(tokensOnly.usd).toBeGreaterThan(0);
    expect(tokensOnly.estimated).toBe(true);
  });

  it('prices an unknown model at the highest ceiling', () => {
    expect(ceilingFor('someone/unknown-model')).toBe(UNKNOWN_MODEL_CEILING);
    expect(ceilingFor('constructor')).toBe(UNKNOWN_MODEL_CEILING);
    const known = costFromUsage({ prompt_tokens: 1000, completion_tokens: 1000 }, MODELS.default, WORST).usd;
    const unknown = costFromUsage({ prompt_tokens: 1000, completion_tokens: 1000 }, 'someone/unknown-model', WORST).usd;
    expect(unknown).toBeGreaterThan(known);
  });
});

describe('the one file of model names and addresses', () => {
  it('holds a default and a cheaper model, each with a price ceiling', () => {
    expect(MODELS.default).toMatch(/^[a-z0-9-]+\/[a-z0-9.-]+$/);
    expect(MODELS.cheap).toMatch(/^[a-z0-9-]+\/[a-z0-9.-]+$/);
    expect(MODELS.cheap).not.toBe(MODELS.default);
    expect(Object.keys(PRICE_CEILINGS).sort()).toEqual([MODELS.cheap, MODELS.default].sort());
    expect(ceilingFor(MODELS.cheap).completionUsdPerToken).toBeLessThan(ceilingFor(MODELS.default).completionUsdPerToken);
  });

  it('points at the documented addresses', () => {
    expect(OPENROUTER).toEqual({ apiBase: 'https://openrouter.ai/api/v1', authUrl: 'https://openrouter.ai/auth' });
  });

  it('lets a key travel only to https, or to a test server on this computer', () => {
    for (const good of ['https://openrouter.ai/api/v1', 'http://localhost:4010/api/v1', 'http://127.0.0.1:4010']) expect(isSafeApiBase(good), good).toBe(true);
    for (const bad of ['http://openrouter.ai/api/v1', 'http://localhost.example.com/api', 'ftp://openrouter.ai', 'https://user@openrouter.ai/api', 'https://openrouter.ai/api?x=1', '']) {
      expect(isSafeApiBase(bad), bad).toBe(false);
    }
  });
});

describe('the in-memory vault', () => {
  it('stores, returns and deletes a key, and never shows it when printed', async () => {
    const vault = new MemoryVault();
    expect(await vault.get()).toBeNull();
    await vault.set('fake-key-1');
    expect(await vault.get()).toBe('fake-key-1');
    expect(JSON.stringify(vault)).not.toContain('fake-key-1');
    expect(JSON.stringify(Object.entries(vault))).not.toContain('fake-key-1');
    await vault.delete();
    expect(await vault.get()).toBeNull();
  });
});
