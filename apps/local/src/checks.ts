import type { BrowserContext, Page, Request } from '@playwright/test';
import { CHECK_KINDS, couldNot, expectedNote, hasNoLinks, judgeAccessibility, judgeApi, judgeArabic, judgeConsole, judgeLayout, judgeLinks, judgeSpeed, judgeVisual, SPEED_LOADS, type ApiExpectation, type CheckKind, type CheckResult, type Judged, type LoadTimes } from '@qa/checks';
import type { Locale } from '@qa/core';
import { accessibilityOf, AGENT_GLOBAL, answered, arabicOf, botCheckIn, calm, ConsoleWatch, isAllowedHost, layoutOf, linksOf, maskSecrets, maskUrl, NoAnswer, picturesOfPage, PlaywrightDriver, SPEED_PROBE, speedOf, within, type BotSample } from '@qa/runner-playwright';
import { isRelativePath } from './guard';
import { comparePictures } from './picture-diff';
import type { Project, Store } from './store';

/** Page checks in a real browser, one page at a time, on the site the project names. Nothing is pressed and nothing is sent. */

export const WIDTHS = { desktop: { width: 1280, height: 800 }, phone: { width: 375, height: 812 } } as const;
export type WidthName = keyof typeof WIDTHS;

export interface CheckOrder {
  kinds: CheckKind[];
  /** A path inside the site. */
  path: string;
  size: WidthName;
  locale: Locale;
  /** The accepted picture to compare with, when there is one. */
  before?: string;
  api?: ApiExpectation;
  /** Nobody named these kinds, they are the usual ones. Then a check that is not meant for this page is left out. */
  unasked?: boolean;
}

export type CheckEvent = { type: 'checking'; kind: CheckKind } | { type: 'not-for-page'; kind: CheckKind } | { type: 'checked'; check: CheckResult };

export interface CheckTools {
  store: Store;
  agentSource: string;
  axeSource: string;
  /** A clean profile of the given size, with the sign-in saved for this site, if any. */
  context: (size: { width: number; height: number }) => Promise<BrowserContext>;
  /** Puts back what the saved sign-in keeps for one tab only. */
  prepareTab?: (page: Page) => Promise<() => Promise<void>>;
  allowed?: (path: string) => boolean;
  stopped: () => boolean;
  /** Registers what "stop" has to close. */
  onOpen: (close: () => Promise<void>) => void;
}

const text = (value: unknown, max: number): string | undefined => (typeof value === 'string' && value !== '' && value.length <= max ? value : undefined);

/** An order that came over the wire, checked field by field. */
export function checkOrder(value: Record<string, unknown>): CheckOrder | null {
  const kinds = Array.isArray(value.kinds) ? CHECK_KINDS.filter((kind) => (value.kinds as unknown[]).includes(kind)) : [];
  if (kinds.length === 0 || !isRelativePath(value.path)) return null;
  const order: CheckOrder = { kinds, path: value.path as string, size: value.size === 'phone' ? 'phone' : 'desktop', locale: value.locale === 'ar' ? 'ar' : 'en' };
  if (typeof value.before === 'string' && /^[a-z0-9][a-z0-9-]{0,59}$/.test(value.before)) order.before = value.before;
  if (typeof value.api === 'object' && value.api !== null) {
    const api = value.api as Record<string, unknown>;
    const status = Number(api.status ?? 200);
    if (!Number.isInteger(status) || status < 100 || status > 599) return null;
    const contains = text(api.contains, 500);
    const field = text(api.field, 200);
    const equals = typeof api.equals === 'string' && api.equals.length <= 500 ? api.equals : undefined;
    order.api = { status, ...(contains ? { contains } : {}), ...(field ? { field } : {}), ...(field && equals !== undefined ? { equals } : {}) };
  }
  return order;
}

/** The Arabic check of a page that is not Arabic, or the links check of a page without links, says nothing about the page. It is an answer only for someone who asked for it. */
export const doesNotApply = (order: CheckOrder, judged: Judged, kind?: CheckKind): boolean => order.unasked === true && (judged.why.code === 'why-not-arabic' || (kind !== undefined && hasNoLinks({ kind, ...judged })));

/** How long the work on an opened page may take. A page that is busy for ever would hold a check for ever. Links are asked for one by one. */
const WORK_MS = 120_000;
const LINKS_MS = 300_000;

let made = 0;
const newCheckId = (now: number): string => `ck-${now.toString(36)}-${(made++ % 1296).toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`;

/** Why the opened page cannot be judged, or null when it can. */
async function trouble(page: Page, status: number): Promise<Judged | null> {
  if (status >= 400) return couldNot(String(status), 'why-page-status');
  const bot = await page.evaluate((name) => (window as unknown as Record<string, { bot(): BotSample } | undefined>)[name]?.bot() ?? null, AGENT_GLOBAL).catch(() => null);
  return bot && botCheckIn(bot) === 'page' ? couldNot('', 'why-bot') : null;
}

/** The page itself, and not a frame in it. A window that is only opening has no frame yet, and asking for it throws. */
function isMainPage(request: Request): boolean {
  try {
    return request.isNavigationRequest() && !request.frame().parentFrame();
  } catch {
    return false;
  }
}

export async function runChecks(tools: CheckTools, project: Project, order: CheckOrder, send: (event: CheckEvent) => void): Promise<CheckResult[]> {
  const size = WIDTHS[order.size];
  const host = new URL(project.origin).host;
  const results: CheckResult[] = [];
  const finish = (kind: CheckKind, said: Judged, from: number, pictureIds?: CheckResult['pictureIds']): void => {
    const at = Date.now();
    const expected = kind === 'api' ? openly(order.api ?? { status: 200 }) : null;
    const judged = expected ? { ...said, looked: [...said.looked, expectedNote(expected)] } : said;
    const check: CheckResult = { id: newCheckId(at), kind, appId: project.id, locale: order.locale, address: maskUrl(order.path).replace(/^\//, ''), at, tookMs: at - from, where: 'local', width: size.width, ...judged, ...(expected ? { expected } : {}), ...(pictureIds ? { pictureIds } : {}) };
    results.push(check);
    send({ type: 'checked', check });
  };
  const problem = (error: unknown): Judged => (tools.stopped() ? couldNot('', 'why-stopped') : couldNot(maskSecrets((error instanceof Error ? error.message : String(error)).split('\n')[0] ?? '').slice(0, 300)));

  let mute: Judged | null = null;

  /** Opens the page through the engine's own guard: only this site, and only what a visit does by itself. */
  const visit = async <T>(work: (page: Page, watch: ConsoleWatch) => Promise<T>, limitMs = WORK_MS): Promise<T | Judged> => {
    // Every kind opens the same page. When it did not answer the first time, nobody waits for it again.
    if (mute) return mute;
    let open = false;
    let watch: ConsoleWatch | null = null;
    let status = 0;
    const driver = new PlaywrightDriver({
      baseUrl: project.origin,
      agentSource: tools.agentSource,
      writes: 'ask',
      screenshots: false,
      ...(tools.prepareTab ? { prepareTab: tools.prepareTab } : {}),
      newContext: async () => {
        const context = await tools.context(size);
        watch = new ConsoleWatch(context, host);
        context.on('response', (response) => {
          if (isMainPage(response.request()) && !(response.status() >= 300 && response.status() < 400)) status = response.status();
        });
        return context;
      },
    });
    tools.onOpen(() => driver.stop());
    try {
      await driver.reset(order.path);
      const at = driver.page.url();
      if (!URL.canParse(at) || !isAllowedHost(new URL(at).host, host)) return couldNot('', 'why-left');
      const { page } = driver;
      const bad = await within(calm(page).then(() => trouble(page, status)), 30_000);
      open = true;
      if (bad) return bad;
      if (!watch) throw new Error('The page was not watched');
      return await within(work(page, watch), limitMs);
    } catch (error) {
      const away = /sent the browser to "([^"]+)"/.exec(error instanceof Error ? error.message : '');
      if (error instanceof NoAnswer && !open && !tools.stopped()) return (mute = problem(error));
      return away ? couldNot(away[1] ?? '', 'why-left') : problem(error);
    } finally {
      await driver.close();
    }
  };
  const isJudged = (value: unknown): value is Judged => typeof value === 'object' && value !== null && 'result' in value && 'why' in value;

  const one = async (kind: CheckKind, work: (page: Page, watch: ConsoleWatch) => Promise<Judged>, limitMs?: number): Promise<void> => {
    if (tools.stopped()) return;
    send({ type: 'checking', kind });
    const from = Date.now();
    const judged = await visit(work, limitMs);
    if (doesNotApply(order, judged, kind)) send({ type: 'not-for-page', kind });
    else finish(kind, judged, from);
  };

  for (const kind of order.kinds) {
    if (tools.stopped()) break;
    const from = Date.now();
    switch (kind) {
      case 'ui':
        await one(kind, async (page) => withFrames(page, judgeLayout(await layoutOf(page))));
        break;
      case 'accessibility':
        await one(kind, async (page) => withFrames(page, judgeAccessibility(await accessibilityOf(page, tools.axeSource))));
        break;
      case 'console':
        await one(kind, async (_page, watch) => judgeConsole(watch.facts()));
        break;
      case 'arabic':
        await one(kind, async (page) => judgeArabic(await arabicOf(page)));
        break;
      case 'links':
        await one(kind, async (page) => judgeLinks(await linksOf(page, { host, pauseMs: 150, shouldStop: tools.stopped, ...(tools.allowed ? { allowed: tools.allowed } : {}) })), LINKS_MS);
        break;
      case 'speed': {
        send({ type: 'checking', kind });
        // The first visit goes through the guard and proves that the page stays on this site. The measured ones
        // open the same address without it, because the guard itself slows every request down.
        const proven = await visit(async () => 'fine' as const);
        finish(kind, isJudged(proven) ? proven : await speed(tools, project, order, size, host).catch(problem), from);
        break;
      }
      case 'visual': {
        send({ type: 'checking', kind });
        const shots = await visit((page) => picturesOfPage(page));
        if (isJudged(shots)) {
          finish(kind, shots, from);
          break;
        }
        const old = order.before ? tools.store.picture(project.id, order.before) : null;
        const compared = comparePictures(old, shots.first, shots.second);
        const now = newCheckId(Date.now()).replace('ck-', 'vc-');
        tools.store.savePicture(project.id, now, png(shots.first));
        if (compared.diff) tools.store.savePicture(project.id, `${now}-d`, png(compared.diff));
        finish(kind, judgeVisual({ ...compared.facts, ...(shots.cutFrom ? { cutFrom: shots.cutFrom } : {}) }), from, { now, ...(old && order.before ? { before: order.before } : {}), ...(compared.diff ? { diff: `${now}-d` } : {}) });
        break;
      }
      case 'api':
        send({ type: 'checking', kind });
        finish(kind, mute ?? await askApi(tools, project, order, size, host).catch(problem), from);
        break;
    }
  }
  return results;
}

const png = (data: Buffer): string => `data:image/png;base64,${data.toString('base64')}`;

function withFrames(page: Page, judged: Judged): Judged {
  const frames = page.frames().length - 1;
  return frames > 0 ? { ...judged, limits: [...judged.limits, { code: 'limit-frames', params: { n: String(frames) } }] } : judged;
}

async function speed(tools: CheckTools, project: Project, order: CheckOrder, size: { width: number; height: number }, host: string): Promise<Judged> {
  const loads: LoadTimes[] = [];
  for (let i = 0; i < SPEED_LOADS && !tools.stopped(); i++) {
    const context = await tools.context(size);
    tools.onOpen(() => context.close());
    try {
      await context.addInitScript({ content: SPEED_PROBE });
      const page = await context.newPage();
      await tools.prepareTab?.(page);
      await answered(page.goto(new URL(order.path, project.origin).href, { waitUntil: 'load', timeout: 30_000 }), 30_000);
      if (!isAllowedHost(new URL(page.url()).host, host)) return couldNot(new URL(page.url()).host, 'why-left');
      // A page can be "loaded" and still empty: its script draws it later. The first paint is waited for, then the biggest.
      await page.waitForFunction(() => performance.getEntriesByName('first-contentful-paint').length > 0, undefined, { timeout: 12_000 }).catch(() => undefined);
      await page.waitForLoadState('networkidle', { timeout: 6000 }).catch(() => undefined);
      await page.waitForTimeout(1000);
      loads.push(await within(speedOf(page), 30_000));
    } finally {
      await context.close().catch(() => undefined);
    }
  }
  if (tools.stopped()) return couldNot('', 'why-stopped');
  return judgeSpeed(loads, false);
}

const MOST_READ = 1_000_000;

async function askApi(tools: CheckTools, project: Project, order: CheckOrder, size: { width: number; height: number }, host: string): Promise<Judged> {
  const context = await tools.context(size);
  tools.onOpen(() => context.close());
  try {
    let at = new URL(order.path, project.origin).href;
    if (!isAllowedHost(new URL(at).host, host)) return couldNot(new URL(at).host, 'why-left');
    for (let hop = 0; hop < 6; hop++) {
      const started = Date.now();
      const answer = await answered(context.request.get(at, { maxRedirects: 0, timeout: 20_000, failOnStatusCode: false }), 20_000);
      const next = answer.headers().location;
      const expected = order.api ?? { status: 200 };
      // A redirect is followed inside the site only, unless the redirect itself is what was expected.
      if (answer.status() >= 300 && answer.status() < 400 && next && answer.status() !== expected.status) {
        const to = new URL(next, at);
        if (!isAllowedHost(to.host, host)) return couldNot(to.host, 'why-left');
        at = to.href;
        continue;
      }
      const body = (await answer.body()).toString('utf8');
      return hideInAnswer(judgeApi({ status: answer.status(), type: answer.headers()['content-type'] ?? '', tookMs: Date.now() - started, body: body.slice(0, MOST_READ), cut: body.length > MOST_READ }, expected));
    }
    return couldNot('too many redirects');
  } finally {
    await context.close().catch(() => undefined);
  }
}

const SECRET_FIELD = /pass|secret|token|key|pin|otp/i;
/** What was expected, as it may be kept and shown. */
const openly = (expected: ApiExpectation): ApiExpectation => ({ ...expected, ...(expected.contains ? { contains: maskSecrets(expected.contains) } : {}), ...(expected.equals === undefined ? {} : { equals: SECRET_FIELD.test(expected.field ?? '') ? '[hidden]' : maskSecrets(expected.equals) }) });

/** A field that was read may hold a token: it is masked before it is shown or kept. */
function hideInAnswer(judged: Judged): Judged {
  const mask = <T extends { params: Record<string, string> }>(note: T): T => ({ ...note, params: Object.fromEntries(Object.entries(note.params).map(([key, value]) => [key, key === 'actual' && SECRET_FIELD.test(note.params.field ?? '') ? '[hidden]' : maskSecrets(value)])) });
  return { ...judged, problems: judged.problems.map(mask) };
}
