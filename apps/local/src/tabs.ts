import type { BrowserContext, Page } from '@playwright/test';
import { sameSite, within } from '@qa/runner-playwright';

/**
 * Some websites keep the sign-in in sessionStorage: it belongs to one tab and is gone when that tab is closed, and
 * Playwright's own storage state leaves it out. It is kept with the rest of the sign-in and put back into the first
 * page of a run. Only for the site the user named.
 */
export type Tabs = Record<string, Record<string, string>>;

/** Adds what the open tabs hold now. An address nobody has open any more stays as it was last seen; one that was emptied is dropped. */
export async function readTabs(context: BrowserContext, host: string, seen: Tabs): Promise<void> {
  for (const page of context.pages()) {
    const { origin, hostname, protocol } = URL.canParse(page.url()) ? new URL(page.url()) : { origin: '', hostname: '', protocol: '' };
    if (!/^https?:$/.test(protocol) || !sameSite(hostname, host)) continue;
    // The page may have moved on in between, so it says itself where it is.
    const now = await within(page.evaluate(() => ({ origin: location.origin, kept: { ...sessionStorage } as Record<string, string> })), 1500).catch(() => null);
    if (now?.origin !== origin) continue;
    if (Object.keys(now.kept).length > 0) seen[origin] = now.kept;
    else delete seen[origin];
  }
}

/** Puts it back before the scripts of the page run. The answer takes that away: the test may sign out, and then it stays signed out. */
export async function giveTabs(page: Page, tabs: Tabs): Promise<() => Promise<void>> {
  if (Object.keys(tabs).length === 0) return async () => undefined;
  const given = await page.addInitScript((all) => {
    try {
      // A frame of the page shares the storage of its tab, so the page itself is enough.
      if (window.top !== window) return;
      for (const [key, value] of Object.entries(all[location.origin] ?? {})) if (sessionStorage.getItem(key) === null) sessionStorage.setItem(key, value);
    } catch {
      // This address may keep nothing.
    }
  }, tabs);
  return () => given.dispose();
}
