import { safeVariant, type AppMap, type AppProfile, type Locale } from '@qa/core';
import type { Finding } from '@qa/explorer';
import { lexiconFromMap, type Lexicon } from '@qa/language';
import { suggestScenarios, type Scenario } from '@qa/scenarios';
import { PROFILES, profileById, shippedMap } from './profiles';
import { BrowserStore } from './storage';
import { WorkspaceStore } from './workspace';

/** One browser session: the user's saved work, the app being tested and what is known about it. */
export const store = new BrowserStore();
export const workspace = new WorkspaceStore(store);

/**
 * The demo apps have switches for their seeded bugs (?bugs=B4), harmless UI changes (?ui=H2)
 * and response time (?latency=450). Put the same switches on the Lab's own address and the
 * Lab tests that variant; the generated code opens the same one.
 */
function readVariant(): string | undefined {
  if (typeof location === 'undefined') return undefined;
  const query = new URLSearchParams(location.search);
  return safeVariant(
    ['bugs', 'ui', 'latency']
      .filter((name) => query.has(name))
      .map((name) => `${name}=${query.get(name) ?? ''}`)
      .join('&'),
  );
}

export const demoVariant = readVariant();
const withVariant = (base: AppProfile): AppProfile => (demoVariant ? { ...base, variant: demoVariant } : base);

let profile: AppProfile = withVariant(profileById(new URLSearchParams(typeof location === 'undefined' ? '' : location.search).get('app') ?? store.get('app') ?? ''));

export const currentProfile = (): AppProfile => profile;
export const allProfiles = (): AppProfile[] => PROFILES;

export function selectProfile(id: string): void {
  profile = withVariant(profileById(id));
  store.set('app', profile.id);
}

interface Explored {
  map: AppMap;
  findings: Finding[];
}

/** Maps drawn by exploring in this session replace the shipped ones until the page is reloaded. */
const explored = new Map<string, Explored>();
const lexicons = new WeakMap<AppMap, Lexicon>();
const scenarios = new WeakMap<AppMap, Scenario[]>();

const slot = (appId: string, locale: Locale): string => `${appId}:${locale}`;

export function rememberExploration(appId: string, locale: Locale, result: Explored): void {
  explored.set(slot(appId, locale), result);
}

export function explorationOf(appId: string, locale: Locale): Explored | undefined {
  return explored.get(slot(appId, locale));
}

export function mapFor(app: AppProfile, locale: Locale): AppMap | undefined {
  return explored.get(slot(app.id, locale))?.map ?? shippedMap(app.id, locale);
}

export function lexiconFor(app: AppProfile, locale: Locale): Lexicon | undefined {
  const map = mapFor(app, locale);
  if (!map) return undefined;
  let lexicon = lexicons.get(map);
  if (!lexicon) {
    lexicon = lexiconFromMap(map);
    lexicons.set(map, lexicon);
  }
  return lexicon;
}

export function scenariosFor(app: AppProfile, locale: Locale): Scenario[] {
  const map = mapFor(app, locale);
  if (!map) return [];
  let list = scenarios.get(map);
  if (!list) {
    list = suggestScenarios(app, map, locale);
    scenarios.set(map, list);
  }
  return list;
}
