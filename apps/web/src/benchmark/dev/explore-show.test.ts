import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, it } from 'vitest';
import type { ExploreResult } from '@qa/explorer';
import { profileById } from '../../profiles';
import { exploreInJsdom } from '../../testing/apps';
import { VISIBLE_BENCHMARK } from '../visible';

/**
 * Development tool: shows what exploring reports, one run per process so many can run side by side.
 *   EXPLORE_DIR=<folder> EXPLORE_RUN=dukkan:none   the healthy app (must be run first; it is the known-good map)
 *   EXPLORE_DIR=<folder> EXPLORE_RUN=dukkan:B4     the app with one seeded bug
 * Each run writes <folder>/<app>-<bug>.txt.
 */
const DIR = process.env.EXPLORE_DIR;
const RUN = process.env.EXPLORE_RUN?.split(':');

describe.skipIf(!DIR || !RUN)('explore: show findings', () => {
  it('lists them', { timeout: 3_000_000 }, async () => {
    const [appId, bugId] = RUN as [string, string];
    const app = VISIBLE_BENCHMARK.find((a) => a.appId === appId);
    if (!app) throw new Error('no such app');
    const profile = profileById(app.appId);
    mkdirSync(DIR as string, { recursive: true });
    const healthyFile = resolve(DIR as string, `${appId}-none.json`);
    const key = (f: { code: string; detail: string }): string => `${f.code}|${f.detail}`;
    const started = Date.now();
    const lines: string[] = [];
    if (bugId === 'none') {
      const base = await exploreInJsdom(profile, 'en', {}, 'bugs=none');
      writeFileSync(healthyFile, JSON.stringify(base));
      lines.push(`== ${appId} healthy: ${base.map.actions} actions, ${base.map.states.length} states, ${base.findings.length} findings, ${Math.round((Date.now() - started) / 1000)} s${base.map.truncated ? ' TRUNCATED' : ''}`, ...base.findings.map((f) => `   [${f.basis}] ${f.code}: ${f.detail}`));
    } else {
      if (!existsSync(healthyFile)) throw new Error('run the healthy app first');
      const base = JSON.parse(readFileSync(healthyFile, 'utf8')) as ExploreResult;
      const baseKeys = new Set(base.findings.map(key));
      const bug = app.bugs.find((b) => b.id === bugId);
      const run = await exploreInJsdom(profile, 'en', { knownGood: base.map }, `bugs=${bugId}`);
      const fresh = run.findings.filter((f) => !baseKeys.has(key(f)));
      const own = fresh.filter((f) => f.basis !== 'known-good');
      lines.push(`-- ${own.length > 0 ? 'OWN ' : fresh.length > 0 ? 'CMP ' : 'MISS'} ${appId} ${bugId} ${bug?.what ?? ''}: ${own.length} own, ${fresh.length - own.length} by comparison (${run.map.actions} actions, ${Math.round((Date.now() - started) / 1000)} s${run.map.truncated ? ' TRUNCATED' : ''})`, ...[...own, ...fresh.filter((f) => f.basis === 'known-good').slice(0, 3)].slice(0, 8).map((f) => `   [${f.basis}] ${f.code}: ${f.detail}`));
    }
    writeFileSync(resolve(DIR as string, `${appId}-${bugId}.txt`), `${lines.join('\n')}\n`);
  });
});
