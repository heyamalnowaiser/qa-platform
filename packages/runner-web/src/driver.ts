import { describeValue, HIDDEN_POLL_MS, HIDDEN_SETTLE_MS, QUIET_MS, REACT_MS, SETTLE_CAP_MS, valueMatches, type Driver, type Evidence, type PageSurvey, type Step, type StepObservation } from '@qa/core';
import { clean, findClickable, findField, findVisibleText, isSecretField, labelledText, leafTexts, setFieldValue, snapshotHtml, surveyDocument, visibleText, type DomOptions, type Found } from './dom';

/** Where the page under test lives. The web app backs this with an iframe. */
export interface PageHost {
  /** Load the path from scratch, discarding all page state. */
  hardLoad(path: string): Promise<void>;
  /** Navigate like a user following a link; state may survive a same-document change. */
  navigate(path: string): Promise<void>;
  document(): Document;
  /** Console errors and uncaught exceptions since the last call, when the host can see them. */
  takeErrors?(): string[];
}

export interface DomDriverOptions {
  timeoutMs?: number;
  pollMs?: number;
  /** How long a "not visible" check keeps watching. Defaults to the shared HIDDEN_SETTLE_MS. */
  settleMs?: number;
  useLayout?: boolean;
  /** How a click waits for the app to react. Defaults to the shared REACT_MS and QUIET_MS. */
  reactMs?: number;
  quietMs?: number;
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
  private readonly reactMs: number;
  private readonly quietMs: number;
  private readonly dom: DomOptions;
  /** Visible texts just before the last action, so "observe" can tell what the action changed. */
  private before = new Set<string>();

  constructor(
    private readonly host: PageHost,
    private readonly options: DomDriverOptions = {},
  ) {
    this.timeoutMs = options.timeoutMs ?? 3000;
    this.pollMs = options.pollMs ?? 50;
    this.settleMs = options.settleMs ?? HIDDEN_SETTLE_MS;
    this.reactMs = options.reactMs ?? REACT_MS;
    this.quietMs = options.quietMs ?? QUIET_MS;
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

  /**
   * Waits for the app to finish reacting to a click: up to reactMs for the page to start
   * changing, then until it has been still for quietMs. Generated Playwright code runs the
   * same wait with the same numbers (see @qa/codegen), so the two cannot race differently.
   */
  private settle(): Promise<void> {
    return new Promise((resolve) => {
      let doc: Document;
      try {
        doc = this.host.document();
      } catch {
        resolve();
        return;
      }
      const Observer = doc.defaultView?.MutationObserver;
      if (!Observer || !doc.documentElement) {
        setTimeout(resolve, this.reactMs);
        return;
      }
      const done = (): void => {
        clearTimeout(timer);
        clearTimeout(cap);
        observer.disconnect();
        resolve();
      };
      let timer = setTimeout(done, this.reactMs);
      const cap = setTimeout(done, SETTLE_CAP_MS);
      const observer = new Observer(() => {
        clearTimeout(timer);
        timer = setTimeout(done, this.quietMs);
      });
      observer.observe(doc.documentElement, { childList: true, subtree: true, attributes: true, characterData: true });
    });
  }

  private remember(): void {
    try {
      this.before = new Set(leafTexts(this.host.document(), this.dom));
    } catch {
      this.before = new Set();
    }
  }

  async survey(): Promise<PageSurvey> {
    const survey = surveyDocument(this.host.document(), this.dom);
    for (const message of this.host.takeErrors?.() ?? []) survey.issues.push({ code: 'console-error', detail: message });
    return survey;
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
        this.remember();
        found.element.click();
        await this.settle();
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
        // The text must stay absent for the whole settle time, so a late message is caught.
        // Generated Playwright code runs this same loop (see @qa/codegen), so the two cannot disagree.
        const deadline = Date.now() + this.settleMs;
        for (;;) {
          const element = findVisibleText(this.host.document(), step.text, this.dom);
          if (element) {
            this.options.onTarget?.(element);
            return { status: 'check-failed', note: { code: 'text-seen-unexpectedly', params: { text: step.text } } };
          }
          if (Date.now() >= deadline) break;
          await sleep(Math.min(HIDDEN_POLL_MS, this.pollMs));
        }
        this.options.onTarget?.(null);
        return { status: 'ok', locator: { strategy: 'text', text: step.text }, note: { code: 'text-absent', params: { text: step.text } } };
      }
      case 'expectValue': {
        const expected = describeValue(step.expected);
        let seen: string | null = null;
        const ok = await this.waitFor<true>(() => {
          seen = labelledText(this.host.document(), step.label, this.dom);
          return seen !== null && valueMatches(seen, step.label, step.expected) ? true : null;
        });
        if (ok) return { status: 'ok', locator: { strategy: 'labelled-value', label: step.label }, note: { code: 'value-matched', params: { label: step.label, expected } } };
        if (seen === null) return { status: 'not-found', note: { code: 'label-not-found', params: { label: step.label } } };
        const actual = clean(seen).replace(clean(step.label), '').replace(/^[\s:\uFF1A]+/, '').trim();
        return { status: 'check-failed', locator: { strategy: 'labelled-value', label: step.label }, note: { code: 'value-mismatch', params: { label: step.label, expected, actual } } };
      }
      case 'observe': {
        // Let the app finish reacting, then record what it is telling the user.
        await sleep(this.settleMs);
        const doc = this.host.document();
        let observed = surveyDocument(doc, this.dom).messages;
        if (observed.length === 0) observed = [...new Set(leafTexts(doc, this.dom).filter((text) => !this.before.has(text)))].slice(0, 5);
        if (observed.length === 0) return { status: 'ok', observed, note: { code: 'observed-nothing', params: {} } };
        return { status: 'ok', observed, note: { code: 'observed', params: { text: observed.join(' | ') } } };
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
