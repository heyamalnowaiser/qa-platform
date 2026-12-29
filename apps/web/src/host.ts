import type { PageHost } from '@qa/runner-web';

/**
 * The address of a page of our own demo apps. Anything else is refused: this frame shares its origin with the
 * app itself (and, on the public site, with other pages of the same owner), so a test from an imported file
 * that opens "#/settings" would press the app's own buttons.
 */
export function demoAddress(siteBase: string, path: string): URL {
  const demos = new URL(`${siteBase}demo/`, window.location.origin);
  const target = new URL(siteBase + path, window.location.origin);
  if (target.origin !== demos.origin || !target.pathname.startsWith(demos.pathname)) throw new Error('Only the pages of the demo apps can be opened here');
  return target;
}

/** Backs the in-page driver with a same-origin iframe. */
export class IframeHost implements PageHost {
  constructor(
    private readonly frame: HTMLIFrameElement,
    private readonly siteBase: string,
    private readonly loadTimeoutMs = 10_000,
  ) {}

  private closed = false;

  /** The run in this frame was stopped: whatever is still on its way through this host ends at its next look. */
  close(): void {
    this.closed = true;
  }

  private url(path: string): URL {
    if (this.closed) throw new Error('Stopped');
    return demoAddress(this.siteBase, path);
  }

  address(path: string): string {
    return this.url(path).href;
  }

  private nextLoad(): Promise<void> {
    return new Promise((resolve, reject) => {
      const timer = window.setTimeout(() => {
        this.frame.removeEventListener('load', onLoad);
        reject(new Error('The page did not finish loading in time'));
      }, this.loadTimeoutMs);
      const onLoad = (): void => {
        window.clearTimeout(timer);
        resolve();
      };
      this.frame.addEventListener('load', onLoad, { once: true });
    });
  }

  private current(): URL | null {
    try {
      const href = this.frame.contentWindow?.location.href;
      return href && href !== 'about:blank' ? new URL(href) : null;
    } catch {
      return null;
    }
  }

  async hardLoad(path: string): Promise<void> {
    const target = this.url(path);
    const current = this.current();
    const loaded = this.nextLoad();
    if (current && current.pathname === target.pathname && current.search === target.search) {
      // Same document: set the route, then reload to throw away all in-memory state.
      this.frame.contentWindow?.location.replace(target.href);
      this.frame.contentWindow?.location.reload();
    } else {
      this.frame.src = target.href;
    }
    await loaded;
  }

  /** The browser's reload button: memory is gone, storage and cookies stay. */
  async reload(): Promise<void> {
    const loaded = this.nextLoad();
    this.frame.contentWindow?.location.reload();
    await loaded;
  }

  async navigate(path: string): Promise<void> {
    const target = this.url(path);
    const current = this.current();
    if (current && current.pathname === target.pathname && current.search === target.search) {
      const win = this.frame.contentWindow;
      if (win && win.location.hash !== target.hash) win.location.hash = target.hash;
      await new Promise((resolve) => window.setTimeout(resolve, 0));
      return;
    }
    const loaded = this.nextLoad();
    this.frame.src = target.href;
    await loaded;
  }

  document(): Document {
    if (this.closed) throw new Error('Stopped');
    const doc = this.frame.contentDocument;
    if (!doc) throw new Error('The page under test is not reachable');
    return doc;
  }
}
