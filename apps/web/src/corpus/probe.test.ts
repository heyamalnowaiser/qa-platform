import { readFileSync, writeFileSync } from 'node:fs';
import { it } from 'vitest';
import type { Locale } from '@qa/core';
import { detectLocale, lexiconFromMap, signature, understand } from '@qa/language';
import { profileById, shippedMap } from '../profiles';

/**
 * A developer tool, not a test: prints how the engine reads sentences.
 *   PROBE=path/to/file.txt npx vitest run apps/web/src/corpus/probe.test.ts
 * The answer is written next to the file as <file>.out. Each line is "app|sentence" (app is dukkan or mawid) or just a sentence (dukkan).
 */
const FILE = process.env.PROBE;

it.runIf(!!FILE)('prints how each sentence is read', () => {
  const lines = readFileSync(FILE ?? '', 'utf8').split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith('#'));
  const out: string[] = [];
  for (const line of lines) {
    const bar = /^(dukkan|mawid)\|/.exec(line);
    const appId = bar?.[1] ?? 'dukkan';
    const text = bar ? line.slice(bar[0].length) : line;
    const locale: Locale = detectLocale(text);
    const profile = profileById(appId);
    const map = shippedMap(appId, locale);
    const u = understand(text, map ? { profile, lexicon: lexiconFromMap(map), locale } : { profile, locale });
    const flags = [u.ready ? 'ready' : 'ASK', u.needsConfirm ? 'confirm' : '', u.needsJudgement ? 'judge' : ''].filter(Boolean).join(',');
    const asks = u.parts.flatMap((p) => (p.status === 'question' ? [`      ? ${p.question.code} "${p.question.term}" in "${p.source}" -> ${p.question.options.map((o) => o.label).join(' / ')}`] : []));
    out.push(`[${appId}] ${text}\n   => ${signature(u)}   (${flags})${asks.length ? `\n${asks.join('\n')}` : ''}`);
  }
  writeFileSync(`${FILE}.out`, `${out.join('\n')}\n`, 'utf8');
});

it.skipIf(!!FILE)('is skipped unless PROBE names a file', () => {});
