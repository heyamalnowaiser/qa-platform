import type { BrowserContext, Page, Response } from '@playwright/test';
import type { AccessibilityFacts, ConsoleFacts, LinkAnswer, LinkFacts, LoadTimes, RuleHit } from '@qa/checks';
import { isActionAddress } from '@qa/core';
import type { PageArabic, PageLayout } from '@qa/runner-web';
import { AGENT_GLOBAL } from './agent-name';
import { isAllowedHost, maskSecrets, maskUrl, sameSite } from './safety';

/**
 * Collects the facts of a page check in a real browser. It opens, reads and measures; it presses
 * nothing and sends nothing. Every address it asks for is on the site the project names.
 */

/** Runs inside the page: no Playwright wrapper, so nothing here may use names from outside. */
async function agent<T>(page: Page, method: 'layout' | 'arabic' | 'everyLink' | 'screen'): Promise<T> {
  return (await page.evaluate(([name, what]) => {
    const found = (window as unknown as Record<string, Record<string, () => unknown> | undefined>)[name as string];
    if (!found) throw new Error('qa-agent-missing');
    return found[what as string]?.();
  }, [AGENT_GLOBAL, method] as const)) as T;
}

/** Scripts may still be filling the page after it loaded: wait until the text stands still, never for ever. */
export async function calm(page: Page, limitMs = 6000): Promise<void> {
  const end = Date.now() + limitMs;
  let last = '';
  let same = 0;
  while (Date.now() < end && same < 3) {
    await page.waitForTimeout(250);
    const now = await page.evaluate(() => `${document.body?.innerText.length ?? 0}:${document.querySelectorAll('*').length}:${document.querySelector('[aria-busy="true"]') !== null}`).catch(() => 'loading');
    same = now === last && !now.endsWith('true') ? same + 1 : 0;
    last = now;
  }
  await page.evaluate(() => document.fonts?.ready.then(() => true)).catch(() => undefined);
}

export const layoutOf = (page: Page): Promise<PageLayout> => agent<PageLayout>(page, 'layout');
export const arabicOf = (page: Page): Promise<PageArabic> => agent<PageArabic>(page, 'arabic');

/** The success criteria of WCAG 2.0, 2.1 and 2.2 at levels A and AA. */
export const AXE_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

interface AxeAnswer {
  engine: string;
  passes: number;
  violations: RuleHit[];
  unsure: RuleHit[];
}

export async function accessibilityOf(page: Page, axeSource: string, locale: Record<string, unknown> | null = null): Promise<AccessibilityFacts> {
  await page.evaluate(axeSource);
  return page.evaluate(
    async ([tags, words]) => {
      const axe = (window as unknown as { axe: { version: string; configure(o: unknown): void; run(what: unknown, how: unknown): Promise<Record<'passes' | 'violations' | 'incomplete', Array<{ id: string; impact: string | null; help: string; nodes: Array<{ html: string }> }>>> } }).axe;
      if (words) axe.configure({ locale: words });
      const answer = await axe.run(document, { runOnly: { type: 'tag', values: tags }, iframes: false });
      const hits = (list: typeof answer.passes) => list.map((rule) => ({ id: rule.id, impact: rule.impact, help: rule.help, nodes: rule.nodes.slice(0, 20).map((node) => node.html.slice(0, 200)) }));
      return { engine: `axe-core ${axe.version}`, passes: answer.passes.length, violations: hits(answer.violations), unsure: hits(answer.incomplete) } satisfies AxeAnswer;
    },
    [AXE_TAGS, locale] as const,
  );
}

/** Listens to a page from before it opens. Attach it to the clean context, then read it when the page is calm. */
export class ConsoleWatch {
  private readonly errors: string[] = [];
  private readonly failed = new Map<string, { what: string; status: number }>();
  private foreign = 0;
  private readonly from = Date.now();

  constructor(context: BrowserContext, host: string) {
    const own = (address: string): boolean => !address || !URL.canParse(address) || sameSite(new URL(address).hostname, new URL(`http://${host}`).hostname);
    context.on('weberror', (error) => this.errors.push(maskSecrets(String(error.error().message)).slice(0, 400)));
    context.on('console', (message) => {
      if (message.type() !== 'error') return;
      // The browser writes its own line for a file that did not arrive; the request itself is reported below, with its address.
      if (/^Failed to load resource/.test(message.text())) return;
      if (own(message.location().url)) this.errors.push(maskSecrets(message.text()).slice(0, 400));
      else this.foreign++;
    });
    const request = (address: string, method: string, status: number): void => {
      if (!/^https?:/.test(address)) return;
      if (!own(address)) this.foreign++;
      // A browser asks for this picture by itself; a site without one is not broken.
      else if (!/\/favicon\.ico$/.test(new URL(address).pathname)) this.failed.set(`${method} ${address}`, { what: `${method} ${maskUrl(address)}`.slice(0, 400), status });
    };
    context.on('response', (response: Response) => {
      if (response.status() >= 400) request(response.url(), response.request().method(), response.status());
    });
    context.on('requestfailed', (one) => {
      // Stopped by the page itself or by this engine's own guard: not the site's failure.
      if (!/ABORTED|BLOCKED_BY_CLIENT/i.test(one.failure()?.errorText ?? '')) request(one.url(), one.method(), 0);
    });
  }

  facts(): ConsoleFacts {
    return { errors: [...this.errors], failedRequests: [...this.failed.values()], fromStart: true, watchedMs: Date.now() - this.from, foreign: this.foreign };
  }
}

/** Reads the first paint, the biggest paint and the jumps. Must be in the page before its own scripts. */
export const SPEED_PROBE = `(() => {
  const seen = { biggest: 0, jump: 0, window: 0, last: 0, first: 0 };
  Object.defineProperty(window, '__qaSpeed', { value: seen, enumerable: false });
  const watch = (type, use) => { try { new PerformanceObserver((list) => list.getEntries().forEach(use)).observe({ type, buffered: true }); } catch {} };
  watch('largest-contentful-paint', (entry) => { seen.biggest = Math.max(seen.biggest, entry.startTime); });
  // Jumps are added up in sessions: gaps under one second, five seconds at most. The worst session counts.
  watch('layout-shift', (entry) => {
    if (entry.hadRecentInput) return;
    const near = entry.startTime - seen.last < 1000 && entry.startTime - seen.first < 5000;
    if (!near) { seen.window = 0; seen.first = entry.startTime; }
    seen.window += entry.value;
    seen.last = entry.startTime;
    seen.jump = Math.max(seen.jump, seen.window);
  });
})();`;

export async function speedOf(page: Page): Promise<LoadTimes> {
  return page.evaluate(() => {
    const seen = (window as unknown as { __qaSpeed?: { biggest: number; jump: number } }).__qaSpeed;
    const [nav] = performance.getEntriesByType('navigation') as PerformanceNavigationTiming[];
    const files = performance.getEntriesByType('resource') as PerformanceResourceTiming[];
    const first = performance.getEntriesByName('first-contentful-paint')[0]?.startTime;
    return {
      ...(first ? { first } : {}),
      ...(seen?.biggest ? { biggest: seen.biggest } : {}),
      ...(seen ? { jump: seen.jump } : {}),
      loaded: nav?.loadEventEnd || performance.now(),
      bytes: (nav?.transferSize ?? 0) + files.reduce((sum, file) => sum + file.transferSize, 0),
      requests: files.length + 1,
    };
  });
}

export interface LinkOptions {
  /** The host the project names. */
  host: string;
  /** What robots.txt allows; everything when the site has none. */
  allowed?: (path: string) => boolean;
  max?: number;
  pauseMs?: number;
  shouldStop?: () => boolean;
}
const MAX_LINKS = 60;
const MAX_SCREENS = 15;
/** After this many links in a row without any answer the site is not asked again: each one takes its full waiting time. */
const MOST_SILENT = 3;

/**
 * Follows every link of the page that stays on the site, by asking for it (HEAD, then GET when HEAD is refused).
 * A screen inside the page ("#/cart") has no address a server knows, so it is opened in the page.
 */
export async function linksOf(page: Page, options: LinkOptions): Promise<LinkFacts> {
  const facts: LinkFacts = { checked: [], foreign: 0, skipped: 0, overLimit: 0 };
  const start = page.url();
  const base = start.replace(/#.*$/, '');
  const all = await agent<Array<{ name: string; href: string; here: boolean | null }>>(page, 'everyLink');
  const asked = new Map<string, Pick<LinkAnswer, 'state' | 'detail'>>();
  const screens: Array<{ name: string; href: string }> = [];
  let silent = 0;
  for (const link of all) {
    if (options.shouldStop?.()) break;
    const url = new URL(link.href);
    if (!isAllowedHost(url.host, options.host)) {
      facts.foreign++;
      continue;
    }
    const shown = maskUrl(`${url.pathname}${url.search}${url.hash}`);
    if (link.here !== null) {
      facts.checked.push({ name: link.name, href: shown, state: link.here ? 'ok' : 'gone', detail: link.here ? 'on-page' : 'no-place' });
      continue;
    }
    if (isActionAddress(link.href) || options.allowed?.(`${url.pathname}${url.search}`) === false) {
      facts.skipped++;
      continue;
    }
    // The address of this very page, as in a menu: it is open, so the link works. Only "#/cart" is another screen of it.
    if (link.href.replace(/#.*$/, '') === base && !/#!?\//.test(link.href)) {
      facts.checked.push({ name: link.name, href: shown, state: 'ok', detail: 'on-page' });
      continue;
    }
    if (link.href.replace(/#.*$/, '') === base) {
      screens.push({ name: link.name, href: link.href });
      continue;
    }
    const address = link.href.replace(/#.*$/, '');
    let answer = asked.get(address);
    if (!answer) {
      if (asked.size >= (options.max ?? MAX_LINKS)) {
        facts.overLimit++;
        continue;
      }
      if (silent >= MOST_SILENT) {
        facts.unanswered = (facts.unanswered ?? 0) + 1;
        continue;
      }
      if (asked.size > 0 && options.pauseMs) await page.waitForTimeout(options.pauseMs);
      answer = await askFor(page, address, options.host);
      silent = answer.detail === 'no answer' ? silent + 1 : 0;
      asked.set(address, answer);
    }
    facts.checked.push({ name: link.name, href: shown, ...answer });
  }
  if (screens.length > 0 && !options.shouldStop?.()) {
    const open = async (href: string): Promise<string> => {
      await page.evaluate((to) => { window.location.href = to; }, href);
      await calm(page, 3000);
      return agent<string>(page, 'screen');
    };
    // What this app shows for a screen it does not have. Many apps quietly show their first screen.
    const nowhere = await open(`${base}#/qa-no-such-screen`);
    for (const [index, link] of screens.entries()) {
      const shown = maskUrl(link.href.slice(link.href.indexOf('#')));
      if (index >= MAX_SCREENS) {
        facts.overLimit++;
        continue;
      }
      const screen = await open(link.href);
      const root = /#[!]?\/?$/.test(link.href);
      facts.checked.push({ name: link.name, href: shown, ...(screen.trim() === '' ? { state: 'gone' as const, detail: 'blank' } : screen === nowhere && !root ? { state: 'unknown' as const, detail: 'same-as-unknown' } : { state: 'ok' as const, detail: 'opened' }) });
    }
    await page.goto(start, { waitUntil: 'domcontentloaded', timeout: 10_000 }).catch(() => undefined);
  }
  return facts;
}

/** One address on the named site. A redirect is followed by hand, and only while it stays there. */
async function askFor(page: Page, address: string, host: string): Promise<Pick<LinkAnswer, 'state' | 'detail'>> {
  try {
    for (const method of ['HEAD', 'GET'] as const) {
      let at = address;
      for (let hop = 0; hop < 6; hop++) {
        const answer = await page.request.fetch(at, { method, maxRedirects: 0, timeout: 10_000, failOnStatusCode: false });
        const status = answer.status();
        const next = answer.headers().location;
        await answer.dispose();
        if (status >= 300 && status < 400 && next) {
          const to = new URL(next, at);
          if (!isAllowedHost(to.host, host)) return { state: 'ok', detail: `leads to ${to.host}` };
          if (isActionAddress(to.href)) return { state: 'unknown', detail: String(status) };
          at = to.href;
          continue;
        }
        // Some servers refuse HEAD, or answer it wrongly, while the page itself opens.
        if (method === 'HEAD' && status >= 400) break;
        if (status === 404 || status === 410) return { state: 'gone', detail: String(status) };
        if (status >= 500) return { state: 'error', detail: String(status) };
        return status >= 400 ? { state: 'unknown', detail: String(status) } : { state: 'ok', detail: String(status) };
      }
    }
    return { state: 'unknown', detail: 'too many redirects' };
  } catch {
    return { state: 'unknown', detail: 'no answer' };
  }
}

/** Two pictures of the whole page, one after the other: where they differ, the page moves by itself. */
export async function picturesOfPage(page: Page, maxHeight = 6000): Promise<{ first: Buffer; second: Buffer; cutFrom?: number }> {
  const size = await page.evaluate(() => ({ width: document.documentElement.clientWidth, height: Math.max(document.documentElement.scrollHeight, document.body?.scrollHeight ?? 0) }));
  const clip = { x: 0, y: 0, width: Math.max(1, size.width), height: Math.max(1, Math.min(size.height, maxHeight)) };
  const shot = (): Promise<Buffer> => page.screenshot({ fullPage: true, clip, type: 'png', animations: 'disabled', caret: 'hide', timeout: 20_000 });
  const first = await shot();
  await page.waitForTimeout(700);
  return { first, second: await shot(), ...(size.height > maxHeight ? { cutFrom: size.height } : {}) };
}
