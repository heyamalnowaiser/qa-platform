import type { AppMap, AppProfile, Locale } from '@qa/core';
import { explore, type ExploreOptions, type ExploreResult } from '@qa/explorer';
import { DomDriver } from '@qa/runner-web';
import { mountClinic } from '../../demo/clinic/app';
import { mountShop } from '../../demo/shop/app';
import { JsdomHost, type Mount } from './jsdom-host';

/** Every demo app, by the base path its profile uses. */
export const DEMO_MOUNTS: Record<string, Mount> = {
  'demo/shop/': (win) => mountShop(win),
  'demo/clinic/': (win) => mountClinic(win),
};

/**
 * Timing used when a demo app runs in jsdom: the app answers in 5 ms instead of 120.
 * The wait for the app to react to a click (confirmMs) stays generous: with a short wait,
 * a busy machine could check a value before the app had changed it, and a bug would pass
 * unseen. That happened in the first benchmark runs (shop B17). A click the app never
 * reacts to costs this long, and a check that holds after it is "unconfirmed".
 */
export const FAST = { latencyMs: 5, pollMs: 4, quietMs: 16, timeoutMs: 1200, settleMs: 40, confirmMs: 400, clickQuietMs: 25 };

export function testDriver(extraQuery = ''): { driver: DomDriver; host: JsdomHost } {
  const host = new JsdomHost(DEMO_MOUNTS, `latency=${FAST.latencyMs}${extraQuery ? `&${extraQuery}` : ''}`);
  const driver = new DomDriver(host, { useLayout: false, pollMs: FAST.pollMs, timeoutMs: FAST.timeoutMs, settleMs: FAST.settleMs, confirmMs: FAST.confirmMs, quietMs: FAST.clickQuietMs });
  return { driver, host };
}

export async function exploreInJsdom(profile: AppProfile, locale: Locale, options: ExploreOptions = {}, extraQuery = ''): Promise<ExploreResult> {
  const { driver, host } = testDriver(extraQuery);
  try {
    return await explore(driver, profile, locale, { quietMs: FAST.quietMs, pollMs: FAST.pollMs, ...options });
  } finally {
    host.close();
  }
}

/** Stable text for a committed map file. */
export function mapJson(map: AppMap): string {
  return `${JSON.stringify(map, null, 1)}\n`;
}
