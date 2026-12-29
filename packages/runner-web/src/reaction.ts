import { HELD_UP_CAP_MS, HELD_UP_MS, OWN_BEAT_MS, OWN_CHANGE_MS } from '@qa/core';

/**
 * Tells what a press did from what the page does by itself. A clock, a counter or a moving banner changes
 * all the time; if that counted as an answer to the press, a dead button would pass.
 *
 * An element that changed while no press was in hand is remembered. When nothing else changes after a press,
 * the page is watched a little longer: if the same element goes on changing by itself, it was never an answer.
 * Generated Playwright code follows the same rule with the same numbers (WATCH_HELPER in @qa/codegen).
 */

const COPIED = 'qa-copied';
const ANSWERS = ['change', 'copy', COPIED] as const;

/** Copying by script says nothing by itself, so the page is made to say it. */
function tellCopies(doc: Document): void {
  const clipboard = (doc.defaultView as (Window & { Clipboard?: { prototype: Record<string, unknown> } }) | null)?.Clipboard?.prototype;
  if (!clipboard) return;
  for (const name of ['writeText', 'write']) {
    const write = clipboard[name] as ((...given: unknown[]) => unknown) & { told?: true };
    if (typeof write !== 'function' || write.told) continue;
    clipboard[name] = Object.assign(
      function (this: unknown, ...given: unknown[]) {
        doc.dispatchEvent(new Event(COPIED));
        return write.apply(this, given);
      },
      { told: true },
    );
  }
}

export class Reactions {
  private readonly own = new WeakSet<Element>();
  private inHand = false;
  /** Something changed that never changes by itself. */
  private answered = false;
  private first = 0;
  /** When the page first answered. */
  private since = 0;
  private last = 0;
  private beats: number[] = [];
  private readonly observer: MutationObserver;

  constructor(private readonly doc: Document) {
    const Observer = (doc.defaultView as (Window & typeof globalThis) | null)?.MutationObserver ?? MutationObserver;
    this.observer = new Observer((records) => this.take(records));
    for (const name of ANSWERS) doc.addEventListener(name, this.answer, true);
    tellCopies(doc);
    this.observer.observe(doc, { childList: true, subtree: true, attributes: true, characterData: true });
  }

  /** A press can answer without a change in the page: a box is ticked, or something is copied. */
  private readonly answer = (event: Event): void => {
    // A field that was typed into says "change" when the press takes the focus from it. That is no answer.
    if (!this.inHand || (event.type === 'change' && !(event.target as Element).matches('input[type=checkbox], input[type=radio]'))) return;
    const now = Date.now();
    this.answered = true;
    this.since ||= now;
    this.first ||= now;
    this.last = now;
  };

  private take(records: MutationRecord[]): void {
    const now = Date.now();
    for (const record of records) {
      const el = record.target.nodeType === 1 ? (record.target as Element) : record.target.parentElement;
      if (!el) continue;
      // Whole parts of a page that come and go are its content, never a clock.
      const small = ![...record.addedNodes, ...record.removedNodes].some((node) => node.nodeType === 1);
      if (!this.inHand) {
        if (small) this.own.add(el);
      } else if (!small || !this.own.has(el)) this.answered = true;
    }
    if (!this.inHand) return;
    if (this.answered) this.since ||= now;
    this.first ||= now;
    this.last = now;
    if (now - (this.beats[this.beats.length - 1] ?? 0) >= OWN_BEAT_MS) this.beats.push(now);
  }

  /** From just before a press. */
  press(): void {
    this.take(this.observer.takeRecords());
    this.inHand = true;
    this.answered = false;
    this.first = 0;
    this.since = 0;
    this.last = 0;
    this.beats = [];
  }

  stop(): void {
    this.observer.disconnect();
    for (const name of ANSWERS) this.doc.removeEventListener(name, this.answer, true);
  }

  /** The same element, again and again at an even pace, or without a pause. */
  private byItself(now: number): boolean {
    const gaps = this.beats.slice(1).map((at, i) => at - (this.beats[i] ?? at));
    if (gaps.length < 2) return false;
    const longest = Math.max(...gaps);
    return longest <= Math.min(...gaps) * 1.6 + 60 && now - this.last <= longest * 1.6 + 60;
  }

  /**
   * True once the page has answered and then been still for `quiet` (never more than `cap` after the first
   * change, and not while it marks itself busy). False when it shows no answer within `confirm`.
   */
  async settled(confirm: number, quiet: number, cap: number, replaced: () => boolean = () => false): Promise<boolean> {
    let began = Date.now();
    let looked = began;
    let left = HELD_UP_CAP_MS;
    try {
      for (;;) {
        const now = Date.now();
        // Time in which the whole computer was held up is not time the page had.
        const late = Math.min(Math.max(0, now - looked - HELD_UP_MS), left);
        looked = now;
        if (late > 0) {
          left -= late;
          const later = (at: number): number => (at > 0 ? Math.min(now, at + late) : at);
          began = later(began);
          this.first = later(this.first);
          this.since = later(this.since);
          this.last = later(this.last);
        }
        if (replaced()) return true;
        if (this.answered) {
          const busy = this.doc.querySelector('[aria-busy="true"]') !== null;
          if ((now - this.last >= quiet && !busy) || now - this.since >= cap) return true;
        } else if (this.first > 0 && now - this.first >= OWN_CHANGE_MS && !this.byItself(now)) return true;
        if (!this.answered && now - began >= confirm) return this.first > 0 && !this.byItself(now);
        await new Promise((resolve) => setTimeout(resolve, 20));
      }
    } finally {
      this.inHand = false;
    }
  }
}
