import { ceilingFor } from './models';

/**
 * A cost cap for one run, in US dollars.
 *
 * - `canSpend()` is asked BEFORE every request. Once the cap is reached it says no and
 *   the request is never sent.
 * - The cost of a request is only known after its answer, so the last request of a run
 *   can pass the cap by at most its own cost. The provider keeps that small by limiting
 *   how much page data it sends and how long an answer may be.
 * - A cost that cannot be trusted (not a number, or negative) closes the budget instead
 *   of being counted as zero.
 */
export class RunBudget {
  readonly capUsd: number;
  private total = 0;

  constructor(capUsd: number) {
    this.capUsd = Number.isFinite(capUsd) && capUsd > 0 ? capUsd : 0;
  }

  get spent(): number {
    return this.total;
  }

  get remaining(): number {
    return Math.max(0, this.capUsd - this.total);
  }

  canSpend(): boolean {
    return this.total < this.capUsd;
  }

  record(costUsd: number): void {
    if (!Number.isFinite(costUsd) || costUsd < 0) {
      this.total = Math.max(this.total, this.capUsd);
      return;
    }
    this.total += costUsd;
  }
}

/** The most a request could have used, known before any answer arrives. */
export interface WorstCase {
  /** An upper bound for the prompt: a token is never shorter than one byte of the request. */
  promptTokens: number;
  /** The answer limit sent with the request. */
  completionTokens: number;
}

export interface CostFigure {
  usd: number;
  /** True when the service gave no usable cost and the figure is our own estimate. */
  estimated: boolean;
}

function positive(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : null;
}

function count(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Turns the `usage` part of an answer into a cost. The rule, most trusted first:
 *
 * 1. `usage.cost` when it is a positive number. OpenRouter documents it as the total
 *    charged to the account, in credits; its prices are in US dollars, so a credit is
 *    taken as one dollar. When the answer says the request used the person's own
 *    provider key (`is_byok`), what that provider charged
 *    (`cost_details.upstream_inference_cost`) is added.
 * 2. Otherwise the reported token counts times the model's price ceiling in models.ts.
 * 3. Otherwise the worst case of the request times the same ceiling.
 *
 * A missing, zero or broken cost is never counted as zero. This means a free model is
 * counted as if it were paid: the cap may close early, it can never be passed silently.
 */
export function costFromUsage(usage: unknown, model: string, worstCase: WorstCase): CostFigure {
  const ceiling = ceilingFor(model);
  const record = isRecord(usage) ? usage : {};

  let reported = positive(record.cost) ?? 0;
  if (record.is_byok === true && isRecord(record.cost_details)) reported += positive(record.cost_details.upstream_inference_cost) ?? 0;
  if (reported > 0) return { usd: reported, estimated: false };

  const promptTokens = count(record.prompt_tokens);
  const completionTokens = count(record.completion_tokens);
  if (promptTokens !== null && completionTokens !== null && promptTokens + completionTokens > 0) {
    return { usd: promptTokens * ceiling.promptUsdPerToken + completionTokens * ceiling.completionUsdPerToken, estimated: true };
  }
  return worstCaseCost(model, worstCase);
}

/** What a request is counted as when nothing at all is known about its cost. */
export function worstCaseCost(model: string, worstCase: WorstCase): CostFigure {
  const ceiling = ceilingFor(model);
  return {
    usd: Math.max(0, worstCase.promptTokens) * ceiling.promptUsdPerToken + Math.max(0, worstCase.completionTokens) * ceiling.completionUsdPerToken,
    estimated: true,
  };
}
