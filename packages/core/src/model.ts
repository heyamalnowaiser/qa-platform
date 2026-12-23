/**
 * The shared test model. Every runner (in-page, Playwright, Android, iOS)
 * and every surface (UI, CLI, MCP) speaks these types.
 */

export type Locale = 'en' | 'ar';

/** How the user named an element. Resolution to a real element is the driver's job. */
export interface TargetRef {
  name: string;
}

interface StepBase {
  /** Stable id inside a test, e.g. "s3". */
  id: string;
  /** The plain-language clause this step came from. */
  source: string;
  /** Set when the step came from expanding a configured macro. */
  viaMacro?: string;
}

export interface OpenStep extends StepBase {
  kind: 'open';
  pageId: string;
  /** Path relative to the site root, e.g. "demo/shop/?lang=en#/login". */
  path: string;
}
export interface ClickStep extends StepBase {
  kind: 'click';
  target: TargetRef;
}
export interface FillStep extends StepBase {
  kind: 'fill';
  target: TargetRef;
  value: string;
}
export interface ExpectVisibleStep extends StepBase {
  kind: 'expectVisible';
  text: string;
}
export interface ExpectHiddenStep extends StepBase {
  kind: 'expectHidden';
  text: string;
}

export type Step = OpenStep | ClickStep | FillStep | ExpectVisibleStep | ExpectHiddenStep;
export type StepKind = Step['kind'];

export const CHECK_KINDS: readonly StepKind[] = ['expectVisible', 'expectHidden'];

export function isCheck(step: Step): step is ExpectVisibleStep | ExpectHiddenStep {
  return CHECK_KINDS.includes(step.kind);
}

export interface TestCase {
  id: string;
  title: string;
  locale: Locale;
  appId: string;
  /** Where every attempt starts, relative to the site root. */
  startPath: string;
  /** The plain-language text the user wrote. */
  source: string;
  steps: Step[];
}

/** How a driver actually found an element. Used for evidence and for code generation. */
export type ResolvedLocator =
  | { strategy: 'role'; role: string; name: string; exact: boolean; nth?: number }
  | { strategy: 'label'; label: string; exact: boolean }
  | { strategy: 'placeholder'; text: string; exact: boolean }
  | { strategy: 'text'; text: string };

/**
 * ok           the action happened / the check held
 * check-failed the page was reachable but the expectation did not hold
 * not-found    an element needed for an action could not be found
 * error        the driver itself could not work (navigation failed, page gone)
 */
export type StepStatus = 'ok' | 'check-failed' | 'not-found' | 'error';

/** A machine-readable note; the UI turns it into Arabic or English. */
export interface Note {
  code: string;
  params: Record<string, string>;
}

export interface StepObservation {
  status: StepStatus;
  note: Note;
  locator?: ResolvedLocator;
}

/** What the driver recorded right after a step. */
export interface Evidence {
  takenAt: number;
  url: string;
  title: string;
  /** Visible page text, truncated. Secrets are masked by the driver. */
  visibleText: string;
  /** Self-contained, script-free HTML snapshot for replay. Optional per driver. */
  html?: string;
}

export interface StepRecord {
  stepId: string;
  index: number;
  kind: StepKind;
  status: StepStatus;
  note: Note;
  locator?: ResolvedLocator;
  startedAt: number;
  durationMs: number;
  evidence: Evidence;
}

export type Result = 'passed' | 'failed' | 'inconclusive' | 'blocked';
export type Cause = 'product-bug' | 'test-problem' | 'environment-problem' | 'test-data-problem';

export type ReasonCode =
  | 'all-checks-held'
  | 'check-failed'
  | 'no-checks'
  | 'element-not-found'
  | 'driver-error'
  | 'attempts-disagree';

export interface AttemptOutcome {
  result: Result;
  reason: ReasonCode;
  failedStepId?: string;
}

export interface Attempt {
  number: number;
  steps: StepRecord[];
  outcome: AttemptOutcome;
}

export interface ExpectationResult {
  stepId: string;
  kind: 'expectVisible' | 'expectHidden';
  text: string;
  outcome: 'met' | 'not-met' | 'not-evaluated';
  /** Recorded steps that back this outcome. Empty only when not evaluated. */
  evidenceStepIds: string[];
  /** Which attempt the cited records belong to. */
  attempt: number;
}

export interface Verdict {
  result: Result;
  reason: ReasonCode;
  /** Shown separately from the result. Null when the test passed. */
  cause: Cause | null;
  failedStepId?: string;
  expectations: ExpectationResult[];
  /** The attempt whose records the verdict cites. */
  citedAttempt: number;
  attempts: number;
}

export type DriverKind = 'in-page' | 'playwright' | 'android' | 'ios';

export interface RunResult {
  testId: string;
  driver: DriverKind;
  startedAt: number;
  finishedAt: number;
  attempts: Attempt[];
  verdict: Verdict;
}

/** One driver interface for every platform. */
export interface Driver {
  readonly kind: DriverKind;
  /** Return to a clean state at the start path. Must discard data from earlier attempts. */
  reset(startPath: string): Promise<void>;
  perform(step: Step): Promise<StepObservation>;
  capture(): Promise<Evidence>;
}

/* ---------- App profile: everything app-specific is configuration ---------- */

export interface PageDef {
  id: string;
  /** Appended to the base path, e.g. "#/login". */
  route: string;
  names: Record<Locale, string[]>;
}

export interface MacroPhrase {
  /** Plain wording; may contain "{n}" for a count. */
  text: string;
  /** Fixed count for wordings that imply one, e.g. an Arabic dual. */
  count?: number;
}

export interface MacroDef {
  id: string;
  phrases: Record<Locale, MacroPhrase[]>;
  /** Plain-language sentences run once, in order. */
  steps?: Record<Locale, string[]>;
  /** Plain-language sentences; the first N are used for a counted macro. */
  each?: Record<Locale, string[]>;
}

export interface AppProfile {
  id: string;
  names: Record<Locale, string>;
  /** Relative to the site root, ends with "/". */
  basePath: string;
  /** Query parameter that selects the app language, if any. */
  localeQuery?: string;
  startPageId: string;
  pages: PageDef[];
  macros: MacroDef[];
}

export function pagePath(profile: AppProfile, pageId: string, locale: Locale): string {
  const page = profile.pages.find((p) => p.id === pageId);
  if (!page) throw new Error(`Unknown page "${pageId}" in app profile "${profile.id}"`);
  const query = profile.localeQuery ? `?${profile.localeQuery}=${locale}` : '';
  return `${profile.basePath}${query}${page.route}`;
}
