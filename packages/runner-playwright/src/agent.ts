import { accessibleName, browserAsks, clean, coverage, findClickable, findField, findVisibleText, isSecretField, isVisible, labelledText, leafTexts, linkTo, lookAtArabic, lookAtLayout, lookAtLinks, missingLabel, namelessOnScreen, namedPage, noticeOf, PageFaults, placeOfStep, readTwin, typedState, surveyDocument, visibleText, type Coverage, type DomOptions, type MissingLabel, type Notice, type PageArabic, type PageLayout, type TwinPage } from '@qa/runner-web';
import type { PageLink, PageSurvey, ResolvedLocator, Step, ValueSpec } from '@qa/core';
import { AGENT_GLOBAL } from './agent-name';
import type { BotSample, ClickInfo } from './safety';

/**
 * The part of the local engine that lives inside the page under test. It is the Lab's own
 * DOM code (@qa/runner-web), bundled and injected before any page script runs, so a real
 * browser finds elements, reads screens and waits for reactions exactly as the Lab does.
 * It only reads the page and reports; every press and keystroke is made by the real browser.
 */

const DOM: DomOptions = { useLayout: true };

interface Watch {
  changes: number;
  observer: MutationObserver;
  wake: (() => void) | null;
}

let target: HTMLElement | null = null;
let watch: Watch | null = null;
let faults: PageFaults | null = null;

const BOT_FRAME = /captcha|challenges\.cloudflare\.com|turnstile|arkoselabs|geetest|perimeterx/i;
const BOT_WIDGET = '.g-recaptcha, .h-captcha, .cf-turnstile, [data-sitekey], iframe[src*="captcha" i], iframe[src*="turnstile" i], iframe[src*="challenges.cloudflare.com" i]';

function clickInfo(el: HTMLElement): ClickInfo {
  const tag = el.tagName.toLowerCase();
  const type = (el.getAttribute('type') ?? '').toLowerCase();
  const form = el.closest('form');
  const submits = !!form && ((tag === 'button' && (type === '' || type === 'submit')) || (tag === 'input' && (type === 'submit' || type === 'image')));
  const scope: ParentNode = form ?? document;
  const botWidget = [...scope.querySelectorAll(BOT_WIDGET)].some((node) => isVisible(node, DOM));
  return {
    tag,
    type,
    role: el.getAttribute('role') ?? '',
    href: tag === 'a' ? (el as HTMLAnchorElement).href : '',
    newTab: tag === 'a' && (el.getAttribute('target') ?? '').toLowerCase() === '_blank',
    inForm: !!form,
    formMethod: (form?.getAttribute('method') ?? 'get').toLowerCase(),
    formHasSecret: !!form && [...form.querySelectorAll('input')].some((input) => isSecretField(input)),
    submits,
    botWidget,
  };
}

export interface ClickProbe {
  locator: ResolvedLocator;
  disabled: boolean;
  info: ClickInfo;
}

/** Where the keyboard focus stands. */
export interface FocusSpot {
  /** A number for this element, the same as long as it lives. 0: nothing on the page has the focus. */
  id: number;
  /** The focus is on the control that is wanted, or inside it. */
  on: boolean;
  /** The element has several stops of its own (a date, a player, a frame), so standing still on it is no trap. */
  inner: boolean;
  /** The wanted control and the focus are in one group that is moved through with the arrow keys. */
  group: boolean;
}

export interface FieldProbe {
  locator: ResolvedLocator;
  secret: boolean;
  /** "select" needs an option chosen; everything else is typed into. */
  tag: string;
}

const numbers = new WeakMap<Element, number>();
let next = 1;
/** Presses that are not meant for this element are swallowed while it is set. */
let guarded: HTMLElement | null = null;
let swallowed = false;
const PRESSES = ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click', 'dblclick'] as const;
const onlyGuarded = (event: Event): void => {
  if (!guarded || (event.target instanceof Node && guarded.contains(event.target))) return;
  swallowed = true;
  event.stopImmediatePropagation();
  event.preventDefault();
};

/** The element with the focus, also inside open shadow trees. */
function focused(): Element | null {
  let el = document.activeElement;
  while (el?.shadowRoot?.activeElement) el = el.shadowRoot.activeElement;
  return el === document.body || el === document.documentElement ? null : el;
}
const GROUPS = '[role=tablist], [role=menu], [role=menubar], [role=listbox], [role=radiogroup], [role=tree], [role=grid], [role=toolbar]';
const MANY_STOPS = 'iframe, frame, object, embed, video, audio, input[type=date], input[type=time], input[type=datetime-local], input[type=month], input[type=week]';

const agent = {
  /* For the tester personalities: they only read, except that a press meant for something else is swallowed. */
  focus(): FocusSpot {
    const el = focused();
    if (!el) return { id: 0, on: false, inner: false, group: false };
    if (!numbers.has(el)) numbers.set(el, next++);
    const radio = (one: Element | null): string | null => (one instanceof HTMLInputElement && one.type === 'radio' ? one.name : null);
    const group = !!target && ((el.closest(GROUPS) !== null && el.closest(GROUPS) === target.closest(GROUPS)) || (radio(target) !== null && radio(target) !== '' && radio(el) === radio(target)));
    return { id: numbers.get(el) ?? 0, on: !!target && (el === target || target.contains(el)), inner: el.matches(MANY_STOPS) || el.tagName.includes('-'), group };
  },
  /** Is the wanted control part of a group that is moved through with the arrow keys? */
  inGroup(): boolean {
    return !!target && (target.closest(GROUPS) !== null || (target instanceof HTMLInputElement && target.type === 'radio'));
  },
  onlyTarget(): void {
    guarded = target;
    swallowed = false;
    for (const name of PRESSES) window.addEventListener(name, onlyGuarded, true);
  },
  /** Answers whether a press was swallowed because it would have landed somewhere else. */
  anyTarget(): boolean {
    guarded = null;
    for (const name of PRESSES) window.removeEventListener(name, onlyGuarded, true);
    return swallowed;
  },
  targetAlive(): boolean {
    return guarded !== null && guarded.isConnected && isVisible(guarded, DOM) && (guarded as HTMLButtonElement).disabled !== true;
  },
  browserAsks(): boolean {
    return target !== null && target.isConnected && browserAsks(target);
  },
  linkTo(address: string): ClickProbe | null {
    const link = linkTo(document, address, DOM);
    target = link;
    return link && { locator: { strategy: 'role', role: 'link', name: accessibleName(link), exact: true }, disabled: false, info: clickInfo(link) };
  },
  /** Takes [what is done, name] as JSON. */
  nameless(asked: string): 'no-words' | 'no-label' | null {
    const [kind, name] = JSON.parse(asked) as ['click' | 'fill', string];
    return namelessOnScreen(document, kind, name, DOM);
  },
  /* For the failure simulation: only reading. */
  notice(): Notice {
    return noticeOf(document, DOM);
  },
  typedIn(name: string): 'kept' | 'empty' | 'gone' {
    return typedState(document, name, DOM);
  },
  /** What a select holds now. */
  chosen(): { value: string; label: string } {
    return target instanceof HTMLSelectElement ? { value: target.value, label: clean(target.selectedOptions[0]?.textContent) } : { value: '', label: '' };
  },

  /** Finds what the Lab would press for this name and keeps it for the driver to press. */
  click(name: string): ClickProbe | null {
    const found = findClickable(document, name, DOM);
    target = found?.element ?? null;
    if (!found) return null;
    return { locator: found.locator, disabled: (found.element as HTMLButtonElement).disabled === true, info: clickInfo(found.element) };
  },

  field(name: string): FieldProbe | null {
    const found = findField(document, name, DOM);
    target = found?.element ?? null;
    if (!found) return null;
    return { locator: found.locator, secret: isSecretField(found.element), tag: found.element.tagName.toLowerCase() };
  },

  target(): HTMLElement | null {
    return target;
  },

  seesText(text: string): boolean {
    return findVisibleText(document, text, DOM) !== null;
  },

  labelled(label: string): string | null {
    return labelledText(document, label, DOM);
  },

  /** Is the value next to this label really not on the page? Takes [label, expected value] as JSON. */
  missing(asked: string): MissingLabel {
    const [label, expected] = JSON.parse(asked) as [string, ValueSpec];
    return missingLabel(document, label, expected, DOM);
  },

  survey(): PageSurvey {
    return surveyDocument(document, DOM);
  },

  leaf(): string[] {
    return leafTexts(document, DOM);
  },

  /** The page's text with the secrets (a JSON list) out of it. */
  text(secrets?: string): string {
    return visibleText(document, undefined, JSON.parse(secrets ?? '[]') as string[]);
  },

  /** Where this frame shows one of the secrets (a JSON list). Only reads and measures. */
  cover(secrets?: string): Coverage {
    return coverage(document, JSON.parse(secrets ?? '[]') as string[]);
  },

  /** Visible links and where they lead. A link without a readable name is of no use to a tester and is left out. */
  links(): PageLink[] {
    const out: PageLink[] = [];
    const seen = new Set<string>();
    for (const link of document.querySelectorAll<HTMLAnchorElement>('a[href]')) {
      const name = accessibleName(link);
      const href = link.href;
      if (!name || !/^https?:/i.test(href) || seen.has(`${name}\u0001${href}`) || !isVisible(link, DOM)) continue;
      seen.add(`${name}\u0001${href}`);
      out.push({ name, href });
    }
    return out;
  },

  /* For the page checks: they only read and measure. */
  layout(): PageLayout {
    return lookAtLayout(document, DOM);
  },
  arabic(): PageArabic {
    return lookAtArabic(document, DOM);
  },
  everyLink(): ReturnType<typeof lookAtLinks> {
    return lookAtLinks(document, DOM);
  },
  /** The page as a tree, for a twin run, with the secrets (a JSON list) out of it. */
  twin(secrets?: string): TwinPage {
    return readTwin(document, DOM, JSON.parse(secrets ?? '[]') as string[]);
  },
  placeOfStep(step: string): string | null {
    return placeOfStep(document, JSON.parse(step) as Step, DOM);
  },
  namedPage(locale: string): string | null {
    return namedPage(document, locale === 'ar' ? 'ar' : 'en');
  },
  /** What is written on the screen, to tell one screen from another. */
  screen(): string {
    return leafTexts(document, DOM).join(' | ');
  },

  bot(): BotSample {
    const text = clean(document.body?.innerText ?? '');
    const frames: BotSample['frames'] = [];
    for (const frame of document.querySelectorAll('iframe')) {
      const src = frame.getAttribute('src') ?? '';
      if (!BOT_FRAME.test(src) || !isVisible(frame, DOM)) continue;
      const box = frame.getBoundingClientRect();
      frames.push({ src, width: Math.round(box.width), height: Math.round(box.height) });
    }
    const marks: string[] = [];
    if (document.querySelector('#challenge-form, #cf-challenge-running, #challenge-stage, #px-captcha')) marks.push('challenge');
    if ([...document.querySelectorAll('.g-recaptcha, .h-captcha, .cf-turnstile')].some((node) => isVisible(node, DOM))) marks.push('widget');
    return { title: document.title, text: text.slice(0, 400), textLength: text.length, frames, marks };
  },

  /* Faults, only for "prove it can fail". Without `faultsReady` none of them does anything to a page. */
  /** Called before the page's own scripts, so that a press can be swallowed before any of them hears of it. */
  faultsReady(): void {
    faults ??= new PageFaults(window);
  },
  ignore(): void {
    faults?.ignore();
  },
  heed(): boolean {
    return faults?.heed() ?? false;
  },
  failPage(): void {
    faults?.failPage();
  },
  mendPage(): void {
    faults?.mendPage();
  },
  pageFailed(): boolean {
    return faults?.pageFailed() ?? false;
  },

  /** Starts watching the page, from just before a press. */
  watchStart(): void {
    watch?.observer.disconnect();
    const state: Watch = {
      changes: 0,
      wake: null,
      observer: new MutationObserver(() => {
        state.changes++;
        state.wake?.();
      }),
    };
    state.observer.observe(document.documentElement, { childList: true, subtree: true, attributes: true, characterData: true });
    watch = state;
  },

  /**
   * The Lab's waiting rule (see CONFIRM_MS in @qa/core): true once the page has changed and
   * then been still for `quiet` (never more than `cap` after the first change, and not while
   * it marks itself busy); false when it shows no change at all within `confirm`.
   * A page with no watch running is a new document: the press loaded it, and that is a reaction.
   */
  watchSettled(confirm: number, quiet: number, cap: number): Promise<boolean> {
    const state = watch;
    if (!state) return Promise.resolve(true);
    return new Promise((resolve) => {
      let capTimer: ReturnType<typeof setTimeout> | undefined;
      let timer: ReturnType<typeof setTimeout>;
      const done = (reacted: boolean): void => {
        clearTimeout(timer);
        clearTimeout(capTimer);
        state.wake = null;
        state.observer.disconnect();
        if (watch === state) watch = null;
        resolve(reacted);
      };
      const still = (): void => {
        if (document.querySelector('[aria-busy="true"]') !== null) timer = setTimeout(still, quiet);
        else done(true);
      };
      const changed = (): void => {
        capTimer ??= setTimeout(() => done(true), cap);
        clearTimeout(timer);
        timer = setTimeout(still, quiet);
      };
      timer = setTimeout(() => done(false), confirm);
      state.wake = changed;
      if (state.changes > 0) changed();
    });
  },
};

export type PageAgent = typeof agent;

if (typeof window !== 'undefined') Object.defineProperty(window, AGENT_GLOBAL, { value: agent, configurable: true, enumerable: false });
