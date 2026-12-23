import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { it } from 'vitest';
import type { Locale } from '@qa/core';
import { profileById } from '../../profiles';
import { exploreInJsdom, mapJson } from '../apps';

/**
 * The app maps in src/profiles/maps are what exploring really found. Each test file in this
 * folder explores one demo app in one language again (one file each, so they run on separate
 * CPU cores) and fails if the committed map is out of date.
 * Run `npm run maps` to rewrite them after a demo app or the explorer changes.
 */
const DIR = resolve(import.meta.dirname, '..', '..', 'profiles', 'maps');
const UPDATE = process.env.UPDATE_MAPS === '1';

export function mapIsReal(appId: string, locale: Locale): void {
  it(`${appId} (${locale}): the committed map is a real exploration result`, async ({ expect }) => {
    const { map, findings } = await exploreInJsdom(profileById(appId), locale);
    const file = resolve(DIR, `${appId}.${locale}.json`);
    const text = mapJson(map);
    if (UPDATE || !existsSync(file)) writeFileSync(file, text, 'utf8');
    expect(map.truncated).toBe(false);
    expect(map.states.length).toBeGreaterThan(5);
    expect(readFileSync(file, 'utf8').replace(/\r\n/g, '\n')).toBe(text);
    if (UPDATE) console.warn(`${appId}.${locale}: ${map.states.length} states, ${map.actions} actions, ${findings.length} findings\n${findings.map((f) => `  - ${f.code}: ${f.detail} @ ${f.pageId}`).join('\n')}`);
  }, 1_800_000);
}
