import axeUrl from 'axe-core/axe.min.js?url';
import { couldNot, judgeAccessibility, judgeArabic, judgeConsole, judgeLayout, judgeLinks, judgeSpeed, SPEED_LOADS, type CheckKind, type ConsoleFacts, type Judged, type LinkFacts, type LoadTimes, type RuleHit } from '@qa/checks';
import { isActionAddress } from '@qa/core';
import { leafTexts, lookAtArabic, lookAtLayout, lookAtLinks } from '@qa/runner-web';
import { demoAddress } from './host';

/**
 * The page checks inside the Lab: the demo app is opened in a frame of this very page and looked at.
 * The same collecting code and the same rules as the local app, without a second browser. What a
 * frame cannot give (pictures of the page, a cold first visit) is not offered, or said beside the result.
 */

const DOM = { useLayout: true };
const wait = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));
/** One turn of the event loop. A timer is held back to 4 ms and more, which is too slow to be there before the page's script. */
const turn = (): Promise<void> =>
  new Promise((resolve) => {
    const channel = new MessageChannel();
    channel.port1.onmessage = () => {
      channel.port1.close();
      resolve();
    };
    channel.port2.postMessage(0);
  });

type Frame = Window & typeof globalThis;
interface Opened {
  view: Frame;
  doc: Document;
  watch: ConsoleFacts;
  started: number;
}

export class LabChecks {
  constructor(
    private readonly frame: HTMLIFrameElement,
    private readonly siteBase: string,
  ) {}

  private async blank(): Promise<void> {
    const gone = new Promise((resolve) => this.frame.addEventListener('load', resolve, { once: true }));
    this.frame.src = 'about:blank';
    await Promise.race([gone, wait(2000)]);
  }

  /** Opens the page from nothing and listens to it before its own script runs, when the browser lets us be that early. */
  private async open(address: string): Promise<Opened> {
    await this.blank();
    const target = demoAddress(this.siteBase, address).href;
    const loaded = new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('The page did not finish loading in time')), 15_000);
      this.frame.addEventListener('load', () => (clearTimeout(timer), resolve()), { once: true });
    });
    loaded.catch(() => undefined);
    const started = performance.now();
    this.frame.src = target;
    let view: Frame | null = null;
    while (performance.now() - started < 15_000) {
      const now = this.frame.contentWindow as Frame | null;
      if (now && now.location.href !== 'about:blank' && now.document.documentElement) {
        view = now;
        break;
      }
      await turn();
    }
    if (!view) throw new Error('The page did not open');
    const watch: ConsoleFacts = { errors: [], failedRequests: [], fromStart: !view.document.getElementById('app')?.firstElementChild, watchedMs: 0, foreign: 0 };
    view.addEventListener(
      'error',
      (event) => {
        // A script error carries a message; a file that did not arrive only names the element that asked for it.
        const message = (event as Partial<ErrorEvent>).message;
        if (message !== undefined) watch.errors.push(String(message).slice(0, 400));
        else {
          const from = event.target as unknown as { src?: string; href?: string } | null;
          watch.failedRequests.push({ what: `GET ${shown(from?.src ?? from?.href ?? '')}`, status: 0 });
        }
      },
      true,
    );
    view.addEventListener('unhandledrejection', (event) => watch.errors.push(String((event.reason as Error | undefined)?.message ?? event.reason).slice(0, 400)));
    const console = (view as unknown as { console: Console }).console;
    const say = console.error.bind(console);
    console.error = (...parts: unknown[]) => {
      watch.errors.push(parts.map((part) => (part instanceof Error || (typeof part === 'object' && part !== null && 'message' in part) ? String((part as Error).message) : String(part))).join(' ').slice(0, 400));
      say(...parts);
    };
    await loaded;
    await this.calm();
    watch.watchedMs = performance.now() - started;
    for (const file of view.performance.getEntriesByType('resource') as PerformanceResourceTiming[]) {
      if (file.responseStatus >= 400 && !watch.failedRequests.some((one) => one.what.endsWith(shown(file.name)))) watch.failedRequests.push({ what: `GET ${shown(file.name)}`, status: file.responseStatus });
    }
    return { view, doc: view.document, watch, started };
  }

  private async calm(limit = 5000): Promise<void> {
    const end = performance.now() + limit;
    let last = '';
    let same = 0;
    while (performance.now() < end && same < 3) {
      await wait(120);
      const doc = this.frame.contentDocument;
      const now = `${doc?.body?.textContent?.length ?? 0}:${doc?.querySelectorAll('*').length ?? 0}:${String(doc?.querySelector('[aria-busy="true"]') !== null)}`;
      same = now === last && !now.endsWith('true') ? same + 1 : 0;
      last = now;
    }
  }

  async run(kind: CheckKind, address: string): Promise<Judged> {
    try {
      switch (kind) {
        case 'ui': {
          const { doc } = await this.open(address);
          return judgeLayout(lookAtLayout(doc, DOM));
        }
        case 'arabic': {
          const { doc } = await this.open(address);
          return judgeArabic(lookAtArabic(doc, DOM));
        }
        case 'console':
          return judgeConsole((await this.open(address)).watch);
        case 'accessibility':
          return await this.accessibility(address);
        case 'links':
          return judgeLinks(await this.links(address));
        case 'speed':
          return await this.speed(address);
        default:
          return couldNot('');
      }
    } catch (error) {
      return couldNot((error instanceof Error ? error.message : String(error)).slice(0, 300));
    }
  }

  private async accessibility(address: string): Promise<Judged> {
    const { view, doc } = await this.open(address);
    await new Promise<void>((resolve, reject) => {
      const script = doc.createElement('script');
      script.src = axeUrl;
      script.onload = () => resolve();
      script.onerror = () => reject(new Error('axe-core did not load'));
      doc.head.append(script);
    });
    const axe = (view as unknown as { axe: { version: string; run(what: unknown, how: unknown): Promise<Record<'passes' | 'violations' | 'incomplete', Array<{ id: string; impact: string | null; help: string; nodes: Array<{ html: string }> }>>> } }).axe;
    const answer = await axe.run(doc, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] } });
    const hits = (list: typeof answer.passes): RuleHit[] => list.map((rule) => ({ id: rule.id, impact: rule.impact, help: rule.help, nodes: rule.nodes.slice(0, 20).map((node) => node.html.slice(0, 200)) }));
    return judgeAccessibility({ engine: `axe-core ${axe.version}`, passes: answer.passes.length, violations: hits(answer.violations), unsure: hits(answer.incomplete) });
  }

  private async links(address: string): Promise<LinkFacts> {
    const { view, doc } = await this.open(address);
    const facts: LinkFacts = { checked: [], foreign: 0, skipped: 0, overLimit: 0 };
    const base = view.location.href.replace(/#.*$/, '');
    const all = lookAtLinks(doc, DOM);
    const screen = async (hash: string): Promise<string> => {
      view.location.hash = hash;
      await this.calm(2500);
      return leafTexts(view.document, DOM).join(' | ');
    };
    const nowhere = all.some((link) => link.here === null && link.href.startsWith(`${base}#`)) ? await screen('#/qa-no-such-screen') : '';
    for (const link of all) {
      const url = new URL(link.href);
      if (url.origin !== window.location.origin) facts.foreign++;
      else if (isActionAddress(link.href)) facts.skipped++;
      else if (link.here !== null) facts.checked.push({ name: link.name, href: shown(link.href), state: link.here ? 'ok' : 'gone', detail: link.here ? 'on-page' : 'no-place' });
      else if (link.href.startsWith(`${base}#`)) {
        const text = await screen(url.hash);
        facts.checked.push({ name: link.name, href: url.hash, ...(text.trim() === '' ? { state: 'gone' as const, detail: 'blank' } : text === nowhere && !/^#!?\/?$/.test(url.hash) ? { state: 'unknown' as const, detail: 'same-as-unknown' } : { state: 'ok' as const, detail: 'opened' }) });
      } else {
        const status = await fetch(link.href.replace(/#.*$/, ''), { method: 'GET', cache: 'no-store' }).then((answer) => answer.status, () => 0);
        facts.checked.push({ name: link.name, href: shown(link.href), state: status === 0 ? 'unknown' : status === 404 || status === 410 ? 'gone' : status >= 500 ? 'error' : status >= 400 ? 'unknown' : 'ok', detail: status === 0 ? 'no answer' : String(status) });
      }
    }
    return facts;
  }

  private async speed(address: string): Promise<Judged> {
    const loads: LoadTimes[] = [];
    for (let i = 0; i < SPEED_LOADS; i++) {
      const { view } = await this.open(address);
      let jump = 0;
      let biggest = 0;
      // What already happened is handed over too ("buffered").
      const watch = (type: string, use: (entry: PerformanceEntry & { value?: number }) => void): void => {
        try {
          new view.PerformanceObserver((list) => list.getEntries().forEach(use)).observe({ type, buffered: true });
        } catch {
          // This browser does not measure it. Then nothing is said about it.
        }
      };
      watch('layout-shift', (entry) => (jump += entry.value ?? 0));
      watch('largest-contentful-paint', (entry) => (biggest = Math.max(biggest, entry.startTime)));
      await wait(150);
      const [nav] = view.performance.getEntriesByType('navigation') as PerformanceNavigationTiming[];
      const first = view.performance.getEntriesByName('first-contentful-paint')[0]?.startTime;
      loads.push({ ...(first ? { first } : {}), ...(biggest ? { biggest } : {}), ...(first ? { jump } : {}), loaded: nav?.loadEventEnd ?? 0 });
    }
    return judgeSpeed(loads, true);
  }

  async close(): Promise<void> {
    await this.blank();
  }
}

function shown(address: string): string {
  if (!URL.canParse(address, window.location.origin)) return address;
  const url = new URL(address, window.location.origin);
  return url.origin === window.location.origin ? `${url.pathname}${url.search}${url.hash}` : url.href;
}
