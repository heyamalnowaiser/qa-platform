import { CONFIRM_MS, describeValue, HIDDEN_LATE_MS, HIDDEN_POLL_MS, HIDDEN_SETTLE_MS, hideAcross, hideInSurvey, holdsSecret, isActionAddress, QUIET_MS, SETTLE_CAP_MS, unsupportedStep, valueMatches, type Driver, type Evidence, type Locale, type PageLink, type PageSurvey, type Step, type StepObservation, type ValueSpec } from '@qa/core';
import type { BrowserContext, ElementHandle, Frame, Page, Request, Route } from '@playwright/test';
import { demoSends, nothingAsked, cameLate, noChoice, requestMark, sameAddress, type Asked, type MissingLabel, type NetFailure, type Notice, type TwinPage } from '@qa/runner-web';
import type { ClickProbe, FieldProbe, PageAgent } from './agent';
import { AGENT_GLOBAL } from './agent-name';
import { answered, NoAnswer, within } from './answer';
import { KeyboardHand } from './keyboard';
import { PictureTaker } from './picture';
import { botCheckIn, isAllowedHost, isRead, isSignInOrOut, maskSecrets, maskUrl, riskOfClick, sameSite, type BotSample, type ClickRisk } from './safety';

/**
 * Runs the shared test model in a real browser, on any address the user names.
 *
 * It follows the Lab step for step: the same DOM code finds the elements (the page agent),
 * the same numbers decide how long to wait (CONFIRM_MS and friends in @qa/core), the same
 * runner turns the records into a verdict. What is different is real: a real press, real
 * typing, a real network, and the safety rules a real site needs (see ./safety).
 */

export interface PlaywrightDriverOptions {
  /** The site root, for example "https://example.com/". Every path in a test is relative to it. */
  baseUrl: string;
  /** The bundled page agent (see ./agent). */
  agentSource: string;
  /** Opens a clean browser context: no data from earlier attempts, plus the saved sign-in when the project has one. */
  newContext: () => Promise<BrowserContext>;
  /**
   * "ask": a step that would send data is held until the user approves it (the default for a real site).
   * "allow": the user said on screen that this site may be changed (their own test site).
   */
  writes?: 'ask' | 'allow';
  /** Ids of the steps the user approved on screen for this run. */
  approved?: ReadonlySet<string>;
  timeoutMs?: number;
  pollMs?: number;
  settleMs?: number;
  confirmMs?: number;
  quietMs?: number;
  /** How long a page may take to load before the step gives up. */
  loadMs?: number;
  /** Take a picture with every piece of evidence. On by default. */
  screenshots?: boolean;
  /** This driver is used to prove that a test can fail: its pages can be given a fault (FaultSite in @qa/proof). */
  faults?: boolean;
  /**
   * Nothing is sent, whatever the user allows in ordinary runs: from the first press on, every request that
   * is not a plain read is stopped, and so is every message on an open socket. For the tester personalities.
   * "hold": a press that reads like an action is not even done (every site that is not our own demo app).
   * "try": such a press is done, and still nothing can leave (our demo apps, which send nothing anyway).
   */
  sendNothing?: 'hold' | 'try';
  /** How long the page is left alone after a press nobody waited for. */
  calmMs?: number;
  /** The context starts with a sign-in the user saved for this site. */
  signedIn?: boolean;
  /** Puts back what a saved sign-in keeps for one tab only, before the first page opens in it. The answer takes that away again: a test that signs out stays signed out. */
  prepareTab?: (page: Page) => Promise<() => Promise<void>>;
}

type Agent = PageAgent;
type ClickStep = Extract<Step, { kind: 'click' }>;
type FillStep = Extract<Step, { kind: 'fill' }>;
/** What came of a press, for the tester personalities (Pressed in @qa/personas). */
type Pressed = StepObservation & { reacted?: boolean; late?: boolean; tabs?: number; fact?: { code: 'dead-link' | 'unreachable' | 'trapped' | 'keys-dead' | 'no-focus-sign'; params: Record<string, string> } };

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));
/** The longest one step may take in all, as a number of page loads: a net under the waits of its parts. */
const STEP_LOADS = 4;
/** How long the evidence of a step may take. */
const CAPTURE_MS = 20_000;
/** A window the browser itself opened for the page. */
interface BrowserWindow {
  kind: string;
  text: string;
}
const RISK_NOTE: Record<ClickRisk, string> = { 'changes-data': 'needs-approval', 'sends-form': 'needs-approval', 'sends-secret': 'needs-approval', 'bot-check': 'bot-check' };

export class PlaywrightDriver implements Driver {
  readonly kind = 'playwright' as const;
  private readonly base: URL;
  private readonly timeoutMs: number;
  private readonly pollMs: number;
  private readonly settleMs: number;
  private readonly lateMs: number;
  private readonly confirmMs: number;
  private readonly quietMs: number;
  private readonly loadMs: number;
  private context: BrowserContext | null = null;
  private current: Page | null = null;
  /** The last press showed no reaction at all: a check that holds now only describes the screen from before it. */
  private silent = false;
  private before = new Set<string>();
  /** The address that was opened, until something is pressed. */
  private opened: string | null = null;
  /** The address on which a check has seen what it looked for. */
  private vouched: string | null = null;
  /** Nothing told yet that the page is done: see HIDDEN_LATE_MS. */
  private early = true;
  /** The press in hand, or the last one, is one whose data would be there twice if it were made again. */
  private lasting = false;
  private sent = false;
  /** Values typed into secret fields, or named as secrets beforehand; they never reach evidence. */
  private readonly typed = new Set<string>();
  private pictures: PictureTaker | null = null;
  /** What each page showed when its evidence was taken. In memory only, for `showed`. */
  private readonly shown = new WeakMap<Evidence, string | null>();
  /** While closed, a request that is not a plain read is stopped: the step in hand was not approved to send anything. */
  private gateNow: 'open' | 'closed' = 'open';
  /** Something was pressed or typed since the page was loaded. */
  private touched = false;
  /** Requests and messages that were stopped since then. */
  private stops = 0;
  private blocked: string[] = [];
  /** The step that shut the gate. A page may send only seconds later ("saved automatically"), and that is still this step's doing. */
  private shutBy: { name: string; id: string } | null = null;
  /** A message on a live connection of this site was stopped: a check that fails after that may fail because of us. */
  private muted = false;
  /** The address of the page that is on its way into the main frame. */
  private arriving: string | null = null;
  /** The request for that page, until the page is there or it is clear that none comes. */
  private coming: Request | null = null;
  /** What a new page in the main frame does to the gate while a press is in hand: a link opens it at once, anything else after the press. */
  private onArrival: 'open' | 'wait' = 'open';
  /** A new page came since the last press began: the scripts of the page that was pressed on are gone. */
  private renewed = false;
  /** The first request to another address that was stopped on this page, and the step it came from: a check that fails after that may fail because of us. */
  private away: { what: string; host: string; name: string; id: string } | null = null;
  /** Questions and messages in windows of the browser itself (confirm, prompt, alert, "leave this page?"). Each was closed with "no". */
  private windows: BrowserWindow[] = [];
  /** How many of them were already told with a step. */
  private told = 0;
  /** The website kept us waiting too long. Until another page is opened nobody asks it anything. */
  private mute: NoAnswer | null = null;
  /** The person stopped the job: nothing is opened any more. */
  private ended = false;
  /** A site the browser was sent to that the user did not name. */
  private left: string | null = null;
  private errors: string[] = [];
  private popups: Page[] = [];
  /** The address the attempt has just loaded from a clean start; opening it again at once would only load it twice. */
  private fresh: string | null = null;
  /** The press in hand is being swallowed by a fault. */
  private ignoring = false;
  /** A fault was put into this attempt: from here on no press may send anything, whatever the user allows in ordinary runs. */
  private faulted = false;

  /** The failure that is being caused, and what the page asked for since `listen` (failure simulation). */
  private failure: { kind: NetFailure; delayMs: number } | null = null;
  private heard = nothingAsked();

  constructor(private readonly options: PlaywrightDriverOptions) {
    this.base = new URL(options.baseUrl);
    this.timeoutMs = options.timeoutMs ?? 5000;
    this.pollMs = options.pollMs ?? 50;
    this.settleMs = options.settleMs ?? HIDDEN_SETTLE_MS;
    this.lateMs = options.settleMs ?? HIDDEN_LATE_MS;
    this.confirmMs = options.confirmMs ?? CONFIRM_MS;
    this.quietMs = options.quietMs ?? QUIET_MS;
    this.loadMs = options.loadMs ?? 30_000;
  }

  private get gate(): 'open' | 'closed' {
    return this.gateNow;
  }

  /** With `sendNothing` the gate shuts at the first touch and does not open again before the page is loaded from a clean start. */
  private set gate(state: 'open' | 'closed') {
    this.gateNow = this.options.sendNothing && this.touched ? 'closed' : state;
  }

  private touch(): void {
    this.touched = true;
    if (this.options.sendNothing) this.gateNow = 'closed';
  }

  /** Was anything kept from being sent since the page was loaded? */
  heldBack(): boolean {
    return this.stops > 0;
  }

  /** The page under test, for a caller that wants to show it. */
  get page(): Page {
    if (!this.current) throw new Error('The page under test is not open');
    return this.current;
  }

  private url(path: string): string {
    const target = new URL(path, this.base);
    if (!isAllowedHost(target.host, this.base.host)) throw new Error(`"${target.host}" is not the site this project names`);
    return target.href;
  }

  private allowed(stepId: string): boolean {
    return this.options.writes === 'allow' || (this.options.approved?.has(stepId) ?? false);
  }

  private mayWrite(stepId: string): boolean {
    return !this.faulted && !this.options.sendNothing && this.allowed(stepId);
  }

  /* ---------- Faults, only for "prove it can fail" (FaultSite in @qa/proof) ---------- */

  async ignore(): Promise<void> {
    if (!this.options.faults) throw new Error('This driver was not opened for faults');
    this.faulted = true;
    this.ignoring = true;
    await this.ask('ignore');
  }

  async heed(): Promise<boolean> {
    this.ignoring = false;
    return (await this.ask<boolean>('heed')) === true;
  }

  async failPage(): Promise<void> {
    if (!this.options.faults) throw new Error('This driver was not opened for faults');
    this.faulted = true;
    await this.ask('failPage');
  }

  async mendPage(): Promise<void> {
    await this.ask('mendPage');
  }

  async pageFailed(): Promise<boolean> {
    return (await this.ask<boolean>('pageFailed')) === true;
  }

  /* ---------- Reading a page for a twin run (TwinSite in @qa/twins) ---------- */

  async twin(): Promise<TwinPage> {
    return this.ask<TwinPage>('twin', JSON.stringify([...this.typed]));
  }

  async twinOf(step: Step): Promise<string | null> {
    return this.ask<string | null>('placeOfStep', JSON.stringify(step));
  }

  /** The address the page names for the other language, as a path of this site. Another site is not opened. */
  async otherPage(locale: Locale): Promise<string | null> {
    const href = await this.ask<string | null>('namedPage', locale);
    return href?.startsWith(this.base.href) ? href.slice(this.base.href.length) : null;
  }

  /* ---------- Failures of the connection and the server (FailureSite in @qa/failures) ---------- */

  /** The project keeps a sign-in for this site, so every attempt starts signed in. */
  get signedIn(): boolean {
    return this.options.signedIn ?? false;
  }

  async listen(): Promise<void> {
    this.heard = nothingAsked();
  }

  async asked(): Promise<Asked> {
    return { ...this.heard, sent: [...this.heard.sent] };
  }

  /** From now on this happens to every request a script of the page makes to the site. In this test browser only. */
  async cause(kind: NetFailure, delayMs = 0): Promise<void> {
    this.failure = { kind, delayMs };
    if (kind === 'offline') await this.context?.setOffline(true);
    if (kind === 'session') await this.context?.clearCookies();
  }

  async mend(): Promise<void> {
    const was = this.failure;
    this.failure = null;
    if (was?.kind === 'offline') await this.context?.setOffline(false);
  }

  async notice(): Promise<Notice> {
    const seen = await this.ask<Notice>('notice');
    return { ...seen, texts: hideAcross(seen.texts, this.typed) };
  }

  async typedIn(name: string): Promise<'kept' | 'empty' | 'gone'> {
    return this.ask('typedIn', name);
  }

  /**
   * Writes a request down and does the failure to it. True when the request was dealt with here: then it never
   * leaves this computer, whatever it would have sent. A slow one is only held up, and passes the rules below after that.
   */
  private async failed(route: Route, url: URL): Promise<boolean> {
    const request = route.request();
    if (!sameSite(url.hostname, this.base.hostname)) return false;
    const { heard, failure } = this;
    if (request.resourceType() === 'document') {
      heard.pages++;
      return false;
    }
    if (request.resourceType() !== 'fetch' && request.resourceType() !== 'xhr') return false;
    const sends = !isRead(request.method()) || (this.options.sendNothing === 'try' && demoSends(url.href));
    heard.asked++;
    if (sends) heard.sent.push(requestMark(request.method(), url.href, request.postData() ?? ''));
    if (!failure) return false;
    heard.hit++;
    if (sends) heard.hitSends++;
    if (failure.kind === 'slow') {
      heard.open++;
      await sleep(failure.delayMs);
      heard.open--;
      return false;
    }
    if (failure.kind === 'offline') await route.abort('internetdisconnected');
    else await route.fulfill({ status: failure.kind === 'api' ? 500 : 401, contentType: 'application/json', headers: { 'access-control-allow-origin': request.headers().origin ?? '*', 'access-control-allow-credentials': 'true' }, body: '{"error":"test"}' });
    return true;
  }

  private isHere(request: Request): boolean {
    try {
      return request.frame().page() === this.current;
    } catch {
      return true;
    }
  }

  /** Signing in and out leaves nothing behind that a second time would double. Every other press that sends data may. */
  sentData(): boolean {
    return this.sent;
  }

  /** Every request passes here. Two rules: the address bar stays on the named site, and an unapproved step sends nothing. */
  private async guard(route: Route): Promise<void> {
    const request = route.request();
    try {
      const url = new URL(request.url());
      if (url.protocol === 'http:' || url.protocol === 'https:') {
        let mainNavigation = false;
        try {
          mainNavigation = request.isNavigationRequest() && request.frame() === this.current?.mainFrame();
        } catch {
          mainNavigation = false;
        }
        if (mainNavigation && !isAllowedHost(url.host, this.base.host)) {
          this.left = url.host;
          return await route.abort('blockedbyclient');
        }
        if (await this.failed(route, url)) return;
        if (this.gate === 'closed' && !isRead(request.method())) {
          this.stops++;
          const mine = sameSite(url.hostname, this.base.hostname) || request.resourceType() === 'document';
          // What a page in a new tab asks for while it loads is no doing of the press that opened it.
          if (mine && (request.resourceType() === 'document' || this.isHere(request))) this.blocked.push(`${request.method()} ${maskUrl(`${url.origin}${url.pathname}`)}`);
          else if (!mine && this.shutBy && ['fetch', 'xhr'].includes(request.resourceType()) && this.isHere(request)) this.away ??= { what: `${request.method()} ${maskUrl(`${url.origin}${url.pathname}`)}`, host: url.host, ...this.shutBy };
          return await route.abort('blockedbyclient');
        }
        // A beacon only counts visits. What a page asks for by itself, before any press, is no doing of the test.
        if (this.lasting && !isRead(request.method()) && request.resourceType() !== 'ping' && (sameSite(url.hostname, this.base.hostname) || ['document', 'fetch', 'xhr'].includes(request.resourceType()))) this.sent = true;
      }
      await route.continue();
    } catch {
      // The page went away while the request was in hand; there is nothing left to decide.
    }
  }

  async reset(startPath: string): Promise<void> {
    await this.close();
    this.silent = false;
    this.vouched = null;
    this.lasting = false;
    this.sent = false;
    this.touched = false;
    this.stops = 0;
    this.gate = 'open';
    this.shutBy = null;
    this.muted = false;
    this.arriving = null;
    this.coming = null;
    this.onArrival = 'open';
    this.blocked = [];
    this.away = null;
    this.windows = [];
    this.told = 0;
    this.mute = null;
    this.left = null;
    this.errors = [];
    this.popups = [];
    this.ignoring = false;
    this.faulted = false;
    this.failure = null;
    if (this.ended) throw new Error('Stopped');
    const context = await this.options.newContext();
    // Stopped while the browser was getting ready: there was nothing to close yet.
    if (this.ended as boolean) {
      await context.close().catch(() => undefined);
      throw new Error('Stopped');
    }
    this.context = context;
    this.pictures = new PictureTaker(context);
    await context.addInitScript({ content: this.options.agentSource });
    if (this.options.faults) await context.addInitScript((name) => (window as unknown as Record<string, Agent>)[name]?.faultsReady(), AGENT_GLOBAL);
    await context.route('**/*', (route) => this.guard(route));
    // Only on a site that may be changed is every way to send left alone.
    if (this.options.sendNothing || this.options.writes !== 'allow') {
      // A worker shared between tabs asks the network by itself, past every rule here. Pages have to live without it, as in some browsers.
      await context.addInitScript(() => Reflect.deleteProperty(globalThis, 'SharedWorker'));
      await context.routeWebSocket(/.*/, (socket) => {
        const server = socket.connectToServer();
        socket.onMessage((message) => {
          if (this.gate === 'open') return server.send(message);
          this.stops++;
          // Live connections talk by themselves all the time ("I am still here"), so a stopped message alone holds no step.
          if (URL.canParse(socket.url()) && sameSite(new URL(socket.url()).hostname, this.base.hostname)) this.muted = true;
        });
      });
    }
    const page = await context.newPage();
    this.current = page;
    this.watchArrivals(page);
    context.on('page', (other) => {
      if (other !== page) this.popups.push(other);
    });
    page.on('pageerror', (error) => this.errors.push(maskSecrets(String(error.message), this.typed).slice(0, 300)));
    page.on('console', (message) => {
      if (message.type() !== 'error') return;
      // Only the site's own errors: a blocked advert or tracker says nothing about the site under test.
      const from = message.location().url;
      const own = !from || !URL.canParse(from) || sameSite(new URL(from).hostname, this.base.hostname);
      if (own) this.errors.push(maskSecrets(message.text(), this.typed).slice(0, 300));
    });
    // "No" is the safe answer to a question nobody of us can judge. It is said with the step, and what fails after it is no bug of the site.
    page.on('dialog', (dialog) => {
      this.windows.push({ kind: dialog.type(), text: maskSecrets(dialog.message(), this.typed).slice(0, 300) });
      void dialog.dismiss().catch(() => undefined);
    });
    const address = this.url(startPath);
    const leave = await this.options.prepareTab?.(page);
    await this.goto(address);
    await leave?.().catch(() => undefined);
    this.fresh = address;
    this.arrived(address);
  }

  private arrived(address: string): void {
    this.opened = address;
    this.early = true;
    this.lasting = false;
  }

  /**
   * A missing text says something only about the page that was asked for. On an empty page, an error page or a
   * sign-in page that came instead, nothing is there. A check that saw something on this address vouches for it.
   */
  private async doubt(text: string): Promise<StepObservation | null> {
    const here = this.page.url();
    const trouble = await this.ask<'blank' | 'error-page' | 'sign-in' | null>('doubt', this.opened !== null && !sameAddress(here, this.opened) ? 'yes' : '');
    if (trouble === null || (trouble !== 'blank' && this.vouched === here)) return null;
    return { status: 'unconfirmed', note: { code: trouble === 'blank' ? 'page-blank' : trouble === 'sign-in' ? 'page-sign-in' : 'page-error', params: { text } } };
  }

  /**
   * Notices when another page has replaced the one that was pressed on. A page that only rewrites its own
   * address is still the same page with the same scripts, so the address must be one that was asked for.
   */
  private watchArrivals(page: Page): void {
    const plain = (address: string): string => address.replace(/#.*$/, '');
    page.on('request', (request) => {
      try {
        if (!request.isNavigationRequest() || request.frame() !== page.mainFrame()) return;
        this.arriving = plain(request.url());
        this.coming = request;
      } catch {
        // The request of a page that is only opening has no frame yet; it is not the page under test.
      }
    });
    const over = (request: Request): void => {
      if (this.coming === request) this.coming = null;
    };
    page.on('requestfailed', over);
    // An answer that brings no page ("204", a file) ends here; a page has long replaced the old one by then.
    page.on('requestfinished', (request) => void sleep(500).then(() => over(request)));
    page.on('framenavigated', (frame) => {
      if (frame !== page.mainFrame() || this.arriving !== plain(frame.url())) return;
      this.arriving = null;
      this.coming = null;
      this.renewed = true;
      this.away = null;
      if (this.onArrival === 'open') this.gate = 'open';
    });
  }

  /** Shuts the gate for a press or for typing that was not approved, or opens it for one that was. */
  private begin(name: string, id: string, approved: boolean, onArrival: 'open' | 'wait'): void {
    this.gate = approved ? 'open' : 'closed';
    this.shutBy = approved ? null : { name, id };
    this.onArrival = onArrival;
    this.renewed = false;
    this.muted = false;
    this.blocked = [];
  }

  /** The press or the typing is over. The gate opens only when the page it was done on is gone. */
  private finish(): void {
    this.onArrival = 'open';
    if (this.renewed) this.gate = 'open';
  }

  /** Something was sent after the step that caused it had ended, and was stopped: the test cannot go on as if it had been saved. */
  private lateSend(): StepObservation | null {
    if (this.blocked.length === 0 || !this.shutBy) return null;
    return this.writeNote(this.shutBy.name, this.shutBy.id);
  }

  /** The person stopped the job. What is running ends with an error, and nothing new is opened. */
  async stop(): Promise<void> {
    this.ended = true;
    await this.close();
  }

  /** Closes the browser context of the last attempt. Safe to call more than once. */
  async close(): Promise<void> {
    const context = this.context;
    this.context = null;
    this.current = null;
    const pictures = this.pictures;
    this.pictures = null;
    // The page goes first: a context whose page still waits for an answer takes five seconds to close.
    await Promise.all((context?.pages() ?? []).map((page) => within(page.close(), 1500).catch(() => undefined)));
    await pictures?.close();
    await context?.close().catch(() => undefined);
  }

  /**
   * A redirect can carry the browser off the named site without a new request passing the guard.
   * Nothing is read or pressed there: the page is left at once and the step is reported as held.
   */
  private async strayed(): Promise<string | null> {
    const address = this.page.url();
    if (!URL.canParse(address)) return null;
    const url = new URL(address);
    if ((url.protocol !== 'http:' && url.protocol !== 'https:') || isAllowedHost(url.host, this.base.host)) return null;
    this.left = url.host;
    await this.page.goto('about:blank', { timeout: 5000 }).catch(() => undefined);
    return url.host;
  }

  private async goto(address: string): Promise<void> {
    this.left = null;
    this.mute = null;
    const page = this.page;
    try {
      await answered(page.goto(address, { waitUntil: 'domcontentloaded', timeout: this.loadMs }), this.loadMs);
    } catch (error) {
      if (error instanceof NoAnswer) this.mute = error;
      if (this.left) throw new Error(`The site sent the browser to "${this.left}", which is not the site this project names`, { cause: error });
      throw error;
    }
    if (await this.strayed()) return;
    // Pictures and late scripts may take longer than the content; they are waited for, but not for ever.
    await page.waitForLoadState('load', { timeout: Math.min(this.loadMs, 10_000) }).catch(() => undefined);
  }

  /** Something the page has to answer. While it is on its way to an address that never answers, or busy for ever, it does not. */
  private async fromPage<T>(work: () => Promise<T>, ms = this.loadMs): Promise<T> {
    if (this.mute) throw this.mute;
    try {
      return await within(work(), ms);
    } catch (error) {
      if (error instanceof NoAnswer) this.mute = error;
      throw error;
    }
  }

  /** Asks the page agent something by name. A page that is in the middle of loading is asked again once it is there. */
  private async ask<T>(method: keyof Agent, arg?: string): Promise<T> {
    let last: unknown;
    // All tries together: a page that is on its way to nowhere is not waited for four times.
    const end = Date.now() + this.loadMs;
    for (let tries = 0; tries < 4; tries++) {
      try {
        return (await this.fromPage(() => this.page.evaluate(
          ([name, what, value]) => {
            const agent = (window as unknown as Record<string, Record<string, (value?: string) => unknown> | undefined>)[name as string];
            if (!agent) throw new Error('qa-agent-missing');
            return agent[what as string]?.(value);
          },
          [AGENT_GLOBAL, method, arg] as const,
        ), Math.max(1000, end - Date.now()))) as T;
      } catch (error) {
        if (error instanceof NoAnswer) throw (this.mute = new NoAnswer(this.loadMs));
        last = error;
        await this.page.waitForLoadState('domcontentloaded', { timeout: Math.max(1, end - Date.now()) }).catch(() => undefined);
        await sleep(60);
      }
    }
    throw last instanceof Error ? last : new Error(String(last));
  }

  private async waitFor<T>(probe: () => Promise<T | null>): Promise<T | null> {
    let deadline = Date.now() + this.timeoutMs;
    const latest = deadline + this.loadMs;
    for (;;) {
      const from = Date.now();
      const value = await probe();
      if (value !== null) return value;
      // The page was loading another one and could not be read: that time was not the page's to show anything.
      const held = Date.now() - from;
      if (held > 1000) deadline = Math.min(latest, deadline + held);
      if (Date.now() >= deadline) return null;
      await sleep(this.pollMs);
    }
  }

  private async element(): Promise<ElementHandle<HTMLElement> | null> {
    const handle = await this.fromPage(() => this.page.evaluateHandle((name) => (window as unknown as Record<string, { target(): HTMLElement | null }>)[name]?.target() ?? null, AGENT_GLOBAL));
    return handle.asElement() as ElementHandle<HTMLElement> | null;
  }

  private async botCheck(): Promise<'page' | 'widget' | null> {
    try {
      return botCheckIn(await this.ask<BotSample>('bot'));
    } catch {
      return null;
    }
  }

  private held(observation: StepObservation): StepObservation {
    if (!this.silent) return observation;
    return { ...observation, status: 'unconfirmed', note: { code: 'check-unconfirmed', params: observation.note.params } };
  }

  /**
   * After a press: the Lab's waiting rule, in a real browser. Returns false for a silent press.
   * A press that loaded a new page is a reaction, and that page is waited for.
   */
  private async settle(): Promise<boolean> {
    let reacted: boolean;
    try {
      reacted = await this.fromPage(() => this.page.evaluate(([name, confirm, quiet, cap]) => (window as unknown as Record<string, Agent>)[name as string]?.watchSettled(confirm as number, quiet as number, cap as number) ?? true, [AGENT_GLOBAL, this.confirmMs, this.quietMs, SETTLE_CAP_MS] as const), this.loadMs + Math.max(this.confirmMs, SETTLE_CAP_MS));
    } catch (error) {
      if (error instanceof NoAnswer) throw error;
      reacted = true;
    }
    // The press asked for another page. The old one stays on the screen until the first word of the new one is there.
    for (const end = Date.now() + this.loadMs; this.coming && this.current; await sleep(25)) {
      reacted = true;
      if (Date.now() >= end) throw (this.mute = new NoAnswer(this.loadMs));
    }
    await this.page.waitForLoadState('domcontentloaded', { timeout: this.loadMs }).catch(() => undefined);
    if (reacted) await this.page.waitForLoadState('load', { timeout: Math.min(this.loadMs, 10_000) }).catch(() => undefined);
    return reacted;
  }

  /** A link that opens a new tab: the test follows it in the same tab when it stays on the named site. */
  private async adoptPopup(): Promise<'none' | 'followed' | string> {
    const popup = this.popups.shift();
    if (!popup) return 'none';
    await popup.waitForLoadState('domcontentloaded', { timeout: 5000 }).catch(() => undefined);
    const address = popup.url();
    this.popups = [];
    await popup.close().catch(() => undefined);
    if (!URL.canParse(address)) return 'none';
    const host = new URL(address).host;
    if (!isAllowedHost(host, this.base.host)) return host || 'another site';
    await this.goto(address);
    return 'followed';
  }

  private leftNote(name: string): StepObservation {
    return { status: 'held', note: { code: 'left-site', params: { name, host: this.left ?? '' } } };
  }

  /** `step` is the step to approve, when it is not the one that is reported. */
  private writeNote(name: string, step = ''): StepObservation {
    const what = [...new Set(this.blocked)].slice(0, 3).join(', ');
    return { status: 'held', note: { code: 'needs-approval', params: { name, why: 'sent-data', what, ...(step ? { step } : {}) } } };
  }

  async survey(): Promise<PageSurvey> {
    const survey = hideInSurvey(await this.ask<PageSurvey>('survey'), this.typed);
    survey.url = maskUrl(survey.url, this.typed);
    for (const message of this.errors.splice(0)) survey.issues.push({ code: 'console-error', detail: message });
    return survey;
  }

  async links(): Promise<PageLink[]> {
    return this.ask<PageLink[]>('links');
  }

  async reload(): Promise<void> {
    this.silent = false;
    this.fresh = null;
    this.mute = null;
    await answered(this.page.reload({ waitUntil: 'domcontentloaded', timeout: this.loadMs }), this.loadMs);
    await this.page.waitForLoadState('load', { timeout: Math.min(this.loadMs, 10_000) }).catch(() => undefined);
  }

  /* ---------- Presses and typing, also the ways a tester personality does them (PersonaSite in @qa/personas) ---------- */

  /** What the keyboard could not do, as a step that could not be done. */
  private byKeysOnly(name: string, locator: StepObservation['locator'], hand: { tabs: number; fact?: 'unreachable' | 'trapped'; unable?: string }): Pressed {
    const params = { name, tabs: String(hand.tabs), ...(hand.unable ? { why: hand.unable } : {}) };
    return { status: 'not-found', ...(locator ? { locator } : {}), tabs: hand.tabs, note: { code: hand.fact ?? 'keys-unable', params }, ...(hand.fact ? { fact: { code: hand.fact, params } } : {}) };
  }

  private hand(): KeyboardHand {
    return new KeyboardHand(this.page, (method, arg) => this.ask(method, arg), this.quietMs);
  }

  press(step: ClickStep, how: 'once' | 'twice' | 'no-wait' | 'keys'): Promise<Pressed> {
    return this.bounded(() => this.pressStep(step, how));
  }

  private async pressStep(step: ClickStep, how: 'once' | 'twice' | 'no-wait' | 'keys'): Promise<Pressed> {
    const { name } = step.target;
    this.fresh = null;
    if ((await this.botCheck()) === 'page') return { status: 'held', note: { code: 'bot-check', params: { where: name } } };
    const probe = await this.waitFor<ClickProbe>(async () => {
      const hit = await this.ask<ClickProbe | null>('click', name);
      return hit && !hit.disabled ? hit : null;
    });
    // Shown but switched off is not the same as gone: nothing else may be pressed in its place.
    if (!probe) return { status: 'not-found', note: { code: (await this.ask<ClickProbe | null>('click', name)) ? 'clickable-disabled' : 'clickable-not-found', params: { name } } };
    return this.pressOn(probe, name, step.id, how);
  }

  private async pressOn(probe: ClickProbe, name: string, stepId: string, how: 'once' | 'twice' | 'no-wait' | 'keys'): Promise<Pressed> {
    const approved = this.mayWrite(stepId);
    const risk = riskOfClick(probe.info, name, this.page.url());
    // A bot check is never approved away: it is there for a person.
    if (risk === 'bot-check') return { status: 'held', locator: probe.locator, note: { code: 'bot-check', params: { where: name } } };
    // A press that a fault swallows sends nothing, so on a site that may be changed it needs no hold. The gate below stays shut all the same.
    const swallowed = this.ignoring && this.allowed(stepId);
    if (risk && !approved && !swallowed && this.options.sendNothing !== 'try') return { status: 'held', locator: probe.locator, note: { code: RISK_NOTE[risk], params: { name, why: risk } } };
    const handle = await this.element();
    if (await this.strayed()) return this.leftNote(name);
    if (!handle) return { status: 'not-found', note: { code: 'clickable-not-found', params: { name } } };
    try {
      this.before = new Set(await this.ask<string[]>('leaf'));
    } catch {
      this.before = new Set();
    }
    // Every press is watched and stopped if it tries to send data. A plain link only asks for a page, so the page it brings may load freely.
    const plainLink = probe.info.tag === 'a' && /^https?:/i.test(probe.info.href) && !probe.info.inForm;
    this.begin(name, stepId, approved, plainLink ? 'open' : 'wait');
    this.touch();
    this.left = null;
    this.popups = [];
    this.opened = null;
    this.early = false;
    this.lasting = !isSignInOrOut(name);
    const windowsBefore = this.windows.length;
    const extra: Pick<Pressed, 'tabs' | 'fact'> = {};
    let reacted: boolean | null = null;
    let late = false;
    if (how === 'keys') {
      const hand = this.hand();
      const there = await hand.reach();
      if (there.fact || there.unable) {
        this.finish();
        return this.byKeysOnly(name, probe.locator, there);
      }
      extra.tabs = there.tabs;
      if (await hand.focusUnseen(handle)) extra.fact = { code: 'no-focus-sign', params: { name } };
      for (const key of hand.keysFor(probe.info)) {
        await this.ask('watchStart');
        await this.page.keyboard.press(key);
        reacted = await this.settle();
        if (reacted || this.blocked.length > 0) break;
      }
      if (!reacted && this.blocked.length === 0 && !(await this.ask<boolean>('browserAsks'))) {
        this.finish();
        return { status: 'not-found', locator: probe.locator, ...extra, reacted: false, note: { code: 'keys-dead', params: { name } }, fact: { code: 'keys-dead', params: { name } } };
      }
    } else {
      await this.ask('watchStart');
      try {
        if (how === 'twice') late = await this.doublePress(handle);
        // The new page is waited for below, with the time a page gets, not with the time a press gets.
        else await handle.click({ timeout: this.timeoutMs, noWaitAfter: how === 'once' });
      } catch (error) {
        if (error instanceof NoAnswer) throw error;
        this.finish();
        return { status: 'not-found', locator: probe.locator, note: { code: 'clickable-covered', params: { name, message: String(error instanceof Error ? error.message : error).split('\n')[0] ?? '' } } };
      }
      if (how === 'no-wait') {
        this.onArrival = 'open';
        this.silent = false;
        return { status: 'ok', locator: probe.locator, note: { code: 'clicked', params: { name } } };
      }
      reacted = await this.settle();
    }
    // A message in a window of the browser is an answer to the press, although the page itself did not change.
    if (this.windows.slice(windowsBefore).some((one) => one.kind === 'alert')) reacted = true;
    const popup = await this.adoptPopup();
    if (popup === 'followed') reacted = true;
    else if (popup !== 'none') this.left = popup;
    await this.strayed();
    // A new page reads what it needs like any visitor's would. On the page that was pressed on, what comes late is still this press.
    this.finish();
    if (this.left) return { ...this.leftNote(name), locator: probe.locator };
    if (this.blocked.length > 0) return { ...this.writeNote(name), locator: probe.locator };
    if ((await this.botCheck()) === 'page') return { status: 'held', locator: probe.locator, note: { code: 'bot-check', params: { where: name } } };
    this.silent = !reacted;
    return { status: 'ok', locator: probe.locator, note: { code: 'clicked', params: { name } }, ...extra, ...(late ? { late } : {}), reacted: reacted === true || (await this.ask<boolean>('browserAsks').catch(() => false)) };
  }

  /**
   * Two real presses at the same place, as quick as a hand does it. The second one is meant for the same
   * control: when something else stands there by then, the page swallows it, so nothing else is pressed.
   * True when it was no quick double press after all: the second one came too late, or the control had moved away.
   */
  private async doublePress(handle: ElementHandle<HTMLElement>): Promise<boolean> {
    await handle.click({ timeout: this.timeoutMs, trial: true });
    const box = await handle.boundingBox();
    if (!box) return handle.click({ timeout: this.timeoutMs }).then(() => true);
    const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
    await this.ask('onlyTarget');
    const page = this.page;
    const began = Date.now();
    await page.mouse.click(x, y);
    await sleep(50);
    // A page that was loaded in between holds no guard. It is not pressed at all.
    const made = await page.evaluate((name) => (window as unknown as Record<string, Agent>)[name]?.targetAlive() ?? false, AGENT_GLOBAL).catch(() => false);
    if (made) {
      // Not `mouse.click` with a count of two: that is two whole presses more, three in all.
      await page.mouse.down({ clickCount: 2 });
      await page.mouse.up({ clickCount: 2 });
    }
    const late = cameLate(Date.now() - began, made);
    const elsewhere = await page.evaluate((name) => (window as unknown as Record<string, Agent>)[name]?.anyTarget() ?? false, AGENT_GLOBAL).catch(() => false);
    return late || elsewhere;
  }

  /** After a press nobody waited for: the page is left alone, its requests come back, and then it has to be still. */
  async answer(): Promise<void> {
    await sleep(this.options.calmMs ?? 600);
    await this.page.waitForLoadState('networkidle', { timeout: 5000 }).catch(() => undefined);
    await this.ask('watchStart').catch(() => undefined);
    await sleep(this.quietMs);
    await this.page.waitForLoadState('domcontentloaded', { timeout: this.loadMs }).catch(() => undefined);
    await this.strayed();
  }

  async isThere(name: string): Promise<boolean> {
    const hit = await this.ask<ClickProbe | null>('click', name);
    return !!hit && !hit.disabled;
  }

  /** One page back and forward again. Only inside this visit: the page the attempt began on has nothing of the site before it. */
  backAndForth(): Promise<boolean> {
    return this.bounded(() => this.goBackAndForth());
  }

  private async goBackAndForth(): Promise<boolean> {
    const before = this.page.url();
    const options = { waitUntil: 'commit', timeout: 5000 } as const;
    await this.page.goBack(options).catch(() => null);
    await sleep(this.quietMs);
    const away = this.page.url();
    if (away === before) return false;
    // Back past the first page of the visit: that is no page of the site.
    const outside = !URL.canParse(away) || !isAllowedHost(new URL(away).host, this.base.host);
    await this.page.goForward(options).catch(() => null);
    await sleep(this.quietMs);
    if (this.page.url() !== before) await this.goto(before);
    return !outside;
  }

  follow(path: string): Promise<Pressed | 'here' | null> {
    return this.bounded(() => this.followLink(path));
  }

  private async followLink(path: string): Promise<Pressed | 'here' | null> {
    const target = this.url(path);
    const before = this.page.url();
    this.fresh = null;
    if (sameAddress(before, target)) return 'here';
    const probe = await this.ask<ClickProbe | null>('linkTo', target);
    if (!probe) return null;
    const name = probe.locator.strategy === 'role' ? probe.locator.name : maskUrl(path);
    const seen = await this.pressOn(probe, name, '', 'once');
    if (seen.status === 'ok' && seen.reacted === false && this.page.url() === before) return { ...seen, status: 'not-found', note: { code: 'dead-link', params: { name } }, fact: { code: 'dead-link', params: { name } } };
    return seen;
  }

  async look(step: ClickStep | FillStep): Promise<{ code: 'no-words' | 'no-label'; params: Record<string, string> } | null> {
    const code = await this.ask<'no-words' | 'no-label' | null>('nameless', JSON.stringify([step.kind, step.target.name]));
    return code ? { code, params: { name: step.target.name } } : null;
  }

  /** Reaches the field with Tab and types with the keyboard. */
  type(step: FillStep): Promise<Pressed> {
    return this.bounded(() => this.fill(step, this.hand()));
  }

  private async fill(step: FillStep, keys?: KeyboardHand): Promise<Pressed> {
    this.fresh = null;
    const probe = await this.waitFor<FieldProbe>(() => this.ask<FieldProbe | null>('field', step.target.name));
    if (!probe) return { status: 'not-found', note: { code: 'field-not-found', params: { name: step.target.name } } };
    const handle = await this.element();
    // Nothing is typed into another website, least of all a password.
    if (await this.strayed()) return this.leftNote(step.target.name);
    if (!handle) return { status: 'not-found', note: { code: 'field-not-found', params: { name: step.target.name } } };
    // A value the user marked as secret is masked everywhere, whatever kind of field it goes into.
    if ((probe.secret || step.secret) && step.value) this.typed.add(step.value);
    const approved = this.mayWrite(step.id);
    // Typing changes nothing by itself. A field that sends what is typed as it is typed is stopped unless approved.
    this.begin(step.target.name, step.id, approved, 'wait');
    this.touch();
    let tabs = 0;
    try {
      if (keys) {
        const typed = await keys.type(probe.tag, handle, step.value);
        tabs = typed.tabs;
        if (typed.fact || typed.unable) {
          this.finish();
          return this.byKeysOnly(step.target.name, probe.locator, typed);
        }
      } else if (probe.tag === 'select') {
        // The choices may still be on their way.
        if (!(await this.waitFor(async () => ((await this.ask<boolean>('hasChoice', step.value)) ? true : null)))) {
          this.finish();
          return { status: 'not-found', locator: probe.locator, note: noChoice(step, probe.secret || step.secret !== undefined) };
        }
        const chosen = await handle.selectOption({ value: step.value }, { timeout: this.timeoutMs }).catch(() => [] as string[]);
        if (chosen.length === 0) await handle.selectOption({ label: step.value }, { timeout: this.timeoutMs });
      } else await handle.fill(step.value, { timeout: this.timeoutMs });
    } catch (error) {
      this.finish();
      return { status: 'not-found', locator: probe.locator, note: { code: 'field-not-editable', params: { name: step.target.name, message: maskSecrets(String(error instanceof Error ? error.message : error).split('\n')[0] ?? '', this.typed) } } };
    }
    this.early = true;
    await sleep(this.quietMs);
    this.finish();
    if (this.blocked.length > 0) return { ...this.writeNote(step.target.name), locator: probe.locator };
    return { status: 'ok', ...(tabs > 0 ? { tabs } : {}), locator: probe.locator, note: { code: probe.secret || step.secret ? 'filled-secret' : 'filled', params: probe.secret || step.secret ? { name: step.target.name } : { name: step.target.name, value: step.value } } };
  }

  perform(step: Step): Promise<StepObservation> {
    return this.fromStep(step, () => this.bounded(() => this.performStep(step)));
  }

  /** A whole step, for the waits inside it that have no limit of their own. */
  private async bounded<T>(work: () => Promise<T>): Promise<T> {
    const limit = this.loadMs * STEP_LOADS;
    try {
      return await within(work(), limit);
    } catch (error) {
      if (error instanceof NoAnswer) this.mute ??= error;
      throw error;
    }
  }

  /** What a step came to, together with what the page asked or said in windows of the browser meanwhile. */
  private async fromStep(step: Step, work: () => Promise<StepObservation>): Promise<StepObservation> {
    let seen: StepObservation;
    try {
      seen = await work();
    } catch (error) {
      // "Leave this page?" was answered with no, so the page stayed: that is our doing.
      const stayed = this.windows.slice(this.told).find((one) => one.kind === 'beforeunload');
      if (!stayed) throw error;
      seen = this.windowNote(stayed);
    }
    const fresh = this.windows.slice(this.told);
    this.told = this.windows.length;
    const doubt = this.windowDoubt(step, seen);
    if (doubt) return doubt;
    const [first] = fresh;
    return first ? { ...seen, note: { ...seen.note, params: { ...seen.note.params, window: first.kind, windowText: [...new Set(fresh.map((one) => one.text))].join(' | ').slice(0, 300) } } } : seen;
  }

  private windowNote(one: BrowserWindow): StepObservation {
    return { status: 'held', note: { code: 'dialog-dismissed', params: { text: one.text } } };
  }

  /**
   * A question of the browser was answered with "no", so what the test was about did not happen. After that something
   * missing is no bug, and a text that is not there is no proof. A message ("Saved") that was only in such a window was
   * there, but not on the page.
   */
  private windowDoubt(step: Step, seen: StepObservation): StepObservation | null {
    if (seen.status === 'held' || seen.status === 'error' || seen.status === 'unsupported') return null;
    const question = this.windows.find((one) => one.kind !== 'alert');
    if (question && (seen.status !== 'ok' || step.kind === 'expectHidden')) return this.windowNote(question);
    if (seen.status !== 'check-failed' || step.kind !== 'expectVisible') return null;
    const plain = (text: string): string => text.replace(/\s+/g, ' ').trim().toLowerCase();
    const message = this.windows.find((one) => plain(one.text).includes(plain(step.text)));
    return message ? this.windowNote(message) : null;
  }

  private async performStep(step: Step): Promise<StepObservation> {
    const fresh = this.fresh;
    this.fresh = null;
    // A page can send the browser away by itself, some time after it was opened: look before anything is read, typed or pressed.
    await this.strayed();
    // The browser was taken off the named site and is standing on an empty page: only opening a page of the site goes on.
    if (this.left && step.kind !== 'open' && this.page.url() === 'about:blank') return this.leftNote('target' in step ? step.target.name : '');
    const waiting = this.lateSend();
    if (waiting) return waiting;
    const seen = await this.doStep(step, fresh);
    // Moved away while the step was looking: what it read may be another website's, so it proves nothing.
    if (step.kind !== 'open' && seen.status !== 'held' && (await this.strayed())) return this.leftNote('target' in step ? step.target.name : '');
    if (seen.status === 'check-failed' && this.muted && this.shutBy) return this.writeNote(this.shutBy.name, this.shutBy.id);
    // The page asked an address of another domain for something, and we stopped it: what is missing now is missing because of us.
    if (this.away && (seen.status === 'check-failed' || (seen.status === 'unconfirmed' && seen.note.code === 'check-unconfirmed'))) return { status: 'held', note: { code: 'needs-approval', params: { name: this.away.name, why: 'sent-elsewhere', what: this.away.what, host: this.away.host, ...(this.away.id ? { step: this.away.id } : {}) } } };
    return (seen.status === 'held' ? null : this.lateSend()) ?? seen;
  }

  private async doStep(step: Step, fresh: string | null): Promise<StepObservation> {
    switch (step.kind) {
      case 'open': {
        // Opening a page asks only for that page, unless its address is itself an action ("/logout").
        if (isActionAddress(step.path) && !this.mayWrite(step.id)) return { status: 'held', note: { code: 'needs-approval', params: { name: maskUrl(step.path), why: 'changes-data' } } };
        const address = this.url(step.path);
        if (address !== fresh) await this.goto(address);
        if (this.left) return this.leftNote(maskUrl(step.path));
        this.arrived(address);
        if ((await this.botCheck()) === 'page') return { status: 'held', note: { code: 'bot-check', params: { where: maskUrl(step.path) } } };
        return { status: 'ok', note: { code: 'opened', params: { path: maskUrl(step.path) } } };
      }
      case 'click': {
        const { status, note, locator } = await this.press(step, 'once');
        return { status, note, ...(locator ? { locator } : {}) };
      }
      case 'fill':
        return this.fill(step);
      case 'expectVisible': {
        const seen = await this.waitFor<true>(async () => ((await this.seesNow(step.text)) ? true : null));
        if (!seen) return { status: 'check-failed', note: { code: 'text-not-seen', params: { text: step.text } } };
        this.vouched = this.page.url();
        return this.held({ status: 'ok', locator: { strategy: 'text', text: step.text }, note: { code: 'text-seen', params: { text: step.text } } });
      }
      case 'expectHidden': {
        // The text must stay absent for the whole settle time, so a late message is caught: the Lab's own loop.
        const deadline = Date.now() + (this.early ? this.lateMs : this.settleMs);
        this.early = false;
        for (;;) {
          if (await this.seesNow(step.text)) return { status: 'check-failed', note: { code: 'text-seen-unexpectedly', params: { text: step.text } } };
          if (Date.now() >= deadline) break;
          await sleep(Math.min(HIDDEN_POLL_MS, this.pollMs));
        }
        const doubt = await this.doubt(step.text);
        if (doubt) return doubt;
        return this.held({ status: 'ok', locator: { strategy: 'text', text: step.text }, note: { code: 'text-absent', params: { text: step.text } } });
      }
      case 'expectValue': {
        const expected = describeValue(step.expected);
        let seen: string | null = null;
        const ok = await this.waitFor<true>(async () => {
          seen = await this.ask<string | null>('labelled', step.label);
          return seen !== null && valueMatches(seen, step.label, step.expected) ? true : null;
        });
        if (ok) this.vouched = this.page.url();
        if (ok) return this.held({ status: 'ok', locator: { strategy: 'labelled-value', label: step.label }, note: { code: 'value-matched', params: { label: step.label, expected } } });
        if (seen === null) {
          const { missing, seen: others } = await this.ask<MissingLabel>('missing', JSON.stringify([step.label, step.expected]));
          // The check was reached and the app shows no such value anywhere: that is the app's failure, not the tool's.
          if (missing) return { status: 'check-failed', note: { code: 'value-missing', params: { label: step.label, expected } } };
          return { status: 'not-found', note: others.length > 0 ? { code: 'label-unclear', params: { label: step.label, seen: maskSecrets(others.join(', '), this.typed) } } : { code: 'label-not-found', params: { label: step.label } } };
        }
        const beside = await this.ask<string[]>('beside', step.label);
        if (beside.some((value) => valueMatches(`${step.label} ${value}`, step.label, step.expected))) return { status: 'not-found', note: { code: 'value-in-other-column', params: { label: step.label, expected } } };
        const tidy = (text: string): string => text.replace(/\s+/g, ' ').trim();
        const actual = tidy(seen as string).replace(tidy(step.label), '').replace(/^[\s:\uFF1A]+/, '').trim();
        return { status: 'check-failed', locator: { strategy: 'labelled-value', label: step.label }, note: { code: 'value-mismatch', params: { label: step.label, expected, actual: maskSecrets(actual, this.typed) } } };
      }
      case 'observe': {
        await sleep(this.settleMs);
        let observed = (await this.ask<PageSurvey>('survey')).messages;
        if (observed.length === 0) {
          const shown = await this.ask<string[]>('leaf');
          const clean = hideAcross(shown, this.typed);
          observed = [...new Set(clean.filter((text, i) => text !== '' && !this.before.has(shown[i] ?? '')))].slice(0, 5);
        }
        observed = observed.map((text) => maskSecrets(text, this.typed));
        if (observed.length === 0) return { status: 'ok', observed, note: { code: 'observed-nothing', params: {} } };
        return { status: 'ok', observed, note: { code: 'observed', params: { text: observed.join(' | ') } } };
      }
      default:
        return unsupportedStep(step, 'playwright');
    }
  }

  protect(values: readonly string[]): void {
    for (const value of values) if (value !== '') this.typed.add(value);
  }

  showed(evidence: Evidence, value: string): boolean {
    const text = this.shown.get(evidence);
    // Not knowing counts as shown: a picture nobody can vouch for is left out.
    if (text === null) return true;
    return holdsSecret([evidence.url, evidence.title, evidence.visibleText, text ?? ''].join('\n'), [value]);
  }

  async seesNow(text: string): Promise<boolean> {
    return (await this.ask<boolean>('seesText', text)) === true || this.framesSee(this.page.mainFrame(), text);
  }

  /** A page inside the page is on the screen as well, also when it comes from another website. Only its text is read. */
  private async framesSee(outer: Frame, text: string): Promise<boolean> {
    const inner = outer.childFrames();
    if (inner.length === 0) return false;
    try {
      const shown = (await outer.evaluate((name) => (window as unknown as Record<string, Agent>)[name]?.frames(), AGENT_GLOBAL)) ?? [];
      for (const frame of inner) {
        const at = await (await frame.frameElement()).evaluate((el) => [...document.querySelectorAll('iframe, frame')].indexOf(el as HTMLIFrameElement));
        if (!shown.includes(at)) continue;
        const sees = await frame.evaluate(([name, wanted]) => (window as unknown as Record<string, Agent>)[name as string]?.seesText(wanted as string), [AGENT_GLOBAL, text]);
        if (sees || (await this.framesSee(frame, text))) return true;
      }
    } catch {
      // A frame that is going away or loading: the next look asks again.
    }
    return false;
  }

  async valueNow(label: string, expected: ValueSpec): Promise<boolean> {
    const seen = await this.ask<string | null>('labelled', label);
    return seen !== null && valueMatches(seen, label, expected);
  }

  async capture(): Promise<Evidence> {
    const page = this.page;
    const address = new URL(page.url());
    const bare = (): Evidence => ({ takenAt: Date.now(), url: maskUrl(`${address.pathname}${address.search}${address.hash}`, this.typed), title: '', visibleText: '' });
    // A page that does not answer has nothing to show either.
    if (this.mute) return bare();
    try {
      // A picture that takes long says nothing about the page, so the page is still asked at the next step.
      return await within(this.evidenceOf(page), CAPTURE_MS);
    } catch (error) {
      if (error instanceof NoAnswer) return bare();
      throw error;
    }
  }

  private async evidenceOf(page: Page): Promise<Evidence> {
    await this.strayed();
    const address = new URL(page.url());
    const evidence: Evidence = {
      takenAt: Date.now(),
      url: maskUrl(`${address.pathname}${address.search}${address.hash}`, this.typed),
      title: maskSecrets(await page.title().catch(() => ''), this.typed),
      visibleText: maskSecrets(await this.ask<string>('text', JSON.stringify([...this.typed])).catch(() => ''), this.typed),
    };
    if (this.options.screenshots !== false && this.pictures) {
      const picture = await this.pictures.take(page, [...this.typed]);
      this.shown.set(evidence, picture.text);
      if (picture.data) evidence.screenshot = picture.data;
      else if (picture.unsafe) evidence.pictureLeftOut = 'secret';
    }
    return evidence;
  }
}
