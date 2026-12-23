/**
 * The ONE file that holds model names, service addresses and price ceilings.
 * Nothing else in the product may spell a model name.
 *
 * Checked on 2026-12-24 against the public list https://openrouter.ai/api/v1/models
 * (489 models that day, no key needed). Both names below were in that list, both on
 * /api/v1/chat/completions, both with "structured_outputs", "response_format" and
 * "max_completion_tokens" among their supported parameters, neither with an expiry date:
 *
 *   anthropic/claude-sonnet-5.6   2.00 USD per million prompt tokens, 10.00 per million completion tokens
 *   anthropic/claude-haiku-5.5    0.10 / 0.50, rising to 0.50 / 2.50 for prompts above 100,000 tokens
 *
 * Model names and prices change. Check the list again before switching the provider on.
 */
export const MODELS = {
  /** The model used unless another is named. */
  default: 'anthropic/claude-sonnet-5.6',
  /** A cheaper model for simple work. */
  cheap: 'anthropic/claude-haiku-5.5',
} as const;

export const OPENROUTER = {
  /** Chat completions live at `${apiBase}/chat/completions`, the PKCE code exchange at `${apiBase}/auth/keys`. */
  apiBase: 'https://openrouter.ai/api/v1',
  /** The sign-in page a person is sent to for OAuth PKCE. */
  authUrl: 'https://openrouter.ai/auth',
} as const;

/** The most a token of this model is assumed to cost, in US dollars. */
export interface PriceCeiling {
  promptUsdPerToken: number;
  completionUsdPerToken: number;
}

const PER_MILLION = 1_000_000;

/**
 * Used only when an answer carries no cost figure. Each ceiling is twice the highest
 * price listed for the model on the day above, so a price rise is unlikely to make the
 * estimate too low.
 */
export const PRICE_CEILINGS: Readonly<Record<string, PriceCeiling>> = {
  [MODELS.default]: { promptUsdPerToken: 4 / PER_MILLION, completionUsdPerToken: 20 / PER_MILLION },
  [MODELS.cheap]: { promptUsdPerToken: 1 / PER_MILLION, completionUsdPerToken: 5 / PER_MILLION },
};

/**
 * For a model with no entry above. The dearest price anywhere in the list that day was
 * 80 USD per million prompt tokens and 300 per million completion tokens; this sits above both.
 */
export const UNKNOWN_MODEL_CEILING: PriceCeiling = { promptUsdPerToken: 100 / PER_MILLION, completionUsdPerToken: 400 / PER_MILLION };

export function ceilingFor(model: string): PriceCeiling {
  return Object.hasOwn(PRICE_CEILINGS, model) ? (PRICE_CEILINGS[model] ?? UNKNOWN_MODEL_CEILING) : UNKNOWN_MODEL_CEILING;
}

/**
 * A key may only travel to an encrypted address, or to a fake server on this same
 * computer (tests). Anything else is refused before a request is made.
 */
export function isSafeApiBase(apiBase: string): boolean {
  if (/^https:\/\/[A-Za-z0-9.-]+(:\d{1,5})?(\/[^\s?#]*)?$/.test(apiBase)) return true;
  return /^http:\/\/(localhost|127\.0\.0\.1)(:\d{1,5})?(\/[^\s?#]*)?$/.test(apiBase);
}
