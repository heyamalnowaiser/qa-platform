import type { ElementHandle, Page } from '@playwright/test';
import type { FocusSpot, PageAgent } from './agent';
import type { ClickInfo } from './safety';

/**
 * A person without a mouse. Every movement of the focus is a real key press of the browser: nothing here
 * focuses or presses an element from a script. The page is only asked where the focus stands.
 */

/** A page with more stops than this on one round is not walked to its end, and then nothing is said about it. */
const MOST = 400;
const ARROWS = 24;

export interface Reached {
  tabs: number;
  /** unreachable: a whole round of the page never came to the control. trapped: Tab does not leave one place. */
  fact?: 'unreachable' | 'trapped';
  /** Nothing can be said: why. */
  unable?: 'group' | 'long' | 'kind';
}

export class KeyboardHand {
  constructor(
    private readonly page: Page,
    private readonly ask: <T>(method: keyof PageAgent, arg?: string) => Promise<T>,
    private readonly quietMs: number,
  ) {}

  private spot(): Promise<FocusSpot> {
    return this.ask<FocusSpot>('focus');
  }

  /** Presses Tab until the wanted control has the focus, for at most one whole round of the page. */
  async reach(): Promise<Reached> {
    let now = await this.spot();
    if (now.on) return { tabs: 0 };
    const seen = new Set<number>();
    let stood = 0;
    let rounds = 0;
    for (let tabs = 1; tabs <= MOST; tabs++) {
      const before = now.id;
      await this.page.keyboard.press('Tab');
      now = await this.spot();
      if (now.on) return { tabs };
      if (now.group) {
        const more = await this.arrows();
        return more === null ? { tabs, unable: 'group' } : { tabs: tabs + more };
      }
      // Nothing on the page has the focus: the end of the page was passed. The second time, a whole round was seen.
      if (now.id === 0) {
        if (before !== 0) rounds++;
        else if (tabs > 3) return this.nowhere(tabs);
        if (rounds >= 2) return this.nowhere(tabs);
        continue;
      }
      stood = now.id === before ? stood + 1 : 0;
      if (stood >= (now.inner ? 40 : 3)) return { tabs, fact: 'trapped' };
      // Round and round among a few places without ever passing the end of the page.
      if (now.id !== before && rounds === 0 && seen.has(now.id) && tabs > 3 * seen.size + 6) return { tabs, fact: 'trapped' };
      seen.add(now.id);
    }
    return { tabs: MOST, unable: 'long' };
  }

  private async nowhere(tabs: number): Promise<Reached> {
    return (await this.ask<boolean>('inGroup')) ? { tabs, unable: 'group' } : { tabs, fact: 'unreachable' };
  }

  /** Inside a group (a menu, a set of choices) the arrow keys move. Null when they do not lead there. */
  private async arrows(): Promise<number | null> {
    for (const key of ['ArrowDown', 'ArrowRight'] as const) {
      for (let n = 1; n <= ARROWS; n++) {
        await this.page.keyboard.press(key);
        const now = await this.spot();
        if (now.on) return n;
        if (!now.group) return null;
      }
    }
    return null;
  }

  /** Enter first, as most people do; what is switched on and off is switched with Space. */
  keysFor(info: ClickInfo): string[] {
    const toggles = ['checkbox', 'radio'].includes(info.type) || ['checkbox', 'radio', 'switch'].includes(info.role);
    if (toggles) return ['Space'];
    return info.tag === 'a' ? ['Enter'] : ['Enter', 'Space'];
  }

  /**
   * True when the control looks exactly the same with and without the focus: two pictures of it, the same
   * to the last dot. The focus is moved away and back with real keys. In doubt it is false.
   */
  async focusUnseen(handle: ElementHandle<HTMLElement>): Promise<boolean> {
    const shot = async (): Promise<Buffer | null> => {
      await this.page.waitForTimeout(this.quietMs);
      const box = await handle.boundingBox();
      const size = await this.page.evaluate(() => ({ width: window.innerWidth, height: window.innerHeight }));
      const clip = box && { x: Math.floor(box.x) - 8, y: Math.floor(box.y) - 8, width: Math.ceil(box.width) + 16, height: Math.ceil(box.height) + 16 };
      if (!clip || clip.x < 0 || clip.y < 0 || clip.x + clip.width > size.width || clip.y + clip.height > size.height) return null;
      return this.page.screenshot({ clip, animations: 'disabled', caret: 'hide', timeout: 5000 });
    };
    try {
      const withFocus = await shot();
      await this.page.keyboard.press('Shift+Tab');
      const away = await this.spot();
      const without = away.on ? null : await shot();
      await this.page.keyboard.press('Tab');
      if (!(await this.spot()).on) await this.reach();
      return !!withFocus && !!without && withFocus.equals(without);
    } catch {
      return false;
    }
  }

  async type(tag: string, handle: ElementHandle<HTMLElement>, value: string): Promise<Reached> {
    const there = await this.reach();
    if (there.fact || there.unable) return there;
    const { keyboard } = this.page;
    if (tag === 'select') {
      const holds = async (): Promise<boolean> => {
        const now = await this.ask<{ value: string; label: string }>('chosen');
        return now.value === value || now.label === value;
      };
      await keyboard.press('Home');
      for (let n = 0; n < 200; n++) {
        if (await holds()) return there;
        await keyboard.press('ArrowDown');
      }
      return { ...there, unable: 'kind' };
    }
    const type = ((await handle.getAttribute('type')) ?? '').toLowerCase();
    // Such a field is typed into piece by piece, in an order that depends on the computer's language.
    if (['date', 'time', 'datetime-local', 'month', 'week', 'color', 'range', 'file'].includes(type)) return { ...there, unable: 'kind' };
    await keyboard.press('ControlOrMeta+A');
    if (value === '') await keyboard.press('Delete');
    else await keyboard.type(value);
    return there;
  }
}
