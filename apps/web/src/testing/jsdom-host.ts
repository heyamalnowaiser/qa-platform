import { JSDOM } from 'jsdom';
import type { PageHost } from '@qa/runner-web';

/**
 * Runs a demo app in jsdom so the same in-page driver can test it from Node:
 * unit tests, the benchmark and the app maps all use this. Not shipped to the site.
 */
export type Mount = (win: Window) => void;

export class JsdomHost implements PageHost {
  private dom: JSDOM | null = null;
  private errors: string[] = [];

  constructor(
    /** Demo apps by base path, e.g. { 'demo/shop/': mountShop }. */
    private readonly apps: Record<string, Mount>,
    /** Extra query added to every load, e.g. "latency=5&bugs=none". */
    private readonly extraQuery = '',
    private readonly origin = 'http://demo.test/',
    /** The demo apps ask a server that answers at once. Without it they work by a timer, and there is no request that could go wrong. */
    private readonly server = false,
  ) {}

  private url(path: string): URL {
    const url = new URL(path, this.origin);
    for (const [name, value] of new URLSearchParams(this.extraQuery)) url.searchParams.set(name, value);
    return url;
  }

  address(path: string): string {
    return this.url(path).href;
  }

  async hardLoad(path: string): Promise<void> {
    await this.load(this.url(path), false);
  }

  /** The browser's reload button: memory is gone, what the app saved in storage stays. */
  async reload(): Promise<void> {
    if (!this.dom) throw new Error('The page under test is not loaded');
    await this.load(new URL(this.dom.window.location.href), true);
  }

  private async load(url: URL, keepStorage: boolean): Promise<void> {
    const saved = (store: Storage | undefined): Array<[string, string]> => (store && keepStorage ? Object.keys(store).map((name) => [name, store.getItem(name) ?? '']) : []);
    const local = saved(this.dom?.window.localStorage);
    const session = saved(this.dom?.window.sessionStorage);
    this.dom?.window.close();
    const base = Object.keys(this.apps).find((prefix) => url.pathname.slice(1).startsWith(prefix));
    const mount = base ? this.apps[base] : undefined;
    if (!mount) throw new Error(`No demo app is served at ${url.pathname}`);
    const dom = new JSDOM('<!doctype html><html><head><title></title></head><body><div id="app"></div></body></html>', { url: url.href, pretendToBeVisual: true });
    this.dom = dom;
    this.errors = [];
    dom.window.addEventListener('error', (event) => this.errors.push(String(event.message)));
    const original = dom.window.console.error.bind(dom.window.console);
    dom.window.console.error = (...args: unknown[]): void => {
      this.errors.push(args.map(String).join(' '));
      void original;
    };
    for (const [name, value] of local) dom.window.localStorage.setItem(name, value);
    for (const [name, value] of session) dom.window.sessionStorage.setItem(name, value);
    if (this.server) Object.assign(dom.window, { fetch: async () => new Response('{"ok":true}', { headers: { 'Content-Type': 'application/json' } }), Response });
    mount(dom.window as unknown as Window);
  }

  async navigate(path: string): Promise<void> {
    const target = this.url(path);
    const current = this.dom ? new URL(this.dom.window.location.href) : null;
    if (this.dom && current && current.pathname === target.pathname && current.search === target.search) {
      if (current.hash !== target.hash) this.dom.window.location.hash = target.hash;
      await new Promise((resolve) => setTimeout(resolve, 0));
      return;
    }
    await this.hardLoad(path);
  }

  document(): Document {
    if (!this.dom) throw new Error('The page under test is not loaded');
    return this.dom.window.document;
  }

  takeErrors(): string[] {
    const out = this.errors;
    this.errors = [];
    return out;
  }

  close(): void {
    this.dom?.window.close();
    this.dom = null;
  }
}
