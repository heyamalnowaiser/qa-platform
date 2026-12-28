import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { FRESH_SETS } from './index';
import { invalidWants, runSet, scoreSet, type FreshSentence } from './judge';

const HERE = dirname(fileURLToPath(import.meta.url));
const RECORD = process.env.FRESH_RECORD;

const fingerprint = (sentences: readonly FreshSentence[]): string => createHash('sha256').update(JSON.stringify(sentences)).digest('hex').slice(0, 16);
const firstRunFile = (name: string): string => join(HERE, `${name}.first-run.json`);

describe('fresh sentence sets (run once; the first result is the published score)', () => {
  for (const set of FRESH_SETS) {
    describe(set.name, () => {
      it('has 60 sentences, 30 in each language, on both demo apps, none repeated', () => {
        expect(set.sentences.length).toBe(60);
        expect(set.sentences.filter((s) => s.locale === 'ar').length).toBe(30);
        expect(set.sentences.filter((s) => s.locale === 'en').length).toBe(30);
        expect(new Set(set.sentences.map((s) => s.app)).size).toBe(2);
        expect(new Set(set.sentences.map((s) => s.text)).size).toBe(60);
        expect(new Set(set.sentences.map((s) => s.id)).size).toBe(60);
      });

      it('names only things the apps really have', () => {
        expect(invalidWants(set.sentences).join('\n')).toBe('');
      });

      // FRESH_RECORD=<set name> writes the first result once. It refuses to overwrite.
      it.runIf(RECORD === set.name)('records the first run', () => {
        const file = firstRunFile(set.name);
        expect(existsSync(file), 'the first run of this set is already recorded').toBe(false);
        const outcomes = runSet(set.sentences);
        writeFileSync(file, `${JSON.stringify({ set: set.name, fingerprint: fingerprint(set.sentences), score: scoreSet(outcomes), outcomes }, null, 2)}\n`, 'utf8');
      });

      it.skipIf(RECORD === set.name)('still has the sentences its first run was recorded on', () => {
        const file = firstRunFile(set.name);
        if (!existsSync(file)) return;
        const stored = JSON.parse(readFileSync(file, 'utf8')) as { fingerprint: string };
        expect(stored.fingerprint).toBe(fingerprint(set.sentences));
      });

      it('never runs a wrong reading by itself', () => {
        // A set that is not scored yet is not shown to anybody, not even by a failing test.
        const scored = existsSync(firstRunFile(set.name));
        const ran = runSet(set.sentences).filter((o) => o.verdict === 'misread-ran').map((o) => (scored ? `${o.id} ${o.text}\n      got: ${o.got}\n      why: ${o.why ?? ''}` : 'a sentence of a set that is not scored yet'));
        expect(ran.join('\n')).toBe('');
      });
    });
  }

  it('is listed oldest first with unique names', () => {
    expect(new Set(FRESH_SETS.map((s) => s.name)).size).toBe(FRESH_SETS.length);
  });
});
