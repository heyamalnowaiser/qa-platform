// Starts the local app for the browser tests: its own port and an empty data folder,
// so a test run never reads or changes the work a person keeps in the real one.
import { existsSync, rmSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const ROOT = resolve(import.meta.dirname, '..', '..');
const SERVER = resolve(ROOT, 'apps/local/dist/server.mjs');
const HOME = resolve(ROOT, 'e2e/.results/local-home');
if (!existsSync(SERVER)) {
  console.error('Build the local app first: npm run build:local');
  process.exit(1);
}
rmSync(HOME, { recursive: true, force: true });
process.env.QA_LOCAL_HOME = HOME;
process.env.QA_PORT = '4877';
await import(pathToFileURL(SERVER).href);
