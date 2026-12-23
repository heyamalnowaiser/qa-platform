import type { FreshSentence } from './judge';
import { SET_01 } from './set-01';
import { SET_02 } from './set-02';
import { SET_03 } from './set-03';
import { SET_04 } from './set-04';

/**
 * Every fresh set, oldest first. A set's first-run result is stored next to it
 * as `<name>.first-run.json` and is never rewritten.
 * `used: true` means the engine has been fixed against the set since; it is then
 * only a regression check and is never scored as "new sentences" again.
 */
export interface FreshSet {
  name: string;
  used: boolean;
  sentences: FreshSentence[];
}

export const FRESH_SETS: FreshSet[] = [
  { name: 'set-01', used: true, sentences: SET_01 },
  { name: 'set-02', used: true, sentences: SET_02 },
  { name: 'set-03', used: true, sentences: SET_03 },
  { name: 'set-04', used: false, sentences: SET_04 },
];
