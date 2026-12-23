import { pagePath, toWesternDigits, type AppMap, type AppProfile, type Driver, type Locale, type MapState, type PageSurvey, type Step, type SurveyIssue } from '@qa/core';
import { candidate, understand, type DraftStep } from '@qa/language';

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

export type FindingCode = SurveyIssue['code'] | 'dead-control' | 'blank-screen' | 'flow-broken';

export interface Finding {
  code: FindingCode;
  detail: string;
  stateId: string;
  pageId: string;
  /** Steps from a fresh start that show the problem. */
  path: PathStep[];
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
  onProgress?: (progress: { actions: number; states: number; last: string }) => void;
  shouldStop?: () => boolean;
}

export interface ExploreResult {
  map: AppMap;
  findings: Finding[];
}

export const DEFAULT_LIMITS: ExploreLimits = { maxActions: 400, maxStates: 120, depth: 2 };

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

function amount(text: string): number | null {
  const match = /-?\d+(?:[.,]\d+)?/.exec(toWesternDigits(text).replace(/(\d),(\d{3})/g, '$1$2'));
  if (!match) return null;
  const sign = /[-\u2212]\s*\d/.test(text) ? -1 : 1;
  return sign * Math.abs(Number(match[0].replace(',', '.')));
}

/** General checks on labelled amounts: nothing negative, and total = subtotal - discount when all three are shown. */
function moneyIssues(survey: PageSurvey): SurveyIssue[] {
  const issues: SurveyIssue[] = [];
  const byConcept = new Map<string, number>();
  for (const pair of survey.values) {
    const value = amount(pair.value);
    if (value === null) continue;
    if (value < 0) issues.push({ code: 'negative-amount', detail: `${pair.label}: ${pair.value}` });
    const ids = candidate(pair.label).ids;
    for (const concept of ['TOTAL', 'SUBTOTAL', 'DISCOUNT']) if (ids.size === 1 && ids.has(concept)) byConcept.set(concept, value);
  }
  const total = byConcept.get('TOTAL');
  const subtotal = byConcept.get('SUBTOTAL');
  const discount = byConcept.get('DISCOUNT');
  if (total !== undefined && subtotal !== undefined && discount !== undefined && Math.abs(subtotal - Math.abs(discount) - total) > 0.011) {
    issues.push({ code: 'sum-mismatch', detail: `${subtotal} - ${Math.abs(discount)} != ${total}` });
  }
  return issues;
}

function macroSeeds(profile: AppProfile, locale: Locale): Array<{ label: string; path: PathStep[] }> {
  const seeds: Array<{ label: string; path: PathStep[] }> = [];
  for (const macro of profile.macros) {
    const phrase = macro.phrases[locale][0];
    if (!phrase) continue;
    const counts = phrase.text.includes('{n}') ? [1, 2] : [0];
    for (const count of counts) {
      const u = understand(phrase.text.replace('{n}', String(count)), { profile, locale });
      const steps = u.parts.flatMap((part) => (part.status === 'ok' ? part.steps : []));
      const path = steps.filter((s): s is Extract<DraftStep, { kind: 'open' | 'click' | 'fill' }> => s.kind === 'open' || s.kind === 'click' || s.kind === 'fill').map((s) => ({ ...s }) as PathStep);
      if (path.length > 0) seeds.push({ label: count ? `${macro.id} x${count}` : macro.id, path });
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
    survey.issues = [...survey.issues.filter((i) => i.code !== 'console-error'), ...errors, ...moneyIssues(survey)];
    return survey;
  };

  const report = (code: FindingCode, detail: string, state: MapState, path: PathStep[]): void => {
    const id = `${code}|${detail}`;
    if (seenFinding.has(id)) return;
    seenFinding.add(id);
    findings.push({ code, detail, stateId: state.id, pageId: state.pageId, path });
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

  const record = (survey: PageSurvey, path: PathStep[], depth: number): { state: MapState; fresh: boolean } => {
    const key = shape(survey);
    const known = byShape.get(key);
    if (known) {
      // Keep every text and value ever seen on this screen, so nothing learnt is lost.
      const merge = (into: string[], from: string[]): void => from.forEach((item) => !into.includes(item) && into.push(item));
      merge(known.survey.texts, survey.texts);
      for (const pair of survey.values) if (!known.survey.values.some((v) => v.label === pair.label && v.value === pair.value)) known.survey.values.push(pair);
      for (const issue of survey.issues) report(issue.code, issue.detail, known, path);
      return { state: known, fresh: false };
    }
    const state: MapState = { id: `st${map.states.length + 1}`, pageId: pageIdOf(profile, survey.url), path, survey };
    byShape.set(key, state);
    map.states.push(state);
    for (const issue of survey.issues) report(issue.code, issue.detail, state, path);
    if (survey.headings.length === 0 && survey.texts.length === 0 && survey.buttons.length + survey.links.length + survey.fields.length === 0) report('blank-screen', survey.url, state, path);
    if (depth < limits.depth) queue.push({ state, depth });
    return { state, fresh: true };
  };

  const stopped = (): boolean => {
    if (options.shouldStop?.() || map.actions >= limits.maxActions || map.states.length >= limits.maxStates) {
      map.truncated = true;
      return true;
    }
    return false;
  };

  /* Starting points: the start page, every known page, every known flow, and every page after each flow. */
  const source = '';
  const open = (pageId: string): PathStep => ({ kind: 'open', source, pageId, path: pagePath(profile, pageId, locale) });
  const pages = profile.pages.filter((p) => !options.focusPageId || p.id === options.focusPageId);
  const seeds: Array<{ label: string; path: PathStep[] }> = [{ label: 'start', path: [] }, ...pages.map((p) => ({ label: p.id, path: [open(p.id)] }))];
  const flows = macroSeeds(profile, locale);
  for (const seed of flows) {
    if (!options.focusPageId) seeds.push(seed);
    for (const page of pages) seeds.push({ label: `${seed.label} > ${page.id}`, path: [...seed.path, open(page.id)] });
  }
  // Two flows in a row reach screens that neither reaches alone (logged in with a full cart).
  for (const first of flows) {
    for (const second of flows) {
      if (first.label.split(' ')[0] === second.label.split(' ')[0]) continue;
      for (const page of pages) seeds.push({ label: `${first.label} > ${second.label} > ${page.id}`, path: [...first.path, ...second.path, open(page.id)] });
    }
  }
  for (const seed of seeds) {
    if (stopped()) break;
    map.actions++;
    const survey = await visit(seed.path);
    options.onProgress?.({ actions: map.actions, states: map.states.length, last: seed.label });
    if (!survey) {
      const start = map.states[0];
      if (start) report('flow-broken', seed.label, start, seed.path);
      continue;
    }
    record(survey, seed.path, 0);
  }

  /* From every new screen: press each button and link once, and try each allowed demo value. */
  while (queue.length > 0 && !stopped()) {
    const next = queue.shift();
    if (!next) break;
    const { state, depth } = next;
    const from = state.survey;
    type Action = { steps: PathStep[]; label: string; transition: AppMap['transitions'][number]['action']; isButton: boolean };
    const actions: Action[] = [];
    for (const name of [...from.buttons, ...from.links]) {
      actions.push({ steps: [{ kind: 'click', source, target: { name } }], label: name, transition: { kind: 'click', name }, isButton: from.buttons.includes(name) });
    }
    for (const field of from.fields) {
      const input = profile.inputs?.find((i) => i.field[locale] === field.name);
      if (!input || !field.submit) continue;
      for (const value of input.values) {
        actions.push({
          steps: [{ kind: 'fill', source, target: { name: field.name }, value }, { kind: 'click', source, target: { name: field.submit } }],
          label: `${field.name} = ${value}`,
          transition: { kind: 'fill', field: field.name, value, submit: field.submit },
          isButton: false,
        });
      }
    }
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
      // A button that changes nothing on a screen with no message yet is suspicious; repeating a message is not.
      if (!changed && action.isButton && from.messages.length === 0) report('dead-control', action.label, state, path);
    }
  }
  return { map, findings };
}
