import { execFileSync } from 'node:child_process';
import { it } from 'vitest';
import { HELD_OUT } from './set';

const git = (...args: string[]): string => execFileSync('git', args, { cwd: HELD_OUT, encoding: 'utf8' }).trim();

/** The commit being scored. Outside a dry run nothing is scored unless the set and the harness are committed unchanged. */
export function scoredCommit(): string {
  if (process.env.HELD_SET !== 'dry') {
    const dirty = git('status', '--porcelain', '--', '.');
    if (dirty) throw new Error(`Commit the held-out set before scoring it:\n${dirty}`);
  }
  return git('rev-parse', 'HEAD');
}

/** A scored part. It is skipped unless its step was asked for by run.mjs. */
export function scored(step: string, name: string, work: () => Promise<void> | void): void {
  const on = process.env.HELD_STEP === step;
  it.runIf(on)(name, async () => {
    scoredCommit();
    await work();
  }, 3_600_000);
  it.skipIf(on)(`${name}: skipped unless the held-out benchmark is being run`, () => {});
}
