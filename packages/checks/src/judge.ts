import type { Note } from '@qa/core';
import type { ApiExpectation, CheckKind, CheckProblem, Judged } from './model';

/** The rules. Facts in, an answer out: no page and no network, so each rule is tested on its own. */

const note = (code: string, params: Record<string, string | number> = {}): Note => ({ code, params: Object.fromEntries(Object.entries(params).map(([key, value]) => [key, String(value)])) });
const wrong = (code: string, params: Record<string, string | number> = {}, element?: string): CheckProblem => ({ ...note(code, params), weight: 'wrong', ...(element ? { element } : {}) });
const look = (code: string, params: Record<string, string | number> = {}, element?: string): CheckProblem => ({ ...note(code, params), weight: 'look', ...(element ? { element } : {}) });

/** Kept per check, so one broken page cannot fill the storage. How many were left out is said. */
const MOST = 40;

function judged(problems: CheckProblem[], looked: Note[], limits: Note[], counted: number): Judged {
  const sorted = [...problems.filter((p) => p.weight === 'wrong'), ...problems.filter((p) => p.weight === 'look')];
  const kept = sorted.slice(0, MOST);
  const rest = sorted.length - kept.length;
  const out = { looked, problems: kept, limits: rest > 0 ? [...limits, note('limit-more', { n: rest })] : limits };
  const bad = problems.filter((p) => p.weight === 'wrong').length;
  if (bad > 0) return { result: 'failed', why: note('why-wrong', { n: bad }), ...out };
  if (counted === 0) return { result: 'inconclusive', why: note('why-nothing'), ...out };
  if (problems.length > 0) return { result: 'inconclusive', why: note('why-look', { n: problems.length }), ...out };
  return { result: 'passed', why: note('why-clean'), ...out };
}

export const couldNot = (message: string, code = 'why-could-not'): Judged => ({ result: 'blocked', why: note(code, { message }), looked: [], problems: [], limits: [] });

/* ---------- Layout ---------- */

export interface LayoutFacts {
  /** Visible elements that were measured. */
  elements: number;
  controls: number;
  /** How far the page can be pushed sideways, in pixels. */
  sideways: number;
  widest?: string;
  clipped: Array<{ text: string; element: string }>;
  covered: Array<{ name: string; element: string; by: string }>;
  small: Array<{ name: string; element: string; size: string }>;
  brokenImages: string[];
  images: number;
  rawText: string[];
}

export function judgeLayout(facts: LayoutFacts): Judged {
  const problems: CheckProblem[] = [];
  if (facts.sideways > 1) problems.push(wrong('ui-sideways', { px: facts.sideways }, facts.widest));
  for (const image of facts.brokenImages) problems.push(wrong('ui-broken-image', { src: image }));
  for (const one of facts.covered) problems.push(wrong('ui-covered', { name: one.name, by: one.by }, one.element));
  for (const text of facts.rawText) problems.push(wrong('ui-raw-text', { text }));
  for (const one of facts.clipped) problems.push(look('ui-clipped', { text: one.text }, one.element));
  for (const one of facts.small) problems.push(look('ui-small', { name: one.name, size: one.size }, one.element));
  return judged(problems, [note('looked-elements', { n: facts.elements }), note('looked-controls', { n: facts.controls }), note('looked-images', { n: facts.images })], [note('limit-one-width'), note('limit-taste')], facts.elements);
}

/* ---------- Accessibility ---------- */

export interface RuleHit {
  id: string;
  impact: string | null;
  help: string;
  /** One line of markup per element. */
  nodes: string[];
}
export interface AccessibilityFacts {
  engine: string;
  passes: number;
  violations: RuleHit[];
  /** Rules the engine could not decide alone. */
  unsure: RuleHit[];
}

export function judgeAccessibility(facts: AccessibilityFacts): Judged {
  const problems: CheckProblem[] = [];
  for (const hit of facts.violations) {
    const make = hit.impact === 'critical' || hit.impact === 'serious' ? wrong : look;
    problems.push(make('a11y-rule', { help: hit.help, rule: hit.id, n: hit.nodes.length }, hit.nodes[0]));
  }
  const limits = [note('limit-a11y-machine')];
  // Not a finding: the engine says it does not know. It is said, and it does not decide the answer.
  if (facts.unsure.length > 0) limits.push(note('limit-a11y-unsure', { n: facts.unsure.length, rules: facts.unsure.map((hit) => hit.id).slice(0, 8).join(', ') }));
  return judged(problems, [note('looked-rules', { n: facts.passes + facts.violations.length + facts.unsure.length, engine: facts.engine })], limits, facts.passes + facts.violations.length);
}

/* ---------- Console ---------- */

export interface ConsoleFacts {
  /** Errors the page wrote or threw, the site's own only. */
  errors: string[];
  /** Files and calls of the site itself that did not arrive. */
  failedRequests: Array<{ what: string; status: number }>;
  /** False when the watch began after the page had already started. */
  fromStart: boolean;
  watchedMs: number;
  /** Errors of other sites' parts of the page. They are counted, not judged. */
  foreign: number;
}

export function judgeConsole(facts: ConsoleFacts): Judged {
  const seen = new Map<string, number>();
  for (const error of facts.errors) seen.set(error, (seen.get(error) ?? 0) + 1);
  const problems = [...seen].map(([text, n]) => wrong(n > 1 ? 'console-error-times' : 'console-error', n > 1 ? { text, n } : { text }));
  for (const request of facts.failedRequests) problems.push(wrong('console-request', { what: request.what, status: request.status || '-' }));
  const limits = [note('limit-console-load')];
  if (facts.foreign > 0) limits.push(note('limit-console-foreign', { n: facts.foreign }));
  if (!facts.fromStart) limits.push(note('limit-console-late'));
  // A quiet page proves nothing when the watch began late.
  return judged(problems, [note('looked-watch', { seconds: (facts.watchedMs / 1000).toFixed(1) })], limits, facts.fromStart ? 1 : 0);
}

/* ---------- Links ---------- */

export interface LinkAnswer {
  name: string;
  href: string;
  /** "ok", "gone" (404, 410, or a place that is not on the page), "error" (5xx), or "unknown" (refused, timed out, asks to sign in). */
  state: 'ok' | 'gone' | 'error' | 'unknown';
  detail: string;
}
export interface LinkFacts {
  checked: LinkAnswer[];
  /** Links to other websites: never opened. */
  foreign: number;
  /** Links that are an action (sign out, delete) or that the site asks visitors like us not to open. */
  skipped: number;
  /** Links left out because the page has too many. */
  overLimit: number;
  /** Links not asked for any more, because the ones before them got no answer at all. */
  unanswered?: number;
}

export function judgeLinks(facts: LinkFacts): Judged {
  const problems: CheckProblem[] = [];
  for (const link of facts.checked) {
    if (link.state === 'gone') problems.push(wrong('link-gone', { name: link.name, href: link.href, detail: link.detail }));
    if (link.state === 'error') problems.push(wrong('link-error', { name: link.name, href: link.href, detail: link.detail }));
    if (link.state === 'unknown') problems.push(look('link-unknown', { name: link.name, href: link.href, detail: link.detail }));
  }
  const limits: Note[] = [];
  if (facts.foreign > 0) limits.push(note('limit-links-foreign', { n: facts.foreign }));
  if (facts.skipped > 0) limits.push(note('limit-links-skipped', { n: facts.skipped }));
  if (facts.overLimit > 0) limits.push(note('limit-links-over', { n: facts.overLimit }));
  if (facts.unanswered) limits.push(note('limit-links-unanswered', { n: facts.unanswered }));
  return judged(problems, [note('looked-links', { n: facts.checked.length })], limits, facts.checked.length);
}

/** The links check of a page without any link. That is no answer about the page: it counts neither for it nor against it. */
export const hasNoLinks = (check: { kind: CheckKind } & Pick<Judged, 'why' | 'limits'>): boolean => check.kind === 'links' && check.why.code === 'why-nothing' && check.limits.length === 0;

/* ---------- Arabic ---------- */

export interface ArabicFacts {
  lang: string;
  dir: string;
  /** Letters on the screen, by script. */
  arabicLetters: number;
  latinLetters: number;
  texts: number;
  /** Arabic blocks laid out from left to right. */
  leftToRight: Array<{ text: string; element: string }>;
  /** Arabic letters pulled apart by letter spacing. */
  spaced: Array<{ text: string; element: string }>;
  /** Text whose letters were lost on the way ("???", "Ø§Ù"). */
  broken: string[];
  foreign: string[];
  /** Both kinds of digits on one page. */
  digits: { arabic: number; western: number };
}

/** An Arabic page says so itself, or is mostly written in Arabic. */
export const isArabicPage = (facts: Pick<ArabicFacts, 'lang' | 'arabicLetters' | 'latinLetters'>): boolean => facts.lang.toLowerCase().startsWith('ar') || (facts.arabicLetters >= 40 && facts.arabicLetters > facts.latinLetters);

export function judgeArabic(facts: ArabicFacts): Judged {
  const looked = [note('looked-texts', { n: facts.texts }), note('looked-letters', { arabic: facts.arabicLetters, latin: facts.latinLetters })];
  const limits = [note('limit-arabic-meaning')];
  const problems: CheckProblem[] = facts.broken.map((text) => wrong('ar-broken', { text }));
  if (!isArabicPage(facts)) {
    if (problems.length > 0) return judged(problems, looked, limits, facts.texts);
    return { result: 'inconclusive', why: note('why-not-arabic', { lang: facts.lang || '-' }), looked, problems: [], limits };
  }
  if (facts.dir !== 'rtl') problems.push(wrong('ar-page-direction', { dir: facts.dir || 'ltr' }));
  if (!facts.lang.toLowerCase().startsWith('ar')) problems.push(wrong('ar-lang', { lang: facts.lang || '-' }));
  for (const one of facts.spaced) problems.push(wrong('ar-spaced', { text: one.text }, one.element));
  // One wrong page direction makes every block wrong; it is said once.
  if (facts.dir === 'rtl') for (const one of facts.leftToRight) problems.push(wrong('ar-block-direction', { text: one.text }, one.element));
  for (const text of facts.foreign) problems.push(look('ar-foreign', { text }));
  if (facts.digits.arabic > 0 && facts.digits.western > 0) problems.push(look('ar-digits', { arabic: facts.digits.arabic, western: facts.digits.western }));
  return judged(problems, looked, limits, facts.texts);
}

/* ---------- Speed ---------- */

export interface LoadTimes {
  /** First text or picture on the screen, in milliseconds. */
  first?: number;
  /** The biggest part on the screen. */
  biggest?: number;
  /** Everything loaded. */
  loaded: number;
  /** How much the page jumped while loading (0 is still). */
  jump?: number;
  bytes?: number;
  requests?: number;
}

/** The limits Google publishes for "good" and "poor" (web.dev/articles/vitals, defining-core-web-vitals-thresholds). */
export const SPEED_LIMITS = { first: { good: 1800, poor: 3000 }, biggest: { good: 2500, poor: 4000 }, jump: { good: 0.1, poor: 0.25 } } as const;
export const SPEED_LOADS = 5;

export function median(numbers: readonly number[]): number {
  const sorted = [...numbers].sort((a, b) => a - b);
  const half = Math.floor(sorted.length / 2);
  return sorted.length === 0 ? Number.NaN : sorted.length % 2 === 1 ? (sorted[half] ?? 0) : ((sorted[half - 1] ?? 0) + (sorted[half] ?? 0)) / 2;
}

export function judgeSpeed(loads: readonly LoadTimes[], lab: boolean): Judged {
  const limits = [note('limit-speed-here'), note('limit-speed-published')];
  if (lab) limits.push(note('limit-speed-frame'));
  const looked: Note[] = [note('looked-loads', { n: loads.length })];
  const problems: CheckProblem[] = [];
  let decided = 0;
  const values = (key: keyof LoadTimes): number[] => loads.flatMap((load) => load[key] ?? []);
  for (const key of ['first', 'biggest', 'jump'] as const) {
    const all = values(key);
    if (all.length === 0) continue;
    const show = (n: number): string => (key === 'jump' ? n.toFixed(2) : String(Math.round(n)));
    const mid = median(all);
    looked.push(note(`speed-${key}`, { median: show(mid), min: show(Math.min(...all)), max: show(Math.max(...all)), n: all.length }));
    // Fewer than three loads say nothing about how the page usually behaves.
    if (all.length < 3) continue;
    // A page that never drew anything has not jumped either: only a paint that was seen lets it pass.
    if (key !== 'jump') decided++;
    const { good, poor } = SPEED_LIMITS[key];
    if (mid > poor) problems.push(wrong(`speed-${key}-poor`, { median: show(mid), limit: show(poor) }));
    else if (mid > good) problems.push(look(`speed-${key}-middle`, { median: show(mid), good: show(good), poor: show(poor) }));
  }
  const all = values('loaded');
  if (all.length > 0) looked.push(note('speed-loaded', { median: Math.round(median(all)), min: Math.round(Math.min(...all)), max: Math.round(Math.max(...all)), n: all.length }));
  const bytes = values('bytes');
  if (bytes.length > 0) looked.push(note('speed-weight', { kb: Math.round(median(bytes) / 1024), requests: Math.round(median(values('requests'))) }));
  const result = judged(problems, looked, limits, decided);
  return result.why.code === 'why-nothing' ? { ...result, why: note('why-few-loads', { n: loads.length }) } : result;
}

/* ---------- Visual change ---------- */

export interface VisualFacts {
  /** False when no picture has been accepted for this page and width yet. */
  hasBefore: boolean;
  sameSize?: boolean;
  before?: string;
  now?: string;
  /** Pixels compared, and how many are different. */
  pixels: number;
  changed: number;
  /** The most changed pixels that stand together in one small square: a changed digit is few pixels, but all in one place. */
  together?: number;
  /** The whole height of a page that was too long for the picture. */
  cutFrom?: number;
  /** Pixels that differ between two pictures taken one after the other: the page moves by itself there. */
  moving: number;
}

/** Below this share a difference is drawing noise (a hair of anti-aliasing), not a change. */
export const VISUAL_NOISE = 0.0005;
/** This many changed pixels in one small square are a change, however long the page is. */
export const VISUAL_SPOT = 20;

export function judgeVisual(facts: VisualFacts): Judged {
  const looked = [note('looked-pixels', { n: facts.pixels })];
  const limits = [note('limit-visual-meaning'), ...(facts.cutFrom ? [note('limit-visual-cut', { height: facts.cutFrom })] : []), ...(facts.moving > 0 ? [note('limit-visual-moving', { percent: share(facts.moving, facts.pixels) })] : [])];
  if (!facts.hasBefore) return { result: 'inconclusive', why: note('why-no-picture'), looked, problems: [], limits };
  if (facts.pixels > 0 && facts.moving / facts.pixels > 0.2) return { result: 'inconclusive', why: note('why-moving', { percent: share(facts.moving, facts.pixels) }), looked, problems: [], limits };
  const problems: CheckProblem[] = [];
  if (facts.sameSize === false) problems.push(wrong('visual-size', { before: facts.before ?? '', now: facts.now ?? '' }));
  if (facts.pixels > 0 && (facts.changed / facts.pixels > VISUAL_NOISE || (facts.together ?? 0) >= VISUAL_SPOT)) problems.push(wrong('visual-changed', { percent: share(facts.changed, facts.pixels), n: facts.changed }));
  const result = judged(problems, looked, limits, facts.pixels);
  return result.result === 'failed' ? { ...result, why: note('why-visual') } : result;
}

const share = (part: number, whole: number): string => (whole > 0 ? ((part / whole) * 100).toFixed(part / whole < 0.01 ? 2 : 1) : '0');

/* ---------- API ---------- */

export interface ApiFacts {
  status: number;
  type: string;
  tookMs: number;
  body: string;
  /** The answer was longer than what is read. */
  cut: boolean;
}

/** Walks "items.0.name" inside a JSON value. */
export function valueAt(value: unknown, path: string): { found: boolean; value?: unknown } {
  let at: unknown = value;
  for (const key of path.split('.').filter(Boolean)) {
    if (typeof at !== 'object' || at === null || !Object.hasOwn(at, key)) return { found: false };
    at = (at as Record<string, unknown>)[key];
  }
  return { found: true, value: at };
}

/** What was expected, so that two checks of one address can be told apart. */
export const expectedNote = (expected: ApiExpectation): Note =>
  note('looked-expected', { what: [String(expected.status), ...(expected.contains ? [`"${expected.contains}"`] : []), ...(expected.field ? [`${expected.field}${expected.equals === undefined ? '' : ` = "${expected.equals}"`}`] : [])].join(', ') });

export function judgeApi(facts: ApiFacts, expected: ApiExpectation): Judged {
  const problems: CheckProblem[] = [];
  let compared = 1;
  if (facts.status !== expected.status) problems.push(wrong('api-status', { status: facts.status, expected: expected.status }));
  if (expected.contains) {
    compared++;
    if (!facts.body.includes(expected.contains)) problems.push((facts.cut ? look : wrong)(facts.cut ? 'api-text-cut' : 'api-text', { text: expected.contains }));
  }
  let json: { ok: true; value: unknown } | { ok: false } = { ok: false };
  try {
    json = { ok: true, value: JSON.parse(facts.body) as unknown };
  } catch {
    // Said below, only where JSON was needed or promised.
  }
  if (expected.field) {
    compared++;
    const at = json.ok ? valueAt(json.value, expected.field) : { found: false };
    if (!json.ok) problems.push((facts.cut ? look : wrong)(facts.cut ? 'api-json-cut' : 'api-json', { type: facts.type || '-' }));
    else if (!at.found) problems.push(wrong('api-field-missing', { field: expected.field }));
    else if (expected.equals !== undefined) {
      const actual = typeof at.value === 'string' ? at.value : JSON.stringify(at.value);
      if (actual !== expected.equals) problems.push(wrong('api-field', { field: expected.field, actual: actual.slice(0, 200), expected: expected.equals }));
    }
  } else if (/\bjson\b/i.test(facts.type) && !json.ok && !facts.cut && facts.body !== '') problems.push(wrong('api-json', { type: facts.type }));
  return judged(problems, [note('looked-answer', { status: facts.status, ms: Math.round(facts.tookMs), type: facts.type || '-' }), note('looked-compared', { n: compared })], [note('limit-api-read')], 1);
}
