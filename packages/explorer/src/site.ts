import { addressShape, cleanAddress, isActionAddress, isFileAddress, routeOf, type AppMap, type AppProfile, type Driver, type Locale, type MapState, type MapTransition, type PageDef, type PageLink, type PageSurvey, type SurveyIssue } from '@qa/core';
import type { Finding } from './explore';

/**
 * Explores a real website by reading only. It opens a page, reads what is on it, and follows
 * the links it finds to other pages of the same site. It never presses a button, never fills
 * a field and never sends a form: on a site that belongs to someone else, exploring must not
 * change anything. What it draws is the same kind of map the Lab uses, so suggestions, the
 * sentence engine and the no-typing builder all work from it. Rule-based; no AI.
 */

export interface SiteTarget {
  /** The project id; it becomes the profile id. */
  id: string;
  name: string;
  /** The site root, for example "https://example.com/". */
  origin: string;
  /** Where the user asked to start, as a path from the root ("" for the root itself). */
  startPath: string;
  locale: Locale;
}

export interface SiteExploreOptions {
  /** How many pages to open at most. */
  maxPages?: number;
  /** How many look-alike pages (same address shape) to open. */
  perShape?: number;
  /** A pause between pages, so the site is not hurried. */
  pauseMs?: number;
  /** Says whether a path may be visited (the site's robots.txt). The start page the user named is always visited. */
  allowed?: (path: string) => boolean;
  /** Called after each page is read; exploring waits for it, so a caller can take a picture of that page. */
  onProgress?: (progress: { pages: number; queued: number; last: string }) => void | Promise<void>;
  shouldStop?: () => boolean;
}

export type SiteStop = 'done' | 'limit' | 'stopped' | 'bot-check';

export interface SiteExploreResult {
  profile: AppProfile;
  map: AppMap;
  findings: Finding[];
  /** Why exploring ended. "bot-check": the site asked for a human check, so nothing more was opened. */
  stop: SiteStop;
  /** Links that were seen and deliberately not followed, counted by reason. */
  skipped: { otherSite: number; action: number; file: number; robots: number; alike: number; failed: number };
  /** How many single problems were seen before the same cause on several pages was folded into one finding. */
  rawFindings: number;
}

const CAPS = { links: 150, buttons: 80, texts: 80, headings: 40, values: 60, fields: 60, rows: 40, messages: 20 } as const;
/** The checks that mean the same on any site. Checks about money or flows need the app's own profile. */
const REPORTED: ReadonlySet<SurveyIssue['code']> = new Set(['unnamed-control', 'unlabelled-field', 'image-without-alt', 'duplicate-id', 'raw-text', 'wrong-direction', 'console-error']);
/** How many different causes of one kind are reported, and how many examples and pages each one lists. */
const PER_CODE = 12;
const EXAMPLES = 3;
const SEEN_ON = 6;

/**
 * What makes two problems the same cause. A page template that draws forty picture links with no
 * name is one cause, not forty: the element's shape is compared without where each one leads.
 * An error message is compared without the changing tail of an address and without numbers.
 */
function causeOf(issue: { code: string; detail: string; element?: string }): string {
  if (issue.code === 'console-error') return issue.detail.replace(/\?[^\s"')]*/g, '').replace(/\d+/g, '#');
  // Where an element leads and what it is called differ from one to the next; having an id or not is not a different problem either.
  if (issue.element && (issue.code === 'unnamed-control' || issue.code === 'unlabelled-field' || issue.code === 'image-without-alt')) return issue.element.replace(/\s(href|src|id|name)="[^"]*"/g, '');
  // Texts that look like leftovers are the same cause when they have the same shape: ten site names in a list of sources are one finding.
  if (issue.code === 'raw-text') {
    if (/^\{\{[\s\S]*\}\}$/.test(issue.detail)) return '{{...}}';
    if (/^[\p{L}\p{N}_-]+(\.[\p{L}\p{N}_-]+)+$/u.test(issue.detail)) return 'name.name';
  }
  return issue.detail;
}

/** A message that names the page it was seen on says "this page" instead: the address is where it was seen, not what went wrong. */
function withoutOwnAddress(text: string, address: string | undefined): string {
  if (!address) return text;
  const escaped = address.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return text.replace(new RegExp(`${escaped}(?=['"\\s)]|$)`, 'g'), '(this page)');
}

/**
 * Several different ids repeated on one and the same page are one cause: a block of that page was
 * drawn twice. An id repeated across pages stays its own finding (a part of the site's frame).
 */
function mergeRepeatedIds(findings: Finding[]): Finding[] {
  const byPage = new Map<string, Finding[]>();
  for (const finding of findings) {
    if (finding.code !== 'duplicate-id' || finding.pages !== 1 || !finding.seenOn?.[0]) continue;
    byPage.set(finding.seenOn[0], [...(byPage.get(finding.seenOn[0]) ?? []), finding]);
  }
  const dropped = new Set<Finding>();
  for (const group of byPage.values()) {
    const [first, ...rest] = group;
    if (!first || rest.length === 0) continue;
    first.count = group.reduce((sum, finding) => sum + (finding.count ?? 1), 0);
    first.evidence = group.flatMap((finding) => finding.evidence).slice(0, EXAMPLES);
    first.detail = `${first.detail} and ${rest.length} more ids on the same page`;
    for (const finding of rest) dropped.add(finding);
  }
  return findings.filter((finding) => !dropped.has(finding));
}

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

function hash(text: string): string {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(36);
}

const bare = (host: string): string => host.toLowerCase().replace(/^www\./, '');
/** Two spellings of one page are one page: a trailing slash, and the root route of a hash router ("#/"). */
const sameKey = (address: string): string => address.replace(/#!?\/?$/, '').replace(/\/(?=$|[?#])/, '');

/** A link that only jumps to a place inside a page ("#content"), not a route of a hash router ("#/cart"). */
const isAnchor = (href: string): boolean => /#(?![!/])[^#]+$/.test(href);
/** What a page shows, for telling that two addresses show the very same page. */
const lookOf = (survey: PageSurvey): string => JSON.stringify([survey.title, survey.headings, survey.buttons, survey.links, survey.fields.map((field) => field.name), survey.texts.slice(0, 20)]);

function capped(survey: PageSurvey, route: string): PageSurvey {
  return {
    ...survey,
    url: route,
    buttons: survey.buttons.slice(0, CAPS.buttons),
    links: survey.links.slice(0, CAPS.links),
    fields: survey.fields.slice(0, CAPS.fields),
    headings: survey.headings.slice(0, CAPS.headings),
    messages: survey.messages.slice(0, CAPS.messages),
    values: survey.values.slice(0, CAPS.values),
    texts: survey.texts.slice(0, CAPS.texts),
    ...(survey.rows ? { rows: survey.rows.slice(0, CAPS.rows) } : {}),
  };
}

/** A page title without the site's name hanging off it ("Contact - Example" gives "Contact"). */
function shortTitle(title: string, siteName: string): string {
  const parts = title.split(/\s+[|\-\u2013\u2014\u00B7:]\s+/).map((part) => part.trim()).filter(Boolean);
  if (parts.length <= 1) return title.trim();
  const own = parts.filter((part) => part.toLowerCase() !== siteName.toLowerCase());
  return (own[0] ?? parts[0] ?? title).trim();
}

/** What people call the first page of any website, whatever its own title says. */
const HOME_NAMES: Record<Locale, readonly string[]> = { en: ['home', 'home page', 'homepage', 'main page'], ar: ['\u0627\u0644\u0631\u0626\u064A\u0633\u064A\u0629', '\u0627\u0644\u0635\u0641\u062D\u0629 \u0627\u0644\u0631\u0626\u064A\u0633\u064A\u0629'] };
const sameName = (name: string): string => name.replace(/[\s,\u060C;\u061B]+/g, ' ').trim().toLowerCase();

/**
 * The page names of a website the way people write them in a sentence. A comma ends a part of a sentence, so a name
 * that has one is also there without it, and that one goes first: it is what the platform itself writes. The first page of
 * the site also answers to "home page", unless another page has that name. Doing it twice changes nothing.
 */
export function withSpokenNames(profile: AppProfile): AppProfile {
  const home = profile.pages.find((page) => page.route === '') ?? profile.pages.find((page) => page.id === profile.startPageId);
  const taken = (locale: Locale, name: string, page: PageDef): boolean => profile.pages.some((other) => other !== page && other.names[locale].some((one) => sameName(one) === sameName(name)));
  const names = (page: PageDef, locale: Locale): string[] => {
    const own = page.names[locale];
    const [first = ''] = own;
    const spoken = first.replace(/\s*[,\u060C;\u061B]+\s*/g, ' ').trim();
    // The other pages keep the same name with a comma in mind, so this asks only about the name without one.
    const plain = spoken !== '' && spoken !== first && !profile.pages.some((other) => other !== page && other.names[locale].includes(spoken));
    const extra = page === home && !HOME_NAMES[locale].some((name) => taken(locale, name, page)) ? HOME_NAMES[locale] : [];
    return [...new Set([...(plain ? [spoken] : []), ...own, ...extra])];
  };
  return { ...profile, pages: profile.pages.map((page) => ({ ...page, names: { en: names(page, 'en'), ar: names(page, 'ar') } })) };
}

interface Visit {
  address: string;
  route: string;
  pageId: string;
  stateId: string;
  survey: PageSurvey;
  links: PageLink[];
  /** What other pages call the link that leads here. */
  calledBy: string[];
}

export async function exploreSite(driver: Driver, site: SiteTarget, options: SiteExploreOptions = {}): Promise<SiteExploreResult> {
  if (!driver.survey || !driver.links) throw new Error('This driver cannot read a page, so it cannot explore');
  const maxPages = options.maxPages ?? 8;
  const perShape = options.perShape ?? 2;
  const origin = new URL(site.origin);
  const start = cleanAddress(new URL(site.startPath, origin).href);
  if (!start) throw new Error('The start address is not a web address');

  const skipped = { otherSite: 0, action: 0, file: 0, robots: 0, alike: 0, failed: 0 };
  const visits: Visit[] = [];
  const findings: Finding[] = [];
  const perCode = new Map<string, number>();
  const groups = new Map<string, { finding: Finding; routes: Set<string>; examples: Set<string> }>();
  let rawFindings = 0;
  const queue: Array<{ address: string; name: string }> = [{ address: start, name: '' }];
  const queued = new Set<string>([sameKey(start)]);
  const shapes = new Map<string, number>();
  const names = new Map<string, string[]>();
  /** Addresses that showed the very same page as one already read, and the page they showed. */
  const sameAs = new Map<string, Visit>();
  const looks = new Map<string, Visit>();
  let stop: SiteStop = 'done';
  let opened = 0;
  /** Pages in a row that the site never answered for. Each one takes its full waiting time. */
  let silent = 0;

  const idOf = (address: string): string => (sameKey(address) === sameKey(start) ? 'home' : `p-${hash(sameKey(address))}`);
  /** One finding per cause: the first place it was seen, how often, on which pages, and what was seen as evidence. */
  const report = (issue: SurveyIssue | { code: Finding['code']; detail: string; element?: string }, visit: { stateId: string; pageId: string; route: string; address?: string }): void => {
    rawFindings++;
    const detail = issue.code === 'console-error' ? withoutOwnAddress(issue.detail, visit.address) : issue.detail;
    const shown = issue.element ?? detail;
    const key = `${issue.code}|${issue.code === 'blank-screen' || issue.code === 'page-unreachable' ? detail : causeOf({ ...issue, detail })}`;
    const known = groups.get(key);
    if (known) {
      known.finding.count = (known.finding.count ?? 1) + 1;
      known.routes.add(`/${visit.route}`);
      known.finding.pages = known.routes.size;
      known.finding.seenOn = [...known.routes].slice(0, SEEN_ON);
      // Evidence is a few different examples, each with the page it was seen on.
      if (known.examples.size < EXAMPLES && !known.examples.has(shown)) {
        known.examples.add(shown);
        known.finding.evidence.push(`${shown} (on /${visit.route})`);
      }
      return;
    }
    const count = perCode.get(issue.code) ?? 0;
    if (count >= PER_CODE) return;
    perCode.set(issue.code, count + 1);
    const finding: Finding = { code: issue.code as Finding['code'], detail: shown, stateId: visit.stateId, pageId: visit.pageId, path: [{ kind: 'open', source: '', pageId: visit.pageId, path: visit.route }], evidence: [`${shown} (on /${visit.route})`], basis: 'general', count: 1, pages: 1, seenOn: [`/${visit.route}`] };
    groups.set(key, { finding, routes: new Set([`/${visit.route}`]), examples: new Set([shown]) });
    findings.push(finding);
  };

  while (queue.length > 0) {
    if (options.shouldStop?.()) {
      stop = 'stopped';
      break;
    }
    if (visits.length >= maxPages || silent >= 3) {
      stop = 'limit';
      break;
    }
    const next = queue.shift();
    if (!next) break;
    const route = routeOf(next.address);
    const pageId = idOf(next.address);
    const stateId = `s${visits.length + 1}`;
    if (opened > 0 && options.pauseMs) await sleep(options.pauseMs);
    try {
      if (opened === 0) await driver.reset(route);
      opened++;
      const observed = await driver.perform({ id: 'open', kind: 'open', source: '', pageId, path: route });
      if (observed.status === 'held') {
        // The site wants a person here. Exploring ends; nothing is retried and nothing is worked around.
        if (observed.note.code === 'bot-check') {
          stop = 'bot-check';
          break;
        }
        skipped.otherSite++;
        continue;
      }
      if (observed.status !== 'ok') {
        skipped.failed++;
        continue;
      }
      const survey = capped(await driver.survey(), route);
      // A second address for a page already read ("/" and "/index.html", or a redirect) is not a second page.
      const twin = looks.get(lookOf(survey));
      if (twin) {
        sameAs.set(sameKey(next.address), twin);
        skipped.alike++;
        continue;
      }
      const links = await driver.links();
      const visit: Visit = { address: next.address, route, pageId, stateId, survey, links, calledBy: names.get(sameKey(next.address)) ?? [] };
      visits.push(visit);
      silent = 0;
      looks.set(lookOf(survey), visit);
      await options.onProgress?.({ pages: visits.length, queued: queue.length, last: survey.title || route || '/' });

      for (const issue of survey.issues) if (REPORTED.has(issue.code)) report(issue, visit);
      if (survey.headings.length + survey.texts.length + survey.buttons.length + survey.links.length + survey.fields.length === 0) report({ code: 'blank-screen', detail: route || '/' }, visit);

      for (const link of links) {
        const address = cleanAddress(link.href);
        if (!address) continue;
        const key = sameKey(address);
        const known = names.get(key) ?? [];
        if (link.name && !isAnchor(link.href) && !known.includes(link.name) && known.length < 4) names.set(key, [...known, link.name]);
        if (queued.has(key)) continue;
        const url = new URL(address);
        if (bare(url.host) !== bare(origin.host)) {
          skipped.otherSite++;
          continue;
        }
        if (isActionAddress(address)) {
          skipped.action++;
          continue;
        }
        if (isFileAddress(address)) {
          skipped.file++;
          continue;
        }
        if (options.allowed && !options.allowed(`${url.pathname}${url.search}`)) {
          skipped.robots++;
          continue;
        }
        const shape = addressShape(address);
        const alike = shapes.get(shape) ?? 0;
        if (alike >= perShape) {
          skipped.alike++;
          continue;
        }
        shapes.set(shape, alike + 1);
        queued.add(key);
        queue.push({ address, name: link.name });
      }
    } catch (error) {
      // The person stopped it, and that closed the page in the middle of a step: no fault of the site.
      if (options.shouldStop?.()) {
        stop = 'stopped';
        break;
      }
      if (visits.length === 0) throw error;
      skipped.failed++;
      silent = /did not answer within/.test(String(error)) ? silent + 1 : 0;
      report({ code: 'page-unreachable', detail: `${route || '/'}: ${String(error instanceof Error ? error.message : error).split('\n')[0] ?? ''}`.slice(0, 200) }, { stateId: visits[0]?.stateId ?? 's1', pageId: visits[0]?.pageId ?? 'home', route: visits[0]?.route ?? '' });
    }
  }
  if (stop === 'done' && queue.length > 0) stop = 'limit';

  // A title every page shares is the site's name, not the page's: it names a page only when nothing else does.
  const titles = new Map<string, number>();
  for (const visit of visits) titles.set(shortTitle(visit.survey.title, site.name), (titles.get(shortTitle(visit.survey.title, site.name)) ?? 0) + 1);
  const taken = new Set<string>();
  const pages: PageDef[] = visits.map((visit) => {
    const title = shortTitle(visit.survey.title, site.name);
    const others = [...sameAs].filter(([, shown]) => shown === visit).flatMap(([key]) => names.get(key) ?? []);
    const rest = [visit.survey.headings[0] ?? '', ...(names.get(sameKey(visit.address)) ?? []), ...others];
    const own = [...((titles.get(title) ?? 0) > 1 && rest.some((name) => name.trim().length > 0) ? [] : [title]), ...rest].map((name) => name.trim()).filter((name) => name.length > 0 && name.length <= 80);
    const unique = [...new Set(own)].slice(0, 5);
    let list = unique.length > 0 ? unique : [visit.route || site.name];
    // Two pages must not answer to the same first name: a name no earlier page took goes first, or the address is added.
    if (taken.has(list[0] ?? '')) {
      const free = list.find((name) => !taken.has(name));
      list = free ? [free, ...list.filter((name) => name !== free)] : [`${list[0] ?? ''} (${visit.route || '/'})`.slice(0, 80), ...list];
    }
    taken.add(list[0] ?? '');
    return { id: visit.pageId, route: visit.route, names: { en: list, ar: list } };
  });
  const profile = withSpokenNames({ id: site.id, names: { en: site.name, ar: site.name }, basePath: '', startPageId: visits[0]?.pageId ?? 'home', pages: pages.length > 0 ? pages : [{ id: 'home', route: routeOf(start), names: { en: [site.name], ar: [site.name] } }], macros: [] });

  const states: MapState[] = visits.map((visit) => ({ id: visit.stateId, pageId: visit.pageId, path: [{ kind: 'open', source: '', pageId: visit.pageId, path: visit.route }], survey: visit.survey }));
  const byAddress = new Map(visits.map((visit) => [sameKey(visit.address), visit]));
  const transitions: MapTransition[] = [];
  for (const visit of visits) {
    const targets = new Map<string, Set<string>>();
    for (const link of visit.links) {
      const address = cleanAddress(link.href);
      const to = address ? (byAddress.get(sameKey(address)) ?? sameAs.get(sameKey(address))) : undefined;
      if (!to || isAnchor(link.href) || !visit.survey.links.includes(link.name)) continue;
      targets.set(link.name, (targets.get(link.name) ?? new Set()).add(to.stateId));
    }
    // A name that leads to two different pages from the same screen says nothing certain, so it is left out.
    for (const [name, to] of targets) if (to.size === 1) transitions.push({ from: visit.stateId, to: [...to][0] ?? visit.stateId, action: { kind: 'click', name }, newMessages: [], changed: true });
  }
  const map: AppMap = { appId: site.id, locale: site.locale, states, transitions, actions: opened, truncated: stop !== 'done' };
  return { profile, map, findings: mergeRepeatedIds(findings), stop, skipped, rawFindings };
}

/* ---------- What the local app keeps about a website: shared by its server and its pages ---------- */

/** One website the user named. */
export interface SiteProject {
  id: string;
  name: string;
  /** The site root, for example "https://example.com/". */
  origin: string;
  /** Where exploring and tests start, as a path from the root. */
  startPath: string;
  /** "ask": every step that would send data waits for the user's approval. "allow": the user said this site may be changed. */
  writes: 'ask' | 'allow';
  createdAt: number;
}

export interface SiteProjectInfo extends SiteProject {
  explored: boolean;
  pages: number;
  locale: Locale | null;
  /** A sign-in the user made themselves is kept on this computer for this site. */
  hasSession: boolean;
}

/** What the last exploring of a site drew. */
export interface SiteData {
  profile: AppProfile;
  map: AppMap;
  findings: Finding[];
  stop: SiteStop;
  skipped: SiteExploreResult['skipped'];
  /** How many single problems were seen before grouping. Missing in data saved by an older version. */
  rawFindings?: number;
  exploredAt: number;
  /** A picture of the first page, as a data URL. */
  shot?: string;
}
