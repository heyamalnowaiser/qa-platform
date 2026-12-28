import { chromium, type Browser, type BrowserContext, type Page } from '@playwright/test';
import type { CheckResult } from '@qa/checks';
import { robotsRules, runTest, type RunEvent, type RunResult, type Step, type TestCase } from '@qa/core';
import { tryFailures, type FailureReport } from '@qa/failures';
import { tryTwins, type TwinReport } from '@qa/twins';
import { tryPersona, type Persona, type PersonaReport } from '@qa/personas';
import { proveTest, type Proof } from '@qa/proof';
import { exploreSite } from '@qa/explorer';
import { detectLocale } from '@qa/language';
import { isAllowedHost, PlaywrightDriver, sameSite } from '@qa/runner-playwright';
import { HealingDriver, type Heal } from '@qa/runner-web';
import { lookFor } from '@qa/situations';
import { onlyDemo } from './address';
import { runChecks, type CheckOrder } from './checks';
import { isRelativePath } from './guard';
import { workOf } from './inbox';
import { hideEverywhere, withSecrets } from './secrets';
import type { Project, SiteData, Store } from './store';
import { giveTabs, readTabs, type Tabs } from './tabs';

/**
 * The part of the local app that owns the real browser. One job at a time: exploring, running a
 * test, or a sign-in window. Every job works on one project, which is one website the user named.
 */

export type JobKind = 'explore' | 'run' | 'login' | 'check' | 'prove' | 'persona' | 'failures' | 'twins';
export type Send = (event: Record<string, unknown>) => void;

interface Job {
  kind: JobKind;
  projectId: string;
  stopped: boolean;
  cancel: () => Promise<void>;
}

/** How long a stopped job gets to end by itself. */
const STOP_MS = 2000;
const sleep = (ms: number): Promise<void> => new Promise((done) => setTimeout(done, ms));
const VIEWPORT = { width: 1280, height: 800 };
const STEP_KINDS = new Set(['open', 'click', 'fill', 'expectVisible', 'expectHidden', 'expectValue', 'observe']);
const short = (value: unknown, max: number): value is string => typeof value === 'string' && value.length <= max;

/** A test that came over the wire is data until proven a test: every field is checked before a browser sees it. */
export function checkTest(value: unknown, project: Project): TestCase | null {
  if (typeof value !== 'object' || value === null) return null;
  const test = value as Record<string, unknown>;
  if (!short(test.id, 80) || !/^[A-Za-z0-9_-]+$/.test(test.id) || !short(test.title, 2000) || (test.locale !== 'en' && test.locale !== 'ar') || test.appId !== project.id || !isRelativePath(test.startPath) || !short(test.source, 5000)) return null;
  if (!Array.isArray(test.steps) || test.steps.length === 0 || test.steps.length > 200) return null;
  for (const raw of test.steps as unknown[]) {
    if (typeof raw !== 'object' || raw === null) return null;
    const step = raw as Record<string, unknown>;
    if (!short(step.id, 20) || !short(step.source, 2000) || typeof step.kind !== 'string' || !STEP_KINDS.has(step.kind)) return null;
    const target = step.target as Record<string, unknown> | undefined;
    if (step.kind === 'open' && (!isRelativePath(step.path) || !short(step.pageId, 80))) return null;
    if ((step.kind === 'click' || step.kind === 'fill') && (typeof target !== 'object' || target === null || !short(target.name, 300))) return null;
    if (step.kind === 'fill' && !short(step.value, 2000)) return null;
    if (step.kind === 'fill' && step.secret !== undefined && step.secret !== 'ask' && step.secret !== 'dummy') return null;
    // A value that is asked for at every run travels beside the test, never inside it.
    if (step.kind === 'fill' && step.secret === 'ask' && step.value !== '') return null;
    if ((step.kind === 'expectVisible' || step.kind === 'expectHidden') && !short(step.text, 500)) return null;
    if (step.kind === 'expectValue' && (!short(step.label, 300) || typeof step.expected !== 'object' || step.expected === null)) return null;
  }
  return value as TestCase;
}

/**
 * The site's own wishes about automatic visitors. A site without the file allows everything.
 * A site may send this request on ("www." to without, http to https), but only to itself: this computer
 * must not be made to ask an address somewhere else, for example inside the user's own network.
 */
export async function wishesOf(project: Pick<Project, 'origin'>): Promise<((path: string) => boolean) | undefined> {
  try {
    const host = new URL(project.origin).host;
    let address = new URL('/robots.txt', project.origin);
    const signal = AbortSignal.timeout(5000);
    let answer = await fetch(address, { signal, redirect: 'manual' });
    for (let hops = 0; hops < 3 && answer.status >= 300 && answer.status < 400; hops++) {
      address = new URL(answer.headers.get('location') ?? '', address);
      if (!/^https?:$/.test(address.protocol) || !isAllowedHost(address.host, host)) return undefined;
      answer = await fetch(address, { signal, redirect: 'manual' });
    }
    if (answer.ok && /text\/plain/i.test(answer.headers.get('content-type') ?? '')) return robotsRules((await answer.text()).slice(0, 200_000));
  } catch {
    // No answer is no wish.
  }
  return undefined;
}

export class Busy extends Error {
  constructor(readonly kind: JobKind) {
    super(`Busy: ${kind}`);
  }
}

export class Engine {
  private browser: Browser | null = null;
  private job: Job | null = null;

  constructor(
    private readonly store: Store,
    private readonly agentSource: string,
    /** axe-core, as text, to be run inside the page under test. */
    private readonly axeSource: string,
  ) {}

  get busy(): JobKind | null {
    return this.job?.kind ?? null;
  }

  private async headless(): Promise<Browser> {
    if (!this.browser?.isConnected()) this.browser = await chromium.launch({ headless: true });
    return this.browser;
  }

  private begin(kind: JobKind, projectId: string): Job {
    if (this.job) throw new Busy(this.job.kind);
    const job: Job = { kind, projectId, stopped: false, cancel: async () => undefined };
    this.job = job;
    return job;
  }

  /** A clean browser profile for one attempt, with the sign-in the user saved for this site, if any. */
  private contextFor(project: Project, viewport: { width: number; height: number } = VIEWPORT): () => Promise<BrowserContext> {
    return async () => {
      const browser = await this.headless();
      const session = this.store.session(project.id);
      // Service workers are off: a request they made would not pass the engine's guard.
      return browser.newContext({ viewport, acceptDownloads: false, serviceWorkers: 'block', ...(session ? { storageState: session.state } : {}) });
    };
  }

  /** The part of the saved sign-in that belongs to one tab. */
  private tabFor(project: Project): (page: Page) => Promise<() => Promise<void>> {
    return (page) => giveTabs(page, this.store.session(project.id)?.tabs ?? {});
  }

  private driver(project: Project, approved: readonly string[] = [], faults = false): PlaywrightDriver {
    return new PlaywrightDriver({ ...(faults ? { faults, screenshots: false } : {}), baseUrl: project.origin, agentSource: this.agentSource, newContext: this.contextFor(project), prepareTab: this.tabFor(project), writes: project.writes, approved: new Set(approved) });
  }

  async explore(project: Project, maxPages: number, send: Send): Promise<void> {
    const job = this.begin('explore', project.id);
    const driver = this.driver(project);
    job.cancel = () => driver.stop();
    try {
      const allowed = await wishesOf(project);
      let shot: string | undefined;
      const result = await exploreSite(
        driver,
        { id: project.id, name: project.name, origin: project.origin, startPath: project.startPath, locale: 'en' },
        {
          maxPages: Math.max(1, Math.min(40, Math.floor(maxPages))),
          pauseMs: 400,
          ...(allowed ? { allowed } : {}),
          shouldStop: () => job.stopped,
          onProgress: async (progress) => {
            if (progress.pages === 1) shot = (await driver.capture()).screenshot;
            send({ type: 'progress', ...progress, ...(progress.pages === 1 && shot ? { shot } : {}) });
          },
        },
      );
      const words = result.map.states.flatMap((state) => [...state.survey.headings, ...state.survey.texts.slice(0, 30), ...state.survey.links.slice(0, 30)]).join(' ');
      result.map.locale = detectLocale(words);
      const site: SiteData = { profile: result.profile, map: result.map, findings: result.findings, stop: result.stop, skipped: result.skipped, rawFindings: result.rawFindings, exploredAt: Date.now(), ...(shot ? { shot } : {}) };
      // A look that found no page (the site asked for a human check on the first one) replaces nothing.
      if (result.map.states.length > 0) this.store.saveSite(project.id, site);
      send({ type: 'done', site, kept: result.map.states.length > 0 });
    } finally {
      await driver.close();
      this.job = null;
    }
  }

  /** Page checks: one page, the chosen kinds. Every result is sent as soon as it is there. */
  async check(project: Project, order: CheckOrder, send: Send): Promise<CheckResult[]> {
    const job = this.begin('check', project.id);
    try {
      const allowed = order.kinds.includes('links') ? await wishesOf(project) : undefined;
      const results = await runChecks(
        {
          store: this.store,
          agentSource: this.agentSource,
          axeSource: this.axeSource,
          context: (size) => this.contextFor(project, size)(),
          prepareTab: this.tabFor(project),
          ...(allowed ? { allowed } : {}),
          stopped: () => job.stopped,
          onOpen: (close) => (job.cancel = close),
        },
        project,
        order,
        (event) => send(event as unknown as Record<string, unknown>),
      );
      send(job.stopped ? { type: 'stopped' } : { type: 'done' });
      return results;
    } finally {
      this.job = null;
    }
  }

  /**
   * `secrets` are this run's never-kept values by step id. They exist in a copy of the test that only the
   * driver sees; every event sent back and everything saved speaks of the test as it is stored, without them.
   */
  async run(project: Project, test: TestCase, approved: readonly string[], healing: boolean, send: Send, secrets: ReadonlyMap<string, string> = new Map()): Promise<void> {
    const job = this.begin('run', project.id);
    const inner = lookFor(this.driver(project, approved), workOf(this.store, project.id).value.situations);
    const driver = healing ? new HealingDriver(inner) : inner;
    job.cancel = () => inner.stop();
    try {
      const result: RunResult = await runTest(withSecrets(test, secrets), driver, {
        stopped: () => job.stopped,
        onEvent: (event: RunEvent) => {
          // The whole attempt is sent again at the end inside the run; the step events are enough to follow along.
          if (event.type === 'attempt-end') return;
          // A step is spoken of as it is stored: the copy the driver holds, with this run's secret values, stays here.
          if (event.type === 'step-start') send({ ...event, step: test.steps[event.index] ?? null } as unknown as Record<string, unknown>);
          else send(hideEverywhere(event, secrets.values()) as unknown as Record<string, unknown>);
        },
      });
      const run = hideEverywhere(result, secrets.values());
      if (job.stopped) {
        send({ type: 'stopped' });
        return;
      }
      const heals: Heal[] = hideEverywhere(driver instanceof HealingDriver ? [...driver.heals] : [], secrets.values());
      const stops = hideEverywhere(driver instanceof HealingDriver ? [...driver.stops] : [], secrets.values());
      if (!healing) this.store.saveRun(project.id, run);
      send({ type: 'done', run, heals, stops });
    } catch (error) {
      // An error may quote what was typed. It is reworded before it reaches the page or the log.
      throw secrets.size > 0 && error instanceof Error && !(error instanceof Busy) ? new Error(hideEverywhere(error.message, secrets.values())) : error;
    } finally {
      await inner.close();
      this.job = null;
    }
  }

  /**
   * Proves that a test can fail: runs it as it is, then with one fault at a time in the page of the test
   * browser. No step is approved here, so on a site that must not be changed a press that sends data is held
   * exactly as always. Nothing of these runs is saved, and no page text is sent back: only the proof.
   */
  async prove(project: Project, test: TestCase, send: Send, secrets: ReadonlyMap<string, string> = new Map()): Promise<Proof | null> {
    const job = this.begin('prove', project.id);
    const driver = this.driver(project, [], true);
    job.cancel = () => driver.stop();
    try {
      const proof = await proveTest(withSecrets(test, secrets), driver, { stopped: () => job.stopped, onEvent: (event) => send(event.type === 'fault' ? { type: 'fault', n: event.n, of: event.of } : { type: event.type }) });
      send(proof ? { type: 'done', proof } : { type: 'stopped' });
      return proof;
    } catch (error) {
      throw secrets.size > 0 && error instanceof Error && !(error instanceof Busy) ? new Error(hideEverywhere(error.message, secrets.values())) : error;
    } finally {
      await driver.close();
      this.job = null;
    }
  }

  /**
   * Does a saved test the way a tester personality would. Nothing is approved here, and nothing is sent,
   * whatever the user allows in ordinary runs: a second quick press or a second round of a test must not
   * order, pay or delete anything twice. Only on our own demo apps may it press what reads like an action,
   * and even there every request that is not a plain read is stopped. Nothing of these runs is saved.
   */
  async persona(project: Project, test: TestCase, persona: Persona, send: Send, secrets: ReadonlyMap<string, string> = new Map()): Promise<PersonaReport | null> {
    return this.trial('persona', project, test, send, secrets, (ready, driver, stopped) => tryPersona(ready, driver, persona, { stopped, onEvent: (event) => send(event.type === 'moment' ? { type: 'moment', way: event.moment.way, n: event.n, of: event.of } : { type: event.type }) }));
  }

  /** Does a saved test again while something around the app goes wrong, in the test browser only. The same rules as for a personality. */
  async failures(project: Project, test: TestCase, send: Send, secrets: ReadonlyMap<string, string> = new Map()): Promise<FailureReport | null> {
    return this.trial('failures', project, test, send, secrets, (ready, driver, stopped) => tryFailures(ready, driver, { stopped, onEvent: (event) => send(event) }));
  }

  /** Does a saved test in Arabic and in English and compares the pages. The same rules as for a personality: nothing is sent on a real site. */
  async twins(project: Project, test: TestCase, send: Send, secrets: ReadonlyMap<string, string> = new Map()): Promise<TwinReport | null> {
    return this.trial('twins', project, test, send, secrets, (ready, driver, stopped) => tryTwins(ready, driver, { stopped, onEvent: (event) => send(event) }));
  }

  private async trial<T>(kind: JobKind, project: Project, test: TestCase, send: Send, secrets: ReadonlyMap<string, string>, work: (test: TestCase, driver: PlaywrightDriver, stopped: () => boolean) => Promise<T | null>): Promise<T | null> {
    const job = this.begin(kind, project.id);
    const demo = onlyDemo(project.origin, [test.startPath, ...test.steps.flatMap((step) => (step.kind === 'open' ? [step.path] : []))]);
    const driver = new PlaywrightDriver({ screenshots: false, baseUrl: project.origin, agentSource: this.agentSource, newContext: this.contextFor(project), prepareTab: this.tabFor(project), sendNothing: demo ? 'try' : 'hold', signedIn: this.store.hasSession(project.id) });
    job.cancel = () => driver.stop();
    try {
      const found = await work(withSecrets(test, secrets), driver, () => job.stopped);
      const report = found && hideEverywhere(found, secrets.values());
      send(report ? { type: 'done', report } : { type: 'stopped' });
      return report;
    } catch (error) {
      if (job.stopped) {
        send({ type: 'stopped' });
        return null;
      }
      throw secrets.size > 0 && error instanceof Error && !(error instanceof Busy) ? new Error(hideEverywhere(error.message, secrets.values())) : error;
    } finally {
      await driver.close();
      this.job = null;
    }
  }

  /**
   * Opens a browser window the user can see, on the project's site, so they sign in themselves.
   * The engine types nothing and reads no password. When the window is closed, the cookies of
   * this site (and only this site) are kept in the project's folder for later runs.
   */
  async login(project: Project, send: Send): Promise<void> {
    const job = this.begin('login', project.id);
    let window: Browser | null = null;
    try {
      window = await chromium.launch({ headless: false });
      // Stopped while the window was opening.
      if (job.stopped) {
        send({ type: 'done', saved: false });
        return;
      }
      const before = this.store.session(project.id);
      const context = await window.newContext({ viewport: null, ...(before ? { storageState: before.state } : {}) });
      const tabs: Tabs = { ...before?.tabs };
      const host = new URL(project.origin).hostname;
      let saved = false;
      const save = async (): Promise<void> => {
        const state = await context.storageState();
        const cookies = state.cookies.filter((cookie) => sameSite(cookie.domain.replace(/^\./, ''), host));
        const origins = state.origins.filter((entry) => URL.canParse(entry.origin) && sameSite(new URL(entry.origin).hostname, host));
        await readTabs(context, host, tabs);
        if (cookies.length + origins.length + Object.keys(tabs).length === 0) return;
        this.store.saveSession(project.id, { cookies, origins, tabs });
        saved = true;
      };
      const closed = new Promise<void>((resolve) => {
        window?.on('disconnected', () => resolve());
        context.on('close', () => resolve());
      });
      job.cancel = async () => {
        await window?.close().catch(() => undefined);
      };
      const page = await context.newPage();
      page.on('close', () => {
        if (context.pages().length === 0) void window?.close().catch(() => undefined);
      });
      const leave = await giveTabs(page, before?.tabs ?? {});
      await page.goto(new URL(project.startPath, project.origin).href, { waitUntil: 'domcontentloaded' }).catch(() => undefined);
      await leave().catch(() => undefined);
      send({ type: 'opened' });
      const timer = setInterval(() => void save().catch(() => undefined), 2000);
      const limit = setTimeout(() => void window?.close().catch(() => undefined), 15 * 60_000);
      await closed;
      clearInterval(timer);
      clearTimeout(limit);
      send({ type: 'done', saved });
    } finally {
      await window?.close().catch(() => undefined);
      this.job = null;
    }
  }

  async stop(): Promise<boolean> {
    const job = this.job;
    if (!job) return false;
    job.stopped = true;
    await Promise.race([job.cancel().catch(() => undefined), sleep(STOP_MS)]);
    // A page that is busy for ever may keep even its own window from closing. Then the whole browser goes; the next job starts a new one.
    for (let waited = 0; this.job === job && waited < STOP_MS; waited += 50) await sleep(50);
    if (this.job === job && this.browser) {
      const { browser } = this;
      this.browser = null;
      await Promise.race([browser.close().catch(() => undefined), sleep(STOP_MS)]);
    }
    return true;
  }

  async close(): Promise<void> {
    await this.stop();
    await this.browser?.close().catch(() => undefined);
    this.browser = null;
  }
}

/** Steps a run may be asked to approve are named by id; anything else is ignored. */
export function approvedIds(value: unknown, steps: readonly Step[]): string[] {
  if (!Array.isArray(value)) return [];
  const known = new Set(steps.map((step) => step.id));
  return value.filter((id): id is string => typeof id === 'string' && known.has(id));
}
