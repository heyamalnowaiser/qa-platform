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
  /**
   * Set for a value that must be treated as a secret on a real website.
   *  "ask"    the value is never kept: here it is always "", and whoever runs the test supplies it for that run only.
   *  "dummy"  the value is a made-up one, said so on screen, and may be kept with the test.
   */
  secret?: 'ask' | 'dummy';
}
export interface ExpectVisibleStep extends StepBase {
  kind: 'expectVisible';
  text: string;
}
export interface ExpectHiddenStep extends StepBase {
  kind: 'expectHidden';
  text: string;
}
/** What a labelled value must be: a number (with an optional unit) or an exact text. */
export interface ValueSpec {
  number?: number;
  unit?: string;
  text?: string;
}
/** Checks the value shown next to a label ("Total" is "105 SAR"), not just that the text exists somewhere. */
export interface ExpectValueStep extends StepBase {
  kind: 'expectValue';
  label: string;
  expected: ValueSpec;
}
/** Records the messages the app is showing. It is never a check: a person judges what was seen. */
export interface ObserveStep extends StepBase {
  kind: 'observe';
}

/* ---------- Steps only a phone knows. A web driver reports them as unsupported. ---------- */

export interface LongPressStep extends StepBase {
  kind: 'longPress';
  target: TargetRef;
}
/** Pull the finger across the screen, starting at the named item. Directions are the finger's, never mirrored. */
export interface SwipeStep extends StepBase {
  kind: 'swipe';
  target: TargetRef;
  direction: 'left' | 'right' | 'up' | 'down';
}
/** Scroll the screen as far as it goes. */
export interface ScrollStep extends StepBase {
  kind: 'scroll';
  to: 'start' | 'end';
}
/** A key of the on-screen keyboard ("search", "done"), or the phone's Back. */
export interface PressKeyStep extends StepBase {
  kind: 'pressKey';
  key: 'search' | 'done' | 'back';
}
export interface RotateStep extends StepBase {
  kind: 'rotate';
  to: 'landscape' | 'portrait';
}
/** Leave the app for the phone's home screen, wait, and come back. */
export interface BackgroundStep extends StepBase {
  kind: 'background';
  seconds: number;
}
export interface NetworkStep extends StepBase {
  kind: 'network';
  online: boolean;
}
export interface ExpectKeyboardStep extends StepBase {
  kind: 'expectKeyboard';
  shown: boolean;
}
/** Two texts in one row: the first must come before the second in reading order. Shows whether a screen is mirrored. */
export interface ExpectOrderStep extends StepBase {
  kind: 'expectOrder';
  first: string;
  second: string;
  direction: 'ltr' | 'rtl';
}

export type DeviceStep = LongPressStep | SwipeStep | ScrollStep | PressKeyStep | RotateStep | BackgroundStep | NetworkStep | ExpectKeyboardStep | ExpectOrderStep;
/** Steps every platform is meant to know. */
export type SharedStep = OpenStep | ClickStep | FillStep | ExpectVisibleStep | ExpectHiddenStep | ExpectValueStep | ObserveStep;
export type Step = SharedStep | DeviceStep;
export type StepKind = Step['kind'];
export type CheckStep = ExpectVisibleStep | ExpectHiddenStep | ExpectValueStep | ExpectKeyboardStep | ExpectOrderStep;
export type CheckKind = CheckStep['kind'];

export const CHECK_KINDS: readonly StepKind[] = ['expectVisible', 'expectHidden', 'expectValue', 'expectKeyboard', 'expectOrder'];

export function isCheck(step: Step): step is CheckStep {
  return CHECK_KINDS.includes(step.kind);
}

const DEVICE_KINDS: readonly StepKind[] = ['longPress', 'swipe', 'scroll', 'pressKey', 'rotate', 'background', 'network', 'expectKeyboard', 'expectOrder'];

export function isDeviceStep(step: { kind: StepKind }): step is DeviceStep {
  return DEVICE_KINDS.includes(step.kind);
}

/** How long a "not visible" check keeps watching. The Lab and generated code share this number. */
export const HIDDEN_SETTLE_MS = 400;
export const HIDDEN_POLL_MS = 50;
/** After a page was opened or something was typed nothing tells when the app is done, so the first such check watches this long. */
export const HIDDEN_LATE_MS = 2000;

/**
 * After a click the app needs time to react (a request, a redirect, a message), and
 * nobody can know in advance how long. So nothing is assumed from a short pause:
 *
 *  - The page is watched from just before the click. The click is finished when the
 *    page has started changing and has then been still for QUIET_MS (never more than
 *    SETTLE_CAP_MS after the first change).
 *  - If the page shows no change at all within CONFIRM_MS, the click is "silent".
 *    A check that fails after a silent click still fails. A check that HOLDS after a
 *    silent click only describes the screen as it was before the click, so it is
 *    never a pass: the step is "unconfirmed" and the verdict is inconclusive.
 *
 * The Lab's in-page driver and generated Playwright code follow the same rule with
 * the same numbers. Known limit: an app that changes the page at once (a spinner)
 * and shows the real result later is only waited for while it marks itself busy
 * with aria-busy="true".
 */
export const CONFIRM_MS = 5000;
export const QUIET_MS = 100;
export const SETTLE_CAP_MS = 3000;
/**
 * A page may change by itself (a clock, a counter). When after a press only such an element changes, it is
 * watched this long: if it goes on changing at an even pace, it was never an answer to the press.
 */
export const OWN_CHANGE_MS = 2500;
/** Changes closer together than this count as one. */
export const OWN_BEAT_MS = 80;
/**
 * The page is looked at every 20 ms. A look that comes much later than this means that the computer was held up,
 * and the page with it: that time does not count as time in which the page gave no answer.
 */
export const HELD_UP_MS = 80;
/** But no more than this in all: a page in the background is held up all the time. */
export const HELD_UP_CAP_MS = 5000;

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
  /** A click found by a label presses the box that the label names, also when the page draws its own box over it. */
  | { strategy: 'label'; label: string; exact: boolean; nth?: number }
  | { strategy: 'placeholder'; text: string; exact: boolean; nth?: number }
  | { strategy: 'text'; text: string; exact?: boolean; nth?: number }
  | { strategy: 'labelled-value'; label: string }
  /** How a phone's own tools find it. "using" is a W3C WebDriver location strategy that Appium knows. */
  | { strategy: 'native'; using: '-android uiautomator' | '-ios class chain' | 'xpath'; value: string };

/**
 * ok           the action happened / the check held
 * check-failed the page was reachable but the expectation did not hold
 * not-found    an element needed for an action could not be found
 * error        the driver itself could not work (navigation failed, page gone)
 * unconfirmed  a check held, but the app showed no reaction to the click before it,
 *              so what was checked is the screen from before the click
 * held         the engine stopped before or during the step on purpose: it would change data on a
 *              real site without the user's approval, the site asked for a bot check, or the step
 *              left the site the user named, or the browser asked a question (confirm, prompt) that was
 *              answered with "no", so what the test is about did not happen. The note's code says which (see HELD_CODES).
 * unsupported  this platform cannot do this step at all. It is never skipped: the test stops here.
 */
export type StepStatus = 'ok' | 'check-failed' | 'not-found' | 'error' | 'unconfirmed' | 'held' | 'unsupported';

/** Why a step was held. Each is also the verdict's reason. */
export const HELD_CODES = ['needs-approval', 'bot-check', 'left-site', 'dialog-dismissed'] as const;
export type HeldCode = (typeof HELD_CODES)[number];

/** A machine-readable note; the UI turns it into Arabic or English. */
export interface Note {
  code: string;
  params: Record<string, string>;
}

export interface StepObservation {
  status: StepStatus;
  note: Note;
  locator?: ResolvedLocator;
  /** Messages seen by an "observe" step, exactly as the app showed them. */
  observed?: string[];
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
  /** A picture of the page as a data URL, from drivers that can take one. Secret fields are masked by the driver. */
  screenshot?: string;
  /** The screen as a tree of its items, one per line, from drivers of phones. Secrets are masked by the driver. */
  structure?: string;
  /** Set when there is no picture because the driver could not be sure it hides the secret that was typed. */
  pictureLeftOut?: 'secret';
}

export interface StepRecord {
  stepId: string;
  index: number;
  kind: StepKind;
  status: StepStatus;
  note: Note;
  locator?: ResolvedLocator;
  observed?: string[];
  /** A visible-check only: its text was already on the screen before the press it follows. */
  heldBefore?: boolean;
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
  | 'attempts-disagree'
  | 'needs-judgement'
  | 'check-unconfirmed'
  | 'page-in-doubt'
  | 'app-not-in-front'
  | 'repair-unproven'
  | 'step-unsupported'
  | HeldCode;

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
  kind: CheckKind;
  /** The text or label the check is about. */
  text: string;
  outcome: 'met' | 'not-met' | 'not-evaluated';
  /** Recorded steps that back this outcome. Empty only when not evaluated. */
  evidenceStepIds: string[];
  /** Which attempt the cited records belong to. */
  attempt: number;
  /**
   * The check held, but its text was already on the screen before the press it follows, so it
   * does not show that the press did anything. The verdict is unchanged; the mark is shown with it.
   */
  weak?: boolean;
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
  /** The first try sent data (an order, a new record), so its steps were not done again. A failed check was looked at a second time instead. */
  notRepeated?: true;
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

/** What a driver answers to a step its platform cannot do. Reported, never skipped. */
export function unsupportedStep(step: { kind: StepKind }, platform: string): StepObservation {
  return { status: 'unsupported', note: { code: 'step-unsupported', params: { kind: step.kind, platform } } };
}

/** One driver interface for every platform. */
export interface Driver {
  readonly kind: DriverKind;
  /** Return to a clean state at the start path. Must discard data from earlier attempts. */
  reset(startPath: string): Promise<void>;
  perform(step: Step): Promise<StepObservation>;
  capture(): Promise<Evidence>;
  /** Did the steps since `reset` send something that would be there twice if they were done again? Optional per driver. */
  sentData?(): boolean;
  /** What is on the screen right now, by meaning. Needed for exploring; optional per driver. */
  survey?(): Promise<PageSurvey>;
  /** Loads the current address again, as the browser's reload button does. Optional per driver. */
  reload?(): Promise<void>;
  /** The visible links of the current screen with the addresses they lead to. Needed to explore a site by reading only. */
  links?(): Promise<PageLink[]>;
  /** Is this text on the screen right now, by the same rule a visible-check uses, without waiting? Optional per driver. */
  seesNow?(text: string): Promise<boolean>;
  /** Values that must never reach evidence, given before they are typed. A driver adds what it types into secret fields itself. */
  protect?(values: readonly string[]): void;
  /** Did the page show this value, anywhere the driver can read, when this evidence was taken? Asked when a value turns out to be a secret later on. */
  showed?(evidence: Evidence, value: string): boolean;
}

export interface PageLink {
  name: string;
  /** Absolute address. */
  href: string;
}

/* ---------- What a driver can see on a screen ---------- */

export interface SurveyField {
  name: string;
  secret: boolean;
  /** The button that submits this field, when one is clearly attached to it. */
  submit?: string;
  required: boolean;
}
export interface SurveyIssue {
  /** Which element it is, in a few words of markup (tag, where it leads, what it holds). Optional; secrets never appear in it. */
  element?: string;
  code: 'unnamed-control' | 'unlabelled-field' | 'duplicate-id' | 'image-without-alt' | 'raw-text' | 'wrong-direction' | 'foreign-text' | 'console-error' | 'sum-mismatch' | 'negative-amount' | 'duplicate-control' | 'percent-mismatch' | 'empty-value';
  detail: string;
}
export interface PageSurvey {
  url: string;
  title: string;
  buttons: string[];
  links: string[];
  fields: SurveyField[];
  headings: string[];
  /** Status and alert messages currently shown. */
  messages: string[];
  /** Label and value pairs such as "Total" and "105 SAR". */
  values: Array<{ label: string; value: string }>;
  /** Other short visible texts. */
  texts: string[];
  /** Table rows as their cell texts; a cell with a control holds the control's name. */
  rows?: string[][];
  issues: SurveyIssue[];
}

/**
 * Would a visible-check for this text hold on this screen, as far as its survey knows? The same rule
 * as the check itself: some shown text contains it, whatever the letter case. A survey is capped, so
 * "false" means "not seen", and the runner still looks at the real screen before a press.
 */
export function surveyShows(survey: PageSurvey, text: string): boolean {
  const wanted = text.replace(/\s+/g, ' ').trim().toLowerCase();
  if (!wanted) return false;
  const shown = [...survey.buttons, ...survey.links, ...survey.headings, ...survey.messages, ...survey.texts, ...survey.fields.map((field) => field.name), ...survey.values.flatMap((pair) => [pair.label, pair.value, `${pair.label} ${pair.value}`]), ...(survey.rows ?? []).flat()];
  return shown.some((item) => item.replace(/\s+/g, ' ').toLowerCase().includes(wanted));
}

/** One distinct screen state found while exploring, and how to reach it again. */
export interface MapState {
  id: string;
  pageId: string;
  /** Plain steps from a fresh start that lead here. */
  path: Array<Omit<OpenStep, 'id'> | Omit<ClickStep, 'id'> | Omit<FillStep, 'id'>>;
  survey: PageSurvey;
}
export interface MapTransition {
  from: string;
  to: string;
  /** Human-readable action, e.g. click "Apply". */
  action: { kind: 'click'; name: string } | { kind: 'fill'; field: string; value: string; submit: string };
  newMessages: string[];
  changed: boolean;
}
/** What exploring learned about an app in one language. It is data the user owns and can export. */
export interface AppMap {
  appId: string;
  locale: Locale;
  states: MapState[];
  transitions: MapTransition[];
  actions: number;
  /** True when exploring stopped because it hit its limits. */
  truncated: boolean;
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
  /** Text that proves the flow worked, e.g. the welcome message after logging in. */
  success?: Record<Locale, string>;
  /** Text the app must show when the flow is refused, e.g. after a wrong password. */
  failure?: Record<Locale, string>;
  /** Text the app must show when someone who is not signed in tries this flow; leave it out when a guest may do it. */
  guest?: Record<Locale, string>;
}

/** Sample values the explorer may type into a field. All of them are demo data. */
export interface InputDef {
  field: Record<Locale, string>;
  values: string[];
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
  inputs?: InputDef[];
  /**
   * False when the app keeps everything in memory on purpose, so a reload is a fresh start by design
   * (both demo apps). Exploring then skips its "state lost after reload" check instead of raising a false alarm.
   */
  keepsStateOnReload?: boolean;
  /**
   * Extra query for a demo-app variant, e.g. "bugs=none&latency=450". It becomes part of
   * every page address, so the Lab and the code it generates always open the same variant.
   */
  variant?: string;
}

const VARIANT = /^(bugs|ui|latency)=[A-Za-z0-9,]{1,80}(&(bugs|ui|latency)=[A-Za-z0-9,]{1,80}){0,2}$/;

/** Only the three demo switches are allowed in a variant; anything else is ignored. */
export function safeVariant(text: string | null | undefined): string | undefined {
  return text && VARIANT.test(text) ? text : undefined;
}

export function pagePath(profile: AppProfile, pageId: string, locale: Locale): string {
  const page = profile.pages.find((p) => p.id === pageId);
  if (!page) throw new Error(`Unknown page "${pageId}" in app profile "${profile.id}"`);
  const parts = [profile.localeQuery ? `${profile.localeQuery}=${locale}` : '', safeVariant(profile.variant) ?? ''].filter(Boolean);
  return `${profile.basePath}${parts.length > 0 ? `?${parts.join('&')}` : ''}${page.route}`;
}
