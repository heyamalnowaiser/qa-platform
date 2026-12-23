import type { AppMap, AppProfile, Locale } from '@qa/core';
import dukkanAr from './maps/dukkan.ar.json';
import dukkanEn from './maps/dukkan.en.json';
import mawidAr from './maps/mawid.ar.json';
import mawidEn from './maps/mawid.en.json';
import { clinicProfile } from './clinic';
import { shopProfile } from './shop';

/** Every app the platform can test today. Adding an app means adding a profile here, not changing the engine. */
export const PROFILES: AppProfile[] = [shopProfile, clinicProfile];

/**
 * What exploring found in each app, per language. These files are written by
 * the explorer (`npm run maps`) and a test fails if they go stale. In the
 * Lab the user can explore again and their own map replaces these.
 */
const MAPS: Record<string, Record<Locale, AppMap>> = {
  dukkan: { en: dukkanEn as AppMap, ar: dukkanAr as AppMap },
  mawid: { en: mawidEn as AppMap, ar: mawidAr as AppMap },
};

export function profileById(id: string): AppProfile {
  return PROFILES.find((profile) => profile.id === id) ?? shopProfile;
}

export function shippedMap(appId: string, locale: Locale): AppMap | undefined {
  return MAPS[appId]?.[locale];
}
