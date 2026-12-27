import { execFileSync, spawnSync } from 'node:child_process';
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join, resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

/**
 * The run lock of run.mjs. Nothing is measured or scored here: a copy of run.mjs runs in an empty temporary repository,
 * where a stand-in for npx only writes down which step was asked for. No case, engine or real result is there to reach.
 */
let root: string;
let env: NodeJS.ProcessEnv;
const held = (...path: string[]): string => join(root, 'benchmark', 'held-out', ...path);
const log = (): string => join(root, 'steps.log');

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'qa-held-lock-'));
  const bin = join(root, 'bin');
  mkdirSync(bin);
  writeFileSync(join(bin, 'stand-in.mjs'), `import { appendFileSync } from 'node:fs';\nappendFileSync(${JSON.stringify(log())}, \`\${process.env.HELD_STEP} \${process.env.HELD_RUN ?? 'first'}\\n\`);\n`);
  writeFileSync(join(bin, 'npx.cmd'), `@"${process.execPath}" "%~dp0stand-in.mjs"\r\n`);
  writeFileSync(join(bin, 'npx'), `#!/bin/sh\nexec "${process.execPath}" "$(dirname "$0")/stand-in.mjs"\n`);
  chmodSync(join(bin, 'npx'), 0o755);
  env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !/^(path|held_.*|git_.*)$/i.test(key)));
  env.PATH = `${bin}${delimiter}${process.env.PATH ?? ''}`;

  for (const run of ['run-1', 'run-2']) {
    mkdirSync(held('results', run), { recursive: true });
    writeFileSync(held('results', run, 'meta.json'), `published ${run}\n`);
  }
  cpSync(resolve(import.meta.dirname, 'run.mjs'), held('run.mjs'));
  const git = (...args: string[]): void => void execFileSync('git', ['-c', 'user.name=lock', '-c', 'user.email=lock@example.invalid', '-c', 'commit.gpgsign=false', ...args], { cwd: root, env, stdio: 'ignore' });
  git('init');
  git('commit', '--allow-empty', '-m', 'empty');
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

function run(...args: string[]): { ok: boolean; error: string; steps: string[] } {
  rmSync(log(), { force: true });
  const done = spawnSync(process.execPath, [held('run.mjs'), ...args], { cwd: root, env, encoding: 'utf8' });
  return { ok: done.status === 0, error: done.stderr, steps: existsSync(log()) ? readFileSync(log(), 'utf8').trim().split('\n') : [] };
}
const SCORED = ['engine run-3', 'explore run-3', 'safety-browser run-3', 'browser run-3'];

describe('the run lock', () => {
  it('allows "final-code" once, with its reason, and refuses a second one', () => {
    expect(run('--named=final-code', 'score')).toMatchObject({ ok: true, steps: SCORED });
    const meta = readFileSync(held('.out', 'run-3', 'meta.json'), 'utf8');
    expect(JSON.parse(meta)).toMatchObject({ name: 'final-code', why: 'the final frozen code of Stage 10, scored once (owner, 2026-12-27)' });

    const again = run('--named=final-code', 'score');
    expect(again).toMatchObject({ ok: false, steps: [] });
    expect(again.error).toContain('already scored');
    expect(readFileSync(held('.out', 'run-3', 'meta.json'), 'utf8')).toBe(meta);
  });

  it('refuses "final-code" once it is published, also on a computer that did not score it', () => {
    mkdirSync(held('results', 'run-3'));
    const again = run('--named=final-code', 'score');
    expect(again).toMatchObject({ ok: false, steps: [] });
    expect(again.error).toContain('already scored');
  });

  it('publishes and compares "final-code" as run 3', () => {
    expect(run('--named=final-code', 'publish').steps).toEqual(['publish run-3']);
    expect(run('--named=final-code', 'compare').steps).toEqual(['compare run-3']);
  });

  it.each(['', 'run-3', 'final', 'final-code-2', 'Final-Code', 'toString'])('refuses the name "%s" for every step', (name) => {
    for (const step of ['score', 'publish', 'compare']) {
      const refused = run(`--named=${name}`, step);
      expect(refused).toMatchObject({ ok: false, steps: [] });
      expect(refused.error).toContain('There is no run named');
    }
  });

  it.each([['1', []], ['2', ['--named=after-fixes']]])('refuses to score run %s again and leaves its result alone', (number, named) => {
    const refused = run(...named, 'score');
    expect(refused).toMatchObject({ ok: false, steps: [] });
    expect(refused.error).toContain('already scored');
    expect(readFileSync(held('results', `run-${number}`, 'meta.json'), 'utf8')).toBe(`published run-${number}\n`);
    expect(existsSync(held('.out'))).toBe(false);
  });
});
