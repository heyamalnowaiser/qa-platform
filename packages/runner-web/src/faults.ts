/**
 * Faults for "prove it can fail" (see @qa/proof), as they are done to a page. They live in the page of
 * the test browser and are gone when it is loaded again. Nothing here can send anything: a press is
 * swallowed before the app hears of it, or everything the app draws is hidden behind an error message.
 */

const EVENTS = ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'touchstart', 'touchend', 'click', 'dblclick', 'keydown', 'keypress', 'keyup', 'beforeinput', 'input', 'change', 'submit'] as const;
/** The ones that show the page was really being used, and not only passed over. */
const COUNTS = new Set<string>(['click', 'input', 'change']);
const MARK = 'data-qa-fault';
const ERROR_ID = 'qa-fault-error';
/** No digits and no word a check is likely to look for; in both languages, because the page may be in either. */
const ERROR_TEXT = 'This page did not open. \u062A\u0639\u0630\u0651\u0631 \u0641\u062A\u062D \u0647\u0630\u0647 \u0627\u0644\u0635\u0641\u062D\u0629.';

export class PageFaults {
  private ignoring = false;
  private swallowed = 0;
  private observer: MutationObserver | null = null;
  private readonly hidden = new Map<HTMLElement, { attr: boolean; display: string; priority: string }>();

  constructor(private readonly view: Window & typeof globalThis) {
    for (const name of EVENTS) view.addEventListener(name, this.swallow, { capture: true, passive: false });
  }

  private readonly swallow = (event: Event): void => {
    if (!this.ignoring) return;
    event.stopImmediatePropagation();
    event.preventDefault();
    if (!COUNTS.has(event.type)) return;
    this.swallowed++;
    // The app stirs, as a broken one would: with no sign of life at all the engine would rightly not judge the checks.
    const root = this.view.document.documentElement;
    root.setAttribute(MARK, String(this.swallowed));
    root.removeAttribute(MARK);
  };

  ignore(): void {
    this.ignoring = true;
    this.swallowed = 0;
  }

  heed(): boolean {
    this.ignoring = false;
    return this.swallowed > 0;
  }

  private hide(el: Element): void {
    if (!(el instanceof this.view.HTMLElement) || el.id === ERROR_ID || this.hidden.has(el)) return;
    this.hidden.set(el, { attr: el.hasAttribute('hidden'), display: el.style.getPropertyValue('display'), priority: el.style.getPropertyPriority('display') });
    el.setAttribute('hidden', '');
    // Set through the style object: a site whose rules forbid style texts still allows this.
    el.style.setProperty('display', 'none', 'important');
  }

  failPage(): void {
    const { document: doc } = this.view;
    if (!doc.body || this.pageFailed()) return;
    this.mendPage();
    const say = doc.createElement('p');
    say.id = ERROR_ID;
    say.textContent = ERROR_TEXT;
    doc.body.append(say);
    const all = (): void => {
      for (const el of [...doc.body.children]) this.hide(el);
    };
    all();
    // What the app draws beside its own place later on (a message, a dialog) is hidden as well.
    this.observer = new this.view.MutationObserver(all);
    this.observer.observe(doc.body, { childList: true });
  }

  pageFailed(): boolean {
    const { body } = this.view.document;
    return !!body && [...body.children].some((el) => el.id === ERROR_ID) && [...body.children].every((el) => el.id === ERROR_ID || el.hasAttribute('hidden') || !(el instanceof this.view.HTMLElement));
  }

  mendPage(): void {
    this.observer?.disconnect();
    this.observer = null;
    this.view.document.getElementById(ERROR_ID)?.remove();
    for (const [el, was] of this.hidden) {
      if (!was.attr) el.removeAttribute('hidden');
      if (was.display) el.style.setProperty('display', was.display, was.priority);
      else el.style.removeProperty('display');
    }
    this.hidden.clear();
  }

  /** Takes everything back, for a page that is going to be used on. */
  remove(): void {
    this.ignoring = false;
    this.mendPage();
    for (const name of EVENTS) this.view.removeEventListener(name, this.swallow, { capture: true });
  }
}
