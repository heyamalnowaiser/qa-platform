import { bareProfile } from '@qa/authoring';
import { safeVariant, type AppMap, type AppProfile, type Locale } from '@qa/core';
import type { Finding, SiteData, SiteProjectInfo } from '@qa/explorer';
import { lexiconFromMap, type Lexicon } from '@qa/language';
import { suggestScenarios, suggestSiteScenarios, type Scenario } from '@qa/scenarios';
import { isLocal, localApi, LocalWorkspaceStore } from './local';
import { PROFILES, profileById, shippedMap } from './profiles';
import { BrowserStore } from './storage';
import { WorkspaceStore } from './workspace';

/** One browser session: the user's saved work, the app being tested and what is known about it. */
export const store = new BrowserStore();
/** In the local app saved work lives in a folder on this computer; on the public site, in the browser. */
export const localStore = isLocal ? new LocalWorkspaceStore() : null;
export const workspace = new WorkspaceStore(localStore ?? store);
store.onOther = (key) => workspace.refresh(key);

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
/**
 * The same demo page with the switches the Lab has now. A test made from a bug report has to be run with the bug
 * on and with the bug off, so it follows the shop that is open, not the one it was written on.
 */
export function onThisVariant(path: string): string {
  const [, base = '', query = '', route = ''] = /^([^?#]*)(?:\?([^#]*))?(#.*)?$/.exec(path) ?? [];
  const kept = query.split('&').filter((part) => part !== '' && !/^(?:bugs|ui|latency)=/.test(part));
  const all = [...kept, ...(demoVariant ? [demoVariant] : [])].join('&');
  return `${base}${all ? `?${all}` : ''}${route}`;
}
const withVariant = (base: AppProfile): AppProfile => (demoVariant ? { ...base, variant: demoVariant } : base);

let profile: AppProfile = withVariant(profileById(new URLSearchParams(typeof location === 'undefined' ? '' : location.search).get('app') ?? store.get('app') ?? ''));

/* ---------- Website projects (local app only) ---------- */

export interface OpenProject {
  info: SiteProjectInfo;
  site: SiteData | null;
}

let projects: SiteProjectInfo[] = [];
let project: OpenProject | null = null;

export const allProjects = (): SiteProjectInfo[] => projects;
export const currentProject = (): OpenProject | null => project;

/** Reads what the local app keeps: the projects and the saved work. Does nothing on the public site. */
export async function bootLocal(): Promise<void> {
  if (!isLocal || !localStore) return;
  const state = await localApi.state();
  projects = state.projects;
  localStore.load('workspace', state.demoWorkspace, state.demoRevision);
  workspace.open(null);
  const wanted = store.get('project');
  if (wanted && projects.some((entry) => entry.id === wanted)) await openProject(wanted);
}

export async function openProject(id: string): Promise<void> {
  if (!localStore) return;
  // What is still on its way to the disk belongs to what is read now.
  await localStore.settled(`workspace:${id}`);
  const data = await localApi.project(id);
  project = { info: data.project, site: data.site };
  projects = projects.some((entry) => entry.id === id) ? projects.map((entry) => (entry.id === id ? data.project : entry)) : [...projects, data.project];
  localStore.load(`workspace:${id}`, data.workspace, data.revision);
  workspace.open(id);
  store.set('project', id);
}

/** Back to the demo apps. */
export function closeProject(): void {
  project = null;
  store.remove('project');
  workspace.open(null);
}

export function forgetProject(id: string): void {
  projects = projects.filter((entry) => entry.id !== id);
  if (project?.info.id === id) closeProject();
}

/** What exploring just drew replaces what was kept for the open project. */
export function rememberSite(site: SiteData, info?: SiteProjectInfo): void {
  if (!project) return;
  project = { info: info ?? { ...project.info, explored: true, pages: site.profile.pages.length, locale: site.map.locale }, site };
  projects = projects.map((entry) => (entry.id === project?.info.id ? project.info : entry));
}

export function updateProjectInfo(info: SiteProjectInfo): void {
  projects = projects.map((entry) => (entry.id === info.id ? info : entry));
  if (project?.info.id === info.id) project = { ...project, info };
}

export const currentProfile = (): AppProfile => (project ? (project.site?.profile ?? bareProfile(project.info)) : profile);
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
const siteScenarios = new WeakMap<AppMap, Map<string, Scenario[]>>();

const slot = (appId: string, locale: Locale): string => `${appId}:${locale}`;

export function rememberExploration(appId: string, locale: Locale, result: Explored): void {
  explored.set(slot(appId, locale), result);
}

export function explorationOf(appId: string, locale: Locale): Explored | undefined {
  return explored.get(slot(appId, locale));
}

export function mapFor(app: AppProfile, locale: Locale): AppMap | undefined {
  // A website has one map whatever language the interface is in: the site's words are the site's.
  if (project && app.id === project.info.id) return project.site?.map;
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
  if (project && app.id === project.info.id) {
    // Worded in the interface language, so one list per language.
    const key = `${project.info.id}:${locale}`;
    let mine = siteScenarios.get(map)?.get(key);
    if (!mine) {
      mine = suggestSiteScenarios(app, map, locale);
      siteScenarios.set(map, (siteScenarios.get(map) ?? new Map<string, Scenario[]>()).set(key, mine));
    }
    return mine;
  }
  let list = scenarios.get(map);
  if (!list) {
    list = suggestScenarios(app, map, locale);
    scenarios.set(map, list);
  }
  return list;
}
