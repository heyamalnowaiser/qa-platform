import { clean, findField, isSecretField, isVisible, leafTexts, type DomOptions } from './dom';

/**
 * Failure simulation (see @qa/failures), as far as it concerns a page. What is noticed is only read. The
 * failures themselves are made in the network of the test browser; in the Lab, where the app under test is a
 * frame of our own site, they are made at the frame's own `fetch`.
 */

export type NetFailure = 'slow' | 'offline' | 'session' | 'api';

/** What the page asked for since `listen`. */
export interface Asked {
  /** Requests a script made to the site. */
  asked: number;
  /** Whole pages asked for: when that goes wrong the browser shows a page of its own, not the app's. */
  pages: number;
  /** Requests the failure was really done to. */
  hit: number;
  /** Of those, the ones that would send or change something. */
  hitSends: number;
  /** Not answered yet. */
  open: number;
  /** One mark for each request that sends or changes something, the same mark for the same request. */
  sent: string[];
}
export const nothingAsked = (): Asked => ({ asked: 0, pages: 0, hit: 0, hitSends: 0, open: 0, sent: [] });

/** What a person could see on the page right now. */
export interface Notice {
  texts: string[];
  /** A sign that something is still going on. */
  busy: boolean;
  /** A password field can be seen: the page asks to sign in. */
  signIn: boolean;
  /** Buttons and fields that are switched off. */
  off: number;
}

const BUSY = '[aria-busy="true"], [role="progressbar"], progress';
const BUSY_WORDS = /\b(?:loading|please wait|processing|sending|saving)\b|جاري|جارٍ|لحظة|الرجاء الانتظار|يرجى الانتظار/i;

export function noticeOf(doc: Document, options: DomOptions): Notice {
  const texts = [...new Set(leafTexts(doc, options).map((text) => clean(text)).filter(Boolean))];
  const seen = (selector: string): Element[] => [...doc.querySelectorAll(selector)].filter((el) => isVisible(el, options));
  return { texts, busy: seen(BUSY).length > 0 || texts.some((text) => text.length <= 80 && BUSY_WORDS.test(text)), signIn: seen('input').some((el) => isSecretField(el as HTMLInputElement)), off: seen('button:disabled, input:disabled').length };
}

/** Is what was typed into this field still there? */
export function typedState(doc: Document, name: string, options: DomOptions): 'kept' | 'empty' | 'gone' {
  const el = findField(doc, name, options)?.element as HTMLInputElement | undefined;
  if (!el) return 'gone';
  return (el.value ?? el.textContent ?? '').trim() === '' ? 'empty' : 'kept';
}

/** A short mark of a request. The request cannot be read back from it, so nothing that was typed is kept. */
export function requestMark(method: string, address: string, body: string): string {
  let h = 0x811c9dc5;
  for (const ch of `${method} ${address}\n${body}`) h = Math.imul(h ^ (ch.codePointAt(0) ?? 0), 0x01000193) >>> 0;
  return h.toString(36);
}

/** Our demo apps live on a host that answers plain reads only, so they say `send=` in the address of what would change something. */
export const demoSends = (address: string): boolean => URL.canParse(address) && new URL(address).searchParams.has('send');

type Fetch = typeof globalThis.fetch;

/** The network of one page of the Lab. Our two demo apps use `fetch` and nothing else. */
export class PageNetwork {
  private readonly real: Fetch | undefined;
  private failure: NetFailure | null = null;
  private delay = 0;
  private seen = nothingAsked();

  constructor(private readonly view: Window & typeof globalThis) {
    this.real = typeof view.fetch === 'function' ? view.fetch.bind(view) : undefined;
    if (this.real) view.fetch = this.fetch;
  }

  private readonly fetch: Fetch = async (input, init) => {
    const real = this.real as Fetch;
    const { seen, failure } = this;
    const address = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url, this.view.document.baseURI).href;
    const method = (init?.method ?? 'GET').toUpperCase();
    const sends = method !== 'GET' || demoSends(address);
    seen.asked++;
    if (sends) seen.sent.push(requestMark(method, address, typeof init?.body === 'string' ? init.body : ''));
    if (failure) {
      seen.hit++;
      if (sends) seen.hitSends++;
    }
    seen.open++;
    try {
      if (failure === 'slow') await new Promise((resolve) => setTimeout(resolve, this.delay));
      if (failure === 'offline') throw new this.view.TypeError('Failed to fetch');
      const { Response } = this.view;
      if (failure === 'session' || failure === 'api') return new (Response ?? globalThis.Response)('{"error":"test"}', { status: failure === 'api' ? 500 : 401, headers: { 'Content-Type': 'application/json' } });
      return await real(input, init);
    } finally {
      seen.open--;
    }
  };

  listen(): void {
    this.seen = nothingAsked();
  }

  asked(): Asked {
    return { ...this.seen, sent: [...this.seen.sent] };
  }

  cause(kind: NetFailure, delayMs: number): void {
    this.failure = kind;
    this.delay = delayMs;
    if (kind === 'offline') this.online(false);
  }

  mend(): void {
    const was = this.failure;
    this.failure = null;
    if (was === 'offline') this.online(true);
  }

  private online(is: boolean): void {
    if (is) Reflect.deleteProperty(this.view.navigator, 'onLine');
    else Object.defineProperty(this.view.navigator, 'onLine', { configurable: true, get: () => false });
    this.view.dispatchEvent(new this.view.Event(is ? 'online' : 'offline'));
  }
}
