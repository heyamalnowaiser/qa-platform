// What the starter of the app and the command line both need to know: where things are, whether the
// built copy is older than the code, and whether the app is running.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';

export const ROOT = resolve(import.meta.dirname, '..', '..');
export const DIST = join(import.meta.dirname, 'dist');
export const SERVER = join(DIST, 'server.mjs');
export const CLI = join(DIST, 'cli.mjs');
export const HOME = process.env.QA_LOCAL_HOME || join(homedir(), '.qa-platform-local');
const STATE = join(HOME, 'server.json');

export function running() {
  try {
    return JSON.parse(readFileSync(STATE, 'utf8'));
  } catch {
    return null;
  }
}

/** True when the port in the state file really is QA Platform answering. */
export async function answers(state) {
  if (!state || !Number.isInteger(state.port)) return false;
  try {
    const reply = await fetch(`http://127.0.0.1:${state.port}/api/ping`, { signal: AbortSignal.timeout(1500) });
    return reply.ok && (await reply.json()).app === 'qa-platform-local';
  } catch {
    return false;
  }
}

function newest(folder) {
  let latest = 0;
  for (const entry of readdirSync(folder, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name === 'dist' || entry.name.startsWith('.')) continue;
    const path = join(folder, entry.name);
    latest = Math.max(latest, entry.isDirectory() ? newest(path) : statSync(path).mtimeMs);
  }
  return latest;
}

/** The built app is missing, or the code changed after it was built. */
export function stale() {
  if ([SERVER, CLI, join(DIST, 'web', 'index.html'), join(DIST, 'page-agent.js'), join(DIST, 'axe.js')].some((path) => !existsSync(path))) return true;
  const built = statSync(SERVER).mtimeMs;
  return [join(ROOT, 'packages'), join(ROOT, 'apps', 'web'), join(ROOT, 'apps', 'local', 'src'), join(ROOT, 'scripts', 'build-local.mjs')].some((path) => existsSync(path) && (statSync(path).isDirectory() ? newest(path) : statSync(path).mtimeMs) > built);
}
