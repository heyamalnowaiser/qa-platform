import { writeFileSync } from 'node:fs';
import { it } from 'vitest';
import { FRESH_SETS } from './index';
import { runSet, scoreSet } from './judge';

/**
 * A developer tool, not a test: FRESH_SHOW=<set name> writes how that set reads NOW to <file given in FRESH_OUT>.
 * Only for sets already marked `used`: a set that is still fresh is run once, through FRESH_RECORD.
 */
const NAME = process.env.FRESH_SHOW;
const OUT = process.env.FRESH_OUT;

it.runIf(!!NAME && !!OUT)('writes the current reading of a used set', () => {
  const set = FRESH_SETS.find((s) => s.name === NAME);
  if (!set?.used) throw new Error('only a used set may be shown');
  const outcomes = runSet(set.sentences);
  const lines = outcomes
    .filter((o) => o.verdict !== 'understood' && o.verdict !== 'asked-right')
    .map((o) => `${o.verdict} | ${o.id} ${o.app} | ${o.text}\n    want: ${JSON.stringify(set.sentences.find((s) => s.id === o.id)?.want)}\n    got:  ${o.got}\n    why:  ${o.why ?? ''}`);
  writeFileSync(OUT ?? '', `${JSON.stringify(scoreSet(outcomes))}\n${lines.join('\n')}\n`, 'utf8');
});

it.skipIf(!!NAME && !!OUT)('is skipped unless FRESH_SHOW and FRESH_OUT are set', () => {});
