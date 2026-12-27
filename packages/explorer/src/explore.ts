import { amountOf as amount, counterOf, familyOf, hideSecrets, moneyRole as roleOf, pagePath, rateIn, toWesternDigits, typedVariants, type AppMap, type AppProfile, type Driver, type Locale, type MapState, type PageSurvey, type MacroDef, type Step, type SurveyIssue } from '@qa/core';
import { understand, type DraftStep } from '@qa/language';

/**
 * Explores an app like a careful tester: it visits every page the profile
 * knows, runs the flows the profile knows, presses every button once from
 * each new screen, and tries the demo values the profile allows. It records
 * every distinct screen and how to reach it again, and reports what looks
 * wrong using general checks only. Rule-based; no AI.
 *
 * It is safe by design: it only drives the driver it is given (the demo apps
 * in this release), never leaves the app's base path, and stops at its limits.
 */

export type FindingCode =
  | SurveyIssue['code']
  | 'dead-control'
  | 'blank-screen'
  | 'flow-broken'
  | 'count-mismatch'
  | 'count-jump'
  | 'wrong-item'
  | 'no-confirmation'
  | 'repeat-changed'
  | 'invalid-accepted'
  | 'empty-accepted'
  | 'format-refused'
  | 'ending-missing'
  | 'guest-allowed'
  | 'lost-on-reload'
  | 'page-unreachable'
  | 'wrong-page'
  | 'odd-answer'
  | 'wrong-refusal'
  | 'no-heading'
  | 'empty-page'
  | 'differs-from-good';

/**
 * Where a finding comes from, so nobody mistakes one kind for another:
 * - general: a rule that holds for any app (sums, counts, the item you chose, a made-up code);
 * - profile: the app profile says how a known flow ends, and it did not end that way;
 * - known-good: a difference from a map recorded earlier from a good version of the same app.
 */
export type FindingBasis = 'general' | 'profile' | 'known-good';

export interface Finding {
  code: FindingCode;
  detail: string;
  stateId: string;
  pageId: string;
  /** Steps from a fresh start that show the problem. */
  path: PathStep[];
  /** What the screen showed when the problem was seen: its messages and labelled values. */
  evidence: string[];
  basis: FindingBasis;
  /** Set when one cause was seen more than once and reported once: how many times in all, and on how many pages. */
  count?: number;
  pages?: number;
  /** The pages that showed it, as paths ("/" for the first page), a few at most. */
  seenOn?: string[];
}

export type PathStep = MapState['path'][number];

export interface ExploreLimits {
  maxActions: number;
  maxStates: number;
  /** How many presses deep to go from each starting point. */
  depth: number;
}

export interface ExploreOptions extends Partial<ExploreLimits> {
  /** Only explore from this page (a guided run). */
  focusPageId?: string;
  /** How long the screen must stay unchanged before it is read, and how often to look. */
  quietMs?: number;
  pollMs?: number;
  /**
   * A map recorded earlier from a version of this app that is known to be good. Only pass one that
   * really is: every difference from it is reported, marked "known-good", never as a general finding.
   */
  knownGood?: AppMap;
  onProgress?: (progress: { actions: number; states: number; last: string }) => void;
  shouldStop?: () => boolean;
}

export interface ExploreResult {
  map: AppMap;
  findings: Finding[];
}

export const DEFAULT_LIMITS: ExploreLimits = { maxActions: 600, maxStates: 120, depth: 2 };

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

function shape(survey: PageSurvey): string {
  const flat = (items: string[]): string => items.map((item) => toWesternDigits(item).replace(/\d+/g, '#')).sort().join('|');
  return [survey.url.replace(/\?[^#]*/, ''), flat(survey.buttons), flat(survey.links), flat(survey.fields.map((f) => f.name)), flat(survey.headings), flat(survey.messages), flat(survey.values.map((v) => v.label))].join('\u0001');
}

function textOf(survey: PageSurvey): string {
  return [...survey.headings, ...survey.messages, ...survey.texts, ...survey.values.map((v) => `${v.label}=${v.value}`), ...survey.buttons, ...survey.links].join('\u0001');
}

function pageIdOf(profile: AppProfile, url: string): string {
  const hash = url.includes('#') ? url.slice(url.indexOf('#')) : '';
  const page = profile.pages.find((p) => (p.route || '#/') === (hash || '#/')) ?? profile.pages.find((p) => p.route === hash);
  return page?.id ?? `other:${hash || '/'}`;
}

const isMoney = (text: string): boolean => amount(text) !== null && /\p{L}/u.test(text);
const isCount = (text: string): boolean => /^\d+$/.test(toWesternDigits(text).trim());
const near = (a: number, b: number): boolean => Math.abs(a - b) <= 0.011;

function families(survey: PageSurvey): Map<string, string[]> {
  const out = new Map<string, string[]>();
  for (const name of [...survey.buttons, ...survey.links]) {
    const hit = familyOf(name);
    if (hit) out.set(hit.family, [...(out.get(hit.family) ?? []), hit.item]);
  }
  return out;
}

/** How many things a list of rows holds: the sum of its quantity column when it has one, else its rows. */
function listed(rows: string[][]): number {
  const counts = rows.map((cells) => cells.filter(isCount));
  return counts.every((cells) => cells.length === 1) ? counts.reduce((sum, cells) => sum + Number(toWesternDigits(cells[0] ?? '0')), 0) : rows.length;
}

/** What a screen showed, as plain lines a person can read next to a finding. */
function seen(survey: PageSurvey): string[] {
  return [...survey.messages, ...survey.values.map((pair) => `${pair.label}: ${pair.value}`)].slice(0, 8);
}

/**
 * General checks on one screen: nothing negative; what is left to pay = the amount before - what is
 * taken off; the listed rows add up to the amount before; a percentage a message states is really
 * the one applied.
 */
function screenIssues(survey: PageSurvey): SurveyIssue[] {
  const issues: SurveyIssue[] = [];
  const byRole = new Map<string, Array<{ label: string; value: number }>>();
  const amounts: number[] = [];
  for (const pair of survey.values) {
    const value = amount(pair.value);
    if (value === null) continue;
    if (value < 0) issues.push({ code: 'negative-amount', detail: `${pair.label}: ${pair.value}` });
    if (isMoney(pair.value)) amounts.push(value);
    const role = roleOf(pair.label);
    if (role) byRole.set(role, [...(byRole.get(role) ?? []), { label: pair.label, value }]);
  }
  const one = (role: string): { label: string; value: number } | undefined => (byRole.get(role)?.length === 1 ? byRole.get(role)?.[0] : undefined);
  const result = one('result');
  const base = one('base');
  const minus = one('minus');
  if (result && base && minus && !near(base.value - Math.abs(minus.value), result.value)) {
    issues.push({ code: 'sum-mismatch', detail: `${base.value} - ${Math.abs(minus.value)} != ${result.value}` });
  }
  const rows = survey.rows ?? [];
  const rowAmounts = rows.map((cells) => {
    const money = cells.filter(isMoney);
    return money.length > 0 ? amount(money[money.length - 1] ?? '') : null;
  });
  // The rows add up to the amount before anything is taken off; with nothing taken off, that is the amount to pay itself.
  const whole = base ?? (byRole.has('minus') ? undefined : result);
  if (whole && rows.length > 0 && rowAmounts.every((value) => value !== null)) {
    const sum = rowAmounts.reduce<number>((total, value) => total + (value ?? 0), 0);
    if (!near(sum, whole.value)) issues.push({ code: 'sum-mismatch', detail: `${rowAmounts.join(' + ')} != ${whole.label}: ${whole.value}` });
  }
  for (const message of survey.messages) {
    const rate = rateIn(message);
    const positive = amounts.filter((value) => value > 0);
    if (rate === null || positive.length < 2) continue;
    if (!positive.some((part) => positive.some((whole) => part !== whole && near(part, whole * rate)))) issues.push({ code: 'percent-mismatch', detail: message });
  }
  return issues;
}

/** A value that is certainly not the right one, of the same kind. */
function wrongValue(value: string): string {
  if (/^\d+$/.test(value)) return value.replace(/\d$/, (digit) => String((Number(digit) + 1) % 10));
  return `${value}x`;
}

const MADE_UP = 'QA-ZZ-00000';

interface Seed {
  label: string;
  path: PathStep[];
  macro?: MacroDef;
  /** How many times a counted flow is done; 0 for a plain flow. */
  count?: number;
  /** Only looked at (its screen is checked and kept in the map); nothing is pressed from it. */
  lookOnly?: boolean;
}

function macroSeeds(profile: AppProfile, locale: Locale): Seed[] {
  const seeds: Seed[] = [];
  for (const macro of profile.macros) {
    const phrase = macro.phrases[locale][0];
    if (!phrase) continue;
    const most = phrase.text.includes('{n}') ? Math.max(2, macro.each?.[locale].length ?? 2) : 0;
    for (let count = most ? 1 : 0; count <= most; count++) {
      const u = understand(phrase.text.replace('{n}', String(count)), { profile, locale });
      const steps = u.parts.flatMap((part) => (part.status === 'ok' ? part.steps : []));
      const path = steps.filter((s): s is Extract<DraftStep, { kind: 'open' | 'click' | 'fill' }> => s.kind === 'open' || s.kind === 'click' || s.kind === 'fill').map((s) => ({ ...s }) as PathStep);
      if (path.length > 0) seeds.push({ label: count ? `${macro.id} x${count}` : macro.id, path, macro, count });
    }
  }
  return seeds;
}

export async function explore(driver: Driver, profile: AppProfile, locale: Locale, options: ExploreOptions = {}): Promise<ExploreResult> {
  if (!driver.survey) throw new Error('This driver cannot survey a screen, so it cannot explore.');
  const limits: ExploreLimits = { maxActions: options.maxActions ?? DEFAULT_LIMITS.maxActions, maxStates: options.maxStates ?? DEFAULT_LIMITS.maxStates, depth: options.depth ?? DEFAULT_LIMITS.depth };
  const quietMs = options.quietMs ?? 300;
  const pollMs = options.pollMs ?? 60;
  const startPath = pagePath(profile, profile.startPageId, locale);
  const map: AppMap = { appId: profile.id, locale, states: [], transitions: [], actions: 0, truncated: false };
  const findings: Finding[] = [];
  const seenFinding = new Set<string>();
  const byShape = new Map<string, MapState>();
  const queue: Array<{ state: MapState; depth: number }> = [];
  /** Every screen looked at, with the way there: some checks need the whole picture. */
  const visits: Array<{ path: PathStep[]; survey: PageSurvey; state: MapState }> = [];
  const secret = new Set<string>();
  /** Each screen exactly as it was when first recorded: the map's copy also collects what later visits showed. */
  const pristine = new Map<string, PageSurvey>();

  /** Waits for the screen to stop changing, then reads it. Two identical readings in a row count as settled. */
  const settle = async (): Promise<PageSurvey> => {
    await sleep(quietMs);
    let survey = await driver.survey!();
    const errors: SurveyIssue[] = survey.issues.filter((i) => i.code === 'console-error');
    let last = shape(survey) + textOf(survey);
    for (let tries = 0; tries < 20; tries++) {
      await sleep(pollMs);
      survey = await driver.survey!();
      errors.push(...survey.issues.filter((i) => i.code === 'console-error'));
      const now = shape(survey) + textOf(survey);
      if (now === last) break;
      last = now;
    }
    survey.issues = [...survey.issues.filter((i) => i.code !== 'console-error'), ...errors, ...screenIssues(survey)];
    for (const field of survey.fields) if (field.secret) secret.add(field.name);
    return survey;
  };

  const report = (code: FindingCode, detail: string, state: MapState, path: PathStep[], survey: PageSurvey | null, basis: FindingBasis = 'general'): void => {
    const id = `${code}|${detail}`;
    if (seenFinding.has(id)) return;
    seenFinding.add(id);
    findings.push({ code, detail, stateId: state.id, pageId: state.pageId, path, evidence: survey ? seen(survey) : [], basis });
  };

  /** Replays a path from a clean start. Returns null when a step could not be done. */
  const visit = async (path: PathStep[]): Promise<PageSurvey | null> => {
    await driver.reset(startPath);
    for (const [i, draft] of path.entries()) {
      const observation = await driver.perform({ ...draft, id: `x${i + 1}` } as Step);
      if (observation.status !== 'ok') return null;
      // Typing changes nothing by itself; a click or a page change needs time to land.
      if (draft.kind !== 'fill') await sleep(quietMs);
    }
    return settle();
  };

  const stopped = (): boolean => {
    if (options.shouldStop?.() || map.actions >= limits.maxActions || map.states.length >= limits.maxStates) {
      map.truncated = true;
      return true;
    }
    return false;
  };

  /** One extra look for a check. It is counted, but it never adds a screen to the map. */
  const probe = async (path: PathStep[], label: string): Promise<PageSurvey | null> => {
    if (stopped()) return null;
    map.actions++;
    const survey = await visit(path);
    options.onProgress?.({ actions: map.actions, states: map.states.length, last: label });
    return survey;
  };

  /** A labelled whole number that has been seen to count the rows of its screen, and screens where it does not. */
  const counts = { held: new Set<string>(), off: [] as Array<{ key: string; detail: string; state: MapState; path: PathStep[]; survey: PageSurvey }> };

  const record = (survey: PageSurvey, path: PathStep[], depth: number): { state: MapState; fresh: boolean } => {
    const key = shape(survey);
    const known = byShape.get(key);
    let state = known;
    if (known) {
      // Keep every text and value ever seen on this screen, so nothing learnt is lost.
      const merge = (into: string[], from: string[]): void => from.forEach((item) => !into.includes(item) && into.push(item));
      merge(known.survey.texts, survey.texts);
      for (const pair of survey.values) if (!known.survey.values.some((v) => v.label === pair.label && v.value === pair.value)) known.survey.values.push(pair);
    } else {
      state = { id: `st${map.states.length + 1}`, pageId: pageIdOf(profile, survey.url), path, survey: { ...survey, texts: [...survey.texts], values: [...survey.values] } };
      byShape.set(key, state);
      map.states.push(state);
      pristine.set(state.id, survey);
      if (survey.headings.length === 0 && survey.texts.length === 0 && survey.buttons.length + survey.links.length + survey.fields.length === 0) report('blank-screen', survey.url, state, path, survey);
      if (depth < limits.depth) queue.push({ state, depth });
    }
    const at = state as MapState;
    for (const issue of survey.issues) report(issue.code, issue.detail, at, path, survey);
    visits.push({ path, survey, state: at });
    const rows = survey.rows ?? [];
    for (const pair of survey.values) {
      if (!isCount(pair.value) || rows.length === 0) continue;
      const id = `${at.pageId}|${pair.label}`;
      if (Number(toWesternDigits(pair.value)) === rows.length) counts.held.add(id);
      else counts.off.push({ key: id, detail: `${pair.label}: ${pair.value} / ${rows.length}`, state: at, path, survey });
    }
    return { state: at, fresh: !known };
  };

  /* Starting points: the start page, every known page, every known flow, and every page after each flow. */
  const source = '';
  const open = (pageId: string): PathStep => ({ kind: 'open', source, pageId, path: pagePath(profile, pageId, locale) });
  const click = (name: string): PathStep => ({ kind: 'click', source, target: { name } });
  const fill = (name: string, value: string): PathStep => ({ kind: 'fill', source, target: { name }, value });
  const pages = profile.pages.filter((p) => !options.focusPageId || p.id === options.focusPageId);
  const seeds: Seed[] = [{ label: 'start', path: [] }, ...pages.map((p) => ({ label: p.id, path: [open(p.id)] }))];
  const everyCount = macroSeeds(profile, locale);
  // One and two of a counted flow go everywhere; three and more are only looked at on each page (alone and after each flow that can succeed).
  const flows = everyCount.filter((seed) => (seed.count ?? 0) <= 2);
  for (const seed of flows) {
    if (!options.focusPageId) seeds.push(seed);
    for (const page of pages) seeds.push({ label: `${seed.label} > ${page.id}`, path: [...seed.path, open(page.id)] });
  }
  // Two flows in a row reach screens that neither reaches alone (logged in with a full cart).
  for (const first of flows) {
    for (const second of flows) {
      if (first.label.split(' ')[0] === second.label.split(' ')[0]) continue;
      if (!options.focusPageId) seeds.push({ label: `${first.label} > ${second.label}`, path: [...first.path, ...second.path] });
      for (const page of pages) seeds.push({ label: `${first.label} > ${second.label} > ${page.id}`, path: [...first.path, ...second.path, open(page.id)] });
    }
  }
  for (const seed of everyCount.filter((other) => (other.count ?? 0) > 2)) {
    for (const lead of [[] as PathStep[], ...flows.filter((other) => other.macro?.success).map((other) => other.path)]) {
      for (const page of pages) seeds.push({ label: `${seed.label} > ${page.id}`, path: [...lead, ...seed.path, open(page.id)], lookOnly: true });
    }
  }
  // The same thing twice in a row (the same item added again, the same doctor booked again), then every page: quantities and sums must still hold.
  for (const seed of flows.filter((other) => other.count === 1)) {
    const last = seed.path[seed.path.length - 1];
    if (!last || last.kind !== 'click' || options.focusPageId) continue;
    for (const lead of [[] as PathStep[], ...flows.filter((other) => other.macro?.success).map((other) => other.path)]) {
      for (const page of pages) seeds.push({ label: `${seed.label} again > ${page.id}`, path: [...lead, ...seed.path, last, open(page.id)], lookOnly: true });
    }
  }
  /** What each flow leads to when it is run alone; null when it cannot be run from a fresh start. */
  const alone = new Map<Seed, PageSurvey | null>();
  for (const seed of seeds) {
    if (stopped()) break;
    map.actions++;
    const survey = await visit(seed.path);
    options.onProgress?.({ actions: map.actions, states: map.states.length, last: seed.label });
    if (seed.macro) alone.set(seed, survey);
    if (survey) record(survey, seed.path, seed.lookOnly ? limits.depth : 0);
  }

  const shows = (survey: PageSurvey, text: string): boolean => [...survey.messages, ...survey.texts, ...survey.headings].some((line) => line.includes(text));
  const valuesOf = (survey: PageSurvey): string => survey.values.map((pair) => `${pair.label}=${pair.value}`).join('|');
  const answer = (survey: PageSurvey): string => `${survey.messages.join('|')}\u0001${valuesOf(survey)}`;
  const start = (): MapState | undefined => map.states[0];

  /* Known flows, changed one field at a time: an empty or wrong value must not get through, and a harmless way of typing the right value must. */
  if (!options.focusPageId) {
    const done = new Set<string>();
    for (const seed of flows) {
      const macro = seed.macro;
      const home = start();
      if (!macro || !home || done.has(macro.id) || stopped()) continue;
      done.add(macro.id);
      const wanted = macro.success?.[locale];
      const refusal = macro.failure?.[locale];
      // The profile says a guest must be turned away from this flow, and with which words.
      const guestText = macro.guest?.[locale];
      const asGuest = alone.get(seed);
      if (guestText && asGuest && !shows(asGuest, guestText)) report('guest-allowed', `${macro.id}: ${guestText}`, home, seed.path, asGuest, 'profile');
      let base = alone.get(seed) ?? null;
      let path = seed.path;
      if (!base) {
        // The flow needs something first (a cart with an item, a signed-in patient): find the shortest known lead-in.
        const others = flows.filter((other) => other.macro?.id !== macro.id);
        const leads = [...others.map((other) => other.path), ...others.flatMap((a) => others.filter((b) => b.macro?.id !== a.macro?.id).map((b) => [...a.path, ...b.path]))];
        for (const lead of leads) {
          base = await probe([...lead, ...seed.path], seed.label);
          if (base) {
            path = [...lead, ...seed.path];
            break;
          }
          if (stopped()) break;
        }
        if (!base) {
          if (!stopped()) report('flow-broken', seed.label, home, seed.path, null, 'profile');
          continue;
        }
      }
      if (wanted && !shows(base, wanted)) {
        report('ending-missing', `${macro.id}: ${wanted}`, home, path, base, 'profile');
        continue;
      }
      if (!wanted && refusal && !shows(base, refusal)) report('ending-missing', `${macro.id}: ${refusal}`, home, path, base, 'profile');
      if (!wanted) continue;
      /** What the flow said to a wrong value, field by field, when the profile knows the words of a refusal. */
      const refusals: Array<{ secret: boolean; right: boolean; name: string; path: PathStep[]; survey: PageSurvey }> = [];
      const fills = path.map((step, at) => ({ step, at })).filter((x): x is { step: Extract<PathStep, { kind: 'fill' }>; at: number } => x.step.kind === 'fill');
      const withValue = (at: number, value: string): PathStep[] => path.map((step, i) => (i === at && step.kind === 'fill' ? { ...step, value } : step));
      for (const { step, at } of fills) {
        const name = step.target.name;
        const empty = await probe(withValue(at, ''), `${seed.label}: ${name}`);
        if (empty && shows(empty, wanted)) report('empty-accepted', name, home, withValue(at, ''), empty);
        const wrong = await probe(withValue(at, wrongValue(step.value)), `${seed.label}: ${name}`);
        if (wrong && shows(wrong, wanted)) report('invalid-accepted', name, home, withValue(at, wrongValue(step.value)), wrong);
        else if (wrong && refusal) refusals.push({ secret: secret.has(name), right: shows(wrong, refusal), name, path: withValue(at, wrongValue(step.value)), survey: wrong });
        if (secret.has(name)) continue;
        for (const typed of typedVariants(step.value, { padded: true })) {
          const result = await probe(withValue(at, typed), `${seed.label}: ${name}`);
          if (result && !shows(result, wanted)) report('format-refused', `${name} = "${typed}"`, home, withValue(at, typed), result);
        }
      }
      // A wrong password must be answered with the words of the refusal. Other fields may have words of their own, so there one of them is enough.
      const judged = refusals.some((one) => one.secret) ? refusals.filter((one) => one.secret) : refusals;
      const off = judged.find((one) => !one.right);
      if (off && refusal && !judged.some((one) => one.right)) report('wrong-refusal', `${macro.id}, ${off.name}: ${refusal}`, home, off.path, off.survey, 'profile');
    }
  }

  /* State after a reload: what was done must still be there, unless the app keeps nothing on purpose. */
  if (driver.reload && profile.keepsStateOnReload !== false && !options.focusPageId) {
    const kept = (survey: PageSurvey): string => `${shape(survey)}\u0001${valuesOf(survey)}\u0001${(survey.rows ?? []).map((cells) => cells.join('|')).join('\u0002')}`;
    for (const seed of flows) {
      const home = start();
      const before = alone.get(seed);
      if (!before || !home || stopped()) continue;
      const again = await probe(seed.path, seed.label);
      if (!again) continue;
      await driver.reload();
      const after = await settle();
      // A message may rightly be gone after a reload; the data must not be.
      const strip = (survey: PageSurvey): PageSurvey => ({ ...survey, messages: [] });
      if (kept(strip(after)) !== kept(strip(again))) report('lost-on-reload', seed.label, home, seed.path, after);
    }
  }

  /** Where each known page really is when it is opened from a fresh start. */
  const opens = new Map<string, string>();
  for (const { path, survey } of visits) {
    const [only] = path;
    if (path.length === 1 && only?.kind === 'open') opens.set(only.pageId, pageIdOf(profile, survey.url));
  }
  /** What the app said to each press. */
  const answers: Array<{ from: MapState; name: string; path: PathStep[]; survey: PageSurvey; messages: string[] }> = [];

  /* From every new screen: press each button and link once, and try each allowed demo value. */
  const fieldsDone = new Set<string>();
  while (queue.length > 0 && !stopped()) {
    const next = queue.shift();
    if (!next) break;
    const { state, depth } = next;
    const from = pristine.get(state.id) ?? state.survey;
    type Action = { steps: PathStep[]; label: string; transition: AppMap['transitions'][number]['action']; isButton: boolean };
    const actions: Action[] = [];
    for (const name of [...from.buttons, ...from.links]) {
      actions.push({ steps: [click(name)], label: name, transition: { kind: 'click', name }, isButton: from.buttons.includes(name) });
    }
    for (const field of from.fields) {
      const input = profile.inputs?.find((i) => i.field[locale] === field.name);
      if (!input || !field.submit) continue;
      for (const value of input.values) {
        actions.push({ steps: [fill(field.name, value), click(field.submit)], label: `${field.name} = ${value}`, transition: { kind: 'fill', field: field.name, value, submit: field.submit }, isButton: false });
      }
    }
    const typed = new Map<string, PageSurvey>();
    for (const action of actions) {
      if (stopped()) break;
      map.actions++;
      const path = [...state.path, ...action.steps];
      const survey = await visit(path);
      options.onProgress?.({ actions: map.actions, states: map.states.length, last: action.label });
      if (!survey) continue;
      const changed = shape(survey) !== shape(from) || textOf(survey) !== textOf(from);
      const target = record(survey, path, depth + 1).state;
      const newMessages = survey.messages.filter((m) => !from.messages.includes(m));
      map.transitions.push({ from: state.id, to: target.id, action: action.transition, newMessages, changed });
      if (action.transition.kind === 'fill') typed.set(`${action.transition.field}\u0001${action.transition.value}`, survey);
      // A button that changes nothing on a screen with no message yet is suspicious; repeating a message is not.
      if (!changed && action.isButton && from.messages.length === 0) report('dead-control', action.label, state, path, survey);
      if (action.transition.kind !== 'click') continue;
      const name = action.transition.name;

      // A link or button that is called like a page opens that page, unless the page itself sends the visitor on.
      const named = profile.pages.find((page) => page.names[locale].some((one) => one.toLowerCase() === counterOf(name).base.toLowerCase()));
      const landed = pageIdOf(profile, survey.url);
      if (named && landed !== named.id && opens.get(named.id) === named.id && named.id !== pageIdOf(profile, from.url)) report('wrong-page', `${name}: ${landed}`, state, path, survey);
      answers.push({ from: state, name, path, survey, messages: newMessages });

      // The item you chose is the one that changes: "Remove: Dates box" must not take another row away.
      const hit = familyOf(name);
      if (hit) {
        const before = families(from).get(hit.family) ?? [];
        const after = families(survey).get(hit.family) ?? [];
        const gone = before.filter((item) => !after.includes(item));
        if (new Set(before).size >= 2 && after.includes(hit.item) && gone.length > 0) report('wrong-item', `${name} / ${hit.family}: ${gone[0]}`, state, path, survey);
      }
      // One press, one more: a counter in the menu must not jump by two.
      if (action.isButton) {
        for (const control of [...survey.buttons, ...survey.links]) {
          const now = counterOf(control);
          const was = [...from.buttons, ...from.links].map(counterOf).find((other) => other.base === now.base);
          if (was && now.count - was.count > 1) report('count-jump', `${name}: ${now.base} ${was.count} > ${now.count}`, state, path, survey);
        }
        // Something changed, but only in the menu: the person who pressed the button is told nothing.
        const same = (a: string[], b: string[]): boolean => a.join('\u0001') === b.join('\u0001');
        const quiet = survey.messages.length === 0 && from.messages.length === 0 && survey.url === from.url;
        const still = same(survey.buttons, from.buttons) && same(survey.headings, from.headings) && same(survey.texts, from.texts) && valuesOf(survey) === valuesOf(from) && same(survey.fields.map((f) => f.name), from.fields.map((f) => f.name));
        if (changed && quiet && still && !same(survey.links, from.links)) report('no-confirmation', name, state, path, survey);
      }
      // A number in the menu must match what the page it opens really lists.
      const counter = counterOf(name);
      const rows = survey.rows ?? [];
      if (!action.isButton && counter.count > 0 && rows.length > 0 && listed(rows) !== counter.count) report('count-mismatch', `${name} / ${listed(rows)}`, state, path, survey);
    }

    /* Each field that takes a code, once per page: the same code twice, a made-up code, nothing at all, and the same code typed another way. */
    for (const field of from.fields) {
      const input = profile.inputs?.find((i) => i.field[locale] === field.name);
      const id = `${state.pageId}|${field.name}`;
      if (!input || !field.submit || fieldsDone.has(id) || stopped()) continue;
      fieldsDone.add(id);
      const send = (value: string): PathStep[] => [fill(field.name, value), click(field.submit as string)];
      for (const value of input.values) {
        const once = typed.get(`${field.name}\u0001${value}`);
        if (!once) continue;
        if (valuesOf(once) !== valuesOf(from)) {
          const path = [...state.path, ...send(value), ...send(value)];
          const twice = await probe(path, `${field.name} = ${value} x2`);
          if (twice && valuesOf(twice) !== valuesOf(once)) report('repeat-changed', `${field.name} = ${value}`, state, path, twice);
        }
        if (field.secret) continue;
        for (const other of typedVariants(value, { padded: true })) {
          const path = [...state.path, ...send(other)];
          const result = await probe(path, `${field.name} = ${other}`);
          if (result && answer(result) !== answer(once)) report('format-refused', `${field.name} = "${other}"`, state, path, result);
        }
      }
      const madeUp = await probe([...state.path, ...send(MADE_UP)], `${field.name} = ${MADE_UP}`);
      if (madeUp && valuesOf(madeUp) !== valuesOf(from)) report('invalid-accepted', `${field.name} = ${MADE_UP}`, state, [...state.path, ...send(MADE_UP)], madeUp);
      const nothing = await probe([...state.path, ...send('')], `${field.name} = ""`);
      if (nothing && valuesOf(nothing) !== valuesOf(from)) report('empty-accepted', field.name, state, [...state.path, ...send('')], nothing);
    }
  }

  /* One of several buttons of a kind answers with the words of another action ("Added", "Added", "Removed"). */
  const familyWords = new Map<string, Map<string, Set<string>>>();
  for (const { name, messages } of answers) {
    const hit = familyOf(name);
    const said = messages[0];
    if (!hit || !said) continue;
    const words = familyWords.get(hit.family) ?? new Map<string, Set<string>>();
    familyWords.set(hit.family, words.set(said, (words.get(said) ?? new Set()).add(hit.item)));
  }
  for (const { from, name, path, survey, messages } of answers) {
    const hit = familyOf(name);
    const said = messages[0];
    if (!hit || !said) continue;
    const mine = familyWords.get(hit.family) ?? new Map<string, Set<string>>();
    const usual = [...mine].find(([words, items]) => words !== said && items.size >= 2 && !items.has(hit.item));
    const theirs = [...familyWords].some(([family, words]) => family !== hit.family && (words.get(said)?.size ?? 0) >= 2);
    if (usual && theirs && mine.get(said)?.size === 1) report('odd-answer', `${name}: "${said}"`, from, path, survey);
  }

  /* A page without a heading, or with nothing under it, where every other page has one. */
  const bases = visits.filter(({ path }) => path.length === 1 && path[0]?.kind === 'open');
  if (bases.length >= 3) {
    const everywhere = new Set(bases.map(({ survey }) => [...survey.buttons, ...survey.links, ...survey.texts, ...survey.messages]).reduce((all, one) => all.filter((item) => one.includes(item))));
    const bare = (survey: PageSurvey): boolean => survey.fields.length === 0 && survey.values.length === 0 && (survey.rows ?? []).length === 0 && [...survey.buttons, ...survey.links, ...survey.texts, ...survey.messages].every((item) => everywhere.has(item));
    const headless = bases.filter(({ survey }) => survey.headings.length === 0);
    const empty = bases.filter(({ survey }) => survey.headings.length > 0 && bare(survey));
    if (headless.length === 1) for (const { state, path, survey } of headless) report('no-heading', state.pageId, state, path, survey);
    if (empty.length === 1) for (const { state, path, survey } of empty) report('empty-page', state.pageId, state, path, survey);
  }

  /* With the whole picture: counts that stopped matching their rows, and items nobody chose. */
  for (const item of counts.off) if (counts.held.has(item.key)) report('count-mismatch', item.detail, item.state, item.path, item.survey);
  const universe = new Map<string, Set<string>>();
  for (const { survey } of visits) for (const [family, items] of families(survey)) universe.set(family, new Set([...(universe.get(family) ?? []), ...items]));
  // A list to choose from always offers the same items; a list of what was chosen changes with the choices.
  const offered = new Map<string, Set<string>>();
  for (const { survey } of visits) for (const [family, items] of families(survey)) offered.set(family, new Set([...(offered.get(family) ?? []), [...items].sort().join('\u0001')]));
  const fixed = (family: string): boolean => (offered.get(family)?.size ?? 0) === 1;
  for (const { path, survey, state } of visits) {
    const chosen = new Map<string, Set<string>>();
    for (const step of path) {
      const hit = step.kind === 'click' ? familyOf(step.target.name) : null;
      if (hit && fixed(hit.family)) chosen.set(hit.family, new Set([...(chosen.get(hit.family) ?? []), hit.item]));
    }
    const all = new Set([...chosen.values()].flatMap((items) => [...items]));
    for (const [family, picked] of chosen) {
      const known = universe.get(family) ?? new Set<string>();
      for (const [other, items] of families(survey)) {
        if (other === family || fixed(other) || !items.every((item) => known.has(item))) continue;
        const stranger = items.find((item) => !all.has(item));
        if (stranger) report('wrong-item', `${family}: ${[...picked].join(', ')} / ${other}: ${stranger}`, state, path, survey);
      }
    }
  }

  /* Differences from a map of a good version of the same app, when one was given. Always reported as such. */
  const good = options.knownGood;
  if (good && good.appId === profile.id && good.locale === locale && !options.focusPageId && !map.truncated) {
    const keyOf = (path: readonly PathStep[]): string => JSON.stringify(path.map((step) => (step.kind === 'open' ? ['open', step.pageId] : step.kind === 'click' ? ['click', step.target.name] : ['fill', step.target.name, step.value])));
    const mine = new Map(map.states.map((state) => [keyOf(state.path), state]));
    const byId = new Map(map.states.map((state) => [state.id, state]));
    const goodById = new Map(good.states.map((state) => [state.id, state]));
    for (const was of good.states) {
      const now = mine.get(keyOf(was.path));
      if (!now) continue;
      const shown = new Set([...now.survey.texts, ...now.survey.messages, ...now.survey.headings, ...now.survey.buttons, ...now.survey.links]);
      const missing = [...was.survey.messages, ...was.survey.texts, ...was.survey.buttons, ...was.survey.links].filter((text) => !shown.has(text));
      for (const text of missing.slice(0, 3)) report('differs-from-good', `- "${text}"`, now, now.path, now.survey, 'known-good');
      for (const pair of was.survey.values) {
        const same = now.survey.values.some((other) => other.label === pair.label && other.value === pair.value);
        const other = now.survey.values.find((candidate) => candidate.label === pair.label);
        if (!same) report('differs-from-good', `${pair.label}: ${pair.value} > ${other?.value ?? '-'}`, now, now.path, now.survey, 'known-good');
      }
    }
    const actionKey = (action: AppMap['transitions'][number]['action']): string => (action.kind === 'click' ? `click ${action.name}` : `fill ${action.field}=${action.value}`);
    const wasAfter = new Map<string, AppMap['transitions'][number]>();
    for (const transition of good.transitions) {
      const from = goodById.get(transition.from);
      if (from) wasAfter.set(`${keyOf(from.path)}|${actionKey(transition.action)}`, transition);
    }
    for (const transition of map.transitions) {
      const from = byId.get(transition.from);
      const to = byId.get(transition.to);
      const was = from ? wasAfter.get(`${keyOf(from.path)}|${actionKey(transition.action)}`) : undefined;
      const wasTo = was ? goodById.get(was.to) : undefined;
      if (!from || !to || !was || !wasTo) continue;
      const label = transition.action.kind === 'click' ? transition.action.name : `${transition.action.field} = ${transition.action.value}`;
      const path: PathStep[] = [...from.path, ...(transition.action.kind === 'click' ? [click(transition.action.name)] : [fill(transition.action.field, transition.action.value), click(transition.action.submit)])];
      if (was.newMessages.join('|') !== transition.newMessages.join('|')) report('differs-from-good', `${label}: "${was.newMessages.join(' / ')}" > "${transition.newMessages.join(' / ')}"`, to, path, to.survey, 'known-good');
      else if (shape(wasTo.survey) !== shape(to.survey)) report('differs-from-good', `${label}: ${wasTo.survey.headings[0] ?? wasTo.pageId}`, to, path, to.survey, 'known-good');
    }
  }
  // What was typed for a secret field never goes into a report. Done last: while exploring, screens are compared as they are.
  const typedSecrets = map.states.flatMap((state) => state.path.flatMap((step) => (step.kind === 'fill' && secret.has(step.target.name) ? [step.value] : [])));
  for (const finding of findings) {
    finding.detail = hideSecrets(finding.detail, typedSecrets);
    finding.evidence = finding.evidence.map((line) => hideSecrets(line, typedSecrets));
  }
  return { map, findings };
}
