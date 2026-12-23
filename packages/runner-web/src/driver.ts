import type { Driver, Evidence, Step, StepObservation } from '@qa/core';
import { findClickable, findField, findVisibleText, isSecretField, setFieldValue, snapshotHtml, visibleText, type DomOptions, type Found } from './dom';

/** Where the page under test lives. The web app backs this with an iframe. */
export interface PageHost {
  /** Load the path from scratch, discarding all page state. */
  hardLoad(path: string): Promise<void>;
  /** Navigate like a user following a link; state may survive a same-document change. */
  navigate(path: string): Promise<void>;
  document(): Document;
}

export interface DomDriverOptions {
  timeoutMs?: number;
  pollMs?: number;
  /** How long a "not visible" check keeps watching before it is trusted. */
  settleMs?: number;
  useLayout?: boolean;
  /** Called with the element about to be used, so a UI can point at it. */
  onTarget?: (element: HTMLElement | null) => void;
}

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

/** Runs the shared test model inside a same-origin page. No AI, no server. */
export class DomDriver implements Driver {
  readonly kind = 'in-page' as const;
  private readonly timeoutMs: number;
  private readonly pollMs: number;
  private readonly settleMs: number;
  private readonly dom: DomOptions;

  constructor(
    private readonly host: PageHost,
    private readonly options: DomDriverOptions = {},
  ) {
    this.timeoutMs = options.timeoutMs ?? 3000;
    this.pollMs = options.pollMs ?? 50;
    this.settleMs = options.settleMs ?? 400;
    this.dom = { useLayout: options.useLayout ?? true };
  }

  async reset(startPath: string): Promise<void> {
    this.options.onTarget?.(null);
    await this.host.hardLoad(startPath);
  }

  private async waitFor<T>(probe: () => T | null): Promise<T | null> {
    const deadline = Date.now() + this.timeoutMs;
    for (;;) {
      const value = probe();
      if (value !== null) return value;
      if (Date.now() >= deadline) return null;
      await sleep(this.pollMs);
    }
  }

  async perform(step: Step): Promise<StepObservation> {
    switch (step.kind) {
      case 'open': {
        this.options.onTarget?.(null);
        await this.host.navigate(step.path);
        return { status: 'ok', note: { code: 'opened', params: { path: step.path } } };
      }
      case 'click': {
        const found = await this.waitFor<Found>(() => {
          const hit = findClickable(this.host.document(), step.target.name, this.dom);
          return hit && !(hit.element as HTMLButtonElement).disabled ? hit : null;
        });
        if (!found) return { status: 'not-found', note: { code: 'clickable-not-found', params: { name: step.target.name } } };
        this.options.onTarget?.(found.element);
        found.element.scrollIntoView?.({ block: 'nearest' });
        found.element.click();
        return { status: 'ok', locator: found.locator, note: { code: 'clicked', params: { name: step.target.name } } };
      }
      case 'fill': {
        const found = await this.waitFor<Found>(() => findField(this.host.document(), step.target.name, this.dom));
        if (!found) return { status: 'not-found', note: { code: 'field-not-found', params: { name: step.target.name } } };
        this.options.onTarget?.(found.element);
        found.element.scrollIntoView?.({ block: 'nearest' });
        setFieldValue(found.element, step.value);
        const secret = isSecretField(found.element);
        return {
          status: 'ok',
          locator: found.locator,
          note: { code: secret ? 'filled-secret' : 'filled', params: secret ? { name: step.target.name } : { name: step.target.name, value: step.value } },
        };
      }
      case 'expectVisible': {
        const element = await this.waitFor<HTMLElement>(() => findVisibleText(this.host.document(), step.text, this.dom));
        this.options.onTarget?.(element);
        if (!element) return { status: 'check-failed', note: { code: 'text-not-seen', params: { text: step.text } } };
        return { status: 'ok', locator: { strategy: 'text', text: step.text }, note: { code: 'text-seen', params: { text: step.text } } };
      }
      case 'expectHidden': {
        // Give late messages a chance to appear before trusting their absence.
        await sleep(this.settleMs);
        const element = findVisibleText(this.host.document(), step.text, this.dom);
        this.options.onTarget?.(element);
        if (element) return { status: 'check-failed', note: { code: 'text-seen-unexpectedly', params: { text: step.text } } };
        return { status: 'ok', locator: { strategy: 'text', text: step.text }, note: { code: 'text-absent', params: { text: step.text } } };
      }
    }
  }

  async capture(): Promise<Evidence> {
    const doc = this.host.document();
    const location = doc.defaultView?.location;
    const evidence: Evidence = {
      takenAt: Date.now(),
      url: location ? `${location.pathname}${location.search}${location.hash}` : '',
      title: doc.title,
      visibleText: visibleText(doc),
    };
    const html = snapshotHtml(doc);
    if (html) evidence.html = html;
    return evidence;
  }
}
