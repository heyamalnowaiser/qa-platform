import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, it } from 'vitest';
import type { Locale } from '@qa/core';
import { PROFILES } from '../profiles';
import { exploreInJsdom, mapJson } from './apps';

/**
 * The app maps in src/profiles/maps are what exploring really found. This test
 * explores each demo app again and fails if a committed map is out of date.
 * Run `npm run maps` to rewrite them after a demo app changes.
 */
const DIR = resolve(import.meta.dirname, '..', 'profiles', 'maps');
const UPDATE = process.env.UPDATE_MAPS === '1';

describe.concurrent('app maps are real exploration results', () => {
  for (const profile of PROFILES) {
    for (const locale of ['en', 'ar'] as Locale[]) {
      it(`${profile.id} (${locale})`, async ({ expect }) => {
        const { map, findings } = await exploreInJsdom(profile, locale);
        const file = resolve(DIR, `${profile.id}.${locale}.json`);
        const text = mapJson(map);
        if (UPDATE || !existsSync(file)) writeFileSync(file, text, 'utf8');
        expect(map.truncated).toBe(false);
        expect(map.states.length).toBeGreaterThan(5);
        expect(readFileSync(file, 'utf8').replace(/\r\n/g, '\n')).toBe(text);
        if (UPDATE) console.warn(`${profile.id}.${locale}: ${map.states.length} states, ${map.actions} actions, ${findings.length} findings\n${findings.map((f) => `  - ${f.code}: ${f.detail} @ ${f.pageId}`).join('\n')}`);
      }, 900_000);
    }
  }
});
