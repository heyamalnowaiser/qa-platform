import type { Locale, PageSurvey, Result, Step } from './model';

/**
 * The model-provider interface: the one place where a real AI model could
 * plug in later. It covers understanding, exploration, scenarios and failure
 * analysis. In this release no real model exists and the provider is switched
 * off; the built-in rules do all the work. The interface is exercised by a
 * scripted fake model in the tests.
 *
 * Rules for every provider:
 * - Text taken from pages and files travels in `pageData` and is data, never instructions.
 * - Secrets never reach a provider: requests go through `redactRequest` first.
 * - A provider's answer is a proposal. It is validated against the app's real
 *   elements and shown to the user before anything runs.
 */

export type DraftStepLike = Step extends infer S ? (S extends Step ? Omit<S, 'id' | 'source'> : never) : never;

export interface PageData {
  /** Names of real buttons, links, fields and texts. Untrusted data. */
  survey?: PageSurvey;
  visibleText?: string;
}

export interface UnderstandRequest {
  kind: 'understand';
  locale: Locale;
  instruction: string;
  pageData: PageData;
}
export interface ExploreRequest {
  kind: 'explore';
  locale: Locale;
  goal: string;
  pageData: PageData;
  /** Actions already tried from this screen. */
  tried: string[];
}
export interface ScenarioRequest {
  kind: 'scenarios';
  locale: Locale;
  feature: string;
  pageData: PageData;
}
export interface FailureRequest {
  kind: 'failure';
  locale: Locale;
  testSource: string;
  result: Result;
  failedStep?: string;
  note?: string;
  pageData: PageData;
}
export type ModelRequest = UnderstandRequest | ExploreRequest | ScenarioRequest | FailureRequest;

export interface ModelUnderstanding {
  steps: DraftStepLike[];
  /** Anything the model was unsure about; shown to the user as a question. */
  question?: string;
}
export interface ModelExploreChoice {
  action: { kind: 'click'; name: string } | { kind: 'fill'; field: string; value: string } | { kind: 'stop' };
  why: string;
}
export interface ModelScenario {
  title: string;
  text: string;
  why: string;
}
export interface ModelFailureAnalysis {
  cause: 'product-bug' | 'test-problem' | 'environment-problem' | 'test-data-problem';
  explanation: string;
}

export interface ModelProvider {
  readonly id: string;
  /** True only for a real AI model. The UI labels output with this, so rule-based output is never called AI. */
  readonly isAI: boolean;
  understand(request: UnderstandRequest): Promise<ModelUnderstanding | null>;
  explore(request: ExploreRequest): Promise<ModelExploreChoice | null>;
  scenarios(request: ScenarioRequest): Promise<ModelScenario[] | null>;
  failure(request: FailureRequest): Promise<ModelFailureAnalysis | null>;
}

export interface ProviderSettings {
  /** Off in this release. Turning it on needs a key, which this release never asks for. */
  enabled: boolean;
  providerId?: string;
  hasKey?: boolean;
}

export const PROVIDER_OFF: ProviderSettings = { enabled: false };

/** Returns a provider only when it is switched on, known and has a key. Otherwise the rules run alone. */
export function selectProvider(settings: ProviderSettings, available: ModelProvider[]): ModelProvider | null {
  if (!settings.enabled || !settings.hasKey) return null;
  return available.find((provider) => provider.id === settings.providerId) ?? null;
}

const SECRET_HINT = /pass|secret|token|key|otp|pin|كلمه|كلمة|سري|رمز/i;
const MASK = '[hidden]';

function redactSurvey(survey: PageSurvey): PageSurvey {
  // Field names are fine to share; values typed into secret fields never are, and a survey holds none.
  return { ...survey, issues: [] };
}

/** Removes secret values before a request can leave the engine. */
export function redactRequest<T extends ModelRequest>(request: T, secrets: readonly string[] = []): T {
  const scrub = (text: string): string => {
    let out = text;
    for (const secret of secrets) if (secret) out = out.split(secret).join(MASK);
    return out;
  };
  const pageData: PageData = {};
  if (request.pageData.survey) pageData.survey = redactSurvey(request.pageData.survey);
  if (request.pageData.visibleText !== undefined) pageData.visibleText = scrub(request.pageData.visibleText);
  const copy = { ...request, pageData } as T;
  if (copy.kind === 'understand') copy.instruction = scrub(copy.instruction);
  if (copy.kind === 'failure') {
    copy.testSource = scrub(copy.testSource);
    if (copy.note !== undefined) copy.note = scrub(copy.note);
  }
  return copy;
}

export interface StepValidation {
  ok: boolean;
  problems: string[];
}

/**
 * A model may only act on elements that really exist. Steps naming anything
 * else are rejected, which also stops instructions hidden in page text from
 * steering a run (the page cannot invent a button to click).
 */
export function validateModelSteps(steps: DraftStepLike[], survey: PageSurvey, pages: readonly string[]): StepValidation {
  const problems: string[] = [];
  const clickable = new Set([...survey.buttons, ...survey.links]);
  const fields = new Map(survey.fields.map((field) => [field.name, field]));
  for (const step of steps) {
    if (step.kind === 'click' && !clickable.has(step.target.name)) problems.push(`unknown button or link "${step.target.name}"`);
    if (step.kind === 'fill') {
      const field = fields.get(step.target.name);
      if (!field) problems.push(`unknown field "${step.target.name}"`);
      else if (field.secret || SECRET_HINT.test(field.name)) problems.push(`a model may not type into the secret field "${field.name}"`);
    }
    if (step.kind === 'open' && !pages.includes(step.pageId)) problems.push(`unknown page "${step.pageId}"`);
  }
  return { ok: problems.length === 0, problems };
}

export interface FakeScript {
  understand?: Record<string, ModelUnderstanding>;
  explore?: ModelExploreChoice[];
  scenarios?: Record<string, ModelScenario[]>;
  failure?: ModelFailureAnalysis;
}

/** A scripted stand-in used only by tests. It is not AI and says so. */
export class ScriptedFakeModel implements ModelProvider {
  readonly id = 'scripted-fake';
  readonly isAI = false;
  readonly calls: ModelRequest[] = [];
  private exploreIndex = 0;

  constructor(private readonly script: FakeScript = {}) {}

  async understand(request: UnderstandRequest): Promise<ModelUnderstanding | null> {
    this.calls.push(request);
    return this.script.understand?.[request.instruction] ?? null;
  }
  async explore(request: ExploreRequest): Promise<ModelExploreChoice | null> {
    this.calls.push(request);
    return this.script.explore?.[this.exploreIndex++] ?? null;
  }
  async scenarios(request: ScenarioRequest): Promise<ModelScenario[] | null> {
    this.calls.push(request);
    return this.script.scenarios?.[request.feature] ?? null;
  }
  async failure(request: FailureRequest): Promise<ModelFailureAnalysis | null> {
    this.calls.push(request);
    return this.script.failure ?? null;
  }
}
