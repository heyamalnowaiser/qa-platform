// The command line: npm run qa -- <command>. Builds the local app first when it is missing or older
// than the code. An AI assistant starts "node apps/local/qa.mjs mcp" and reads the ordinary output as
// protocol messages, so everything said here goes to the error output (npm itself would print a line).
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { alone, answers, CLI, ROOT, running, stale } from './built.mjs';

if (stale()) {
  if (!existsSync(join(ROOT, 'node_modules'))) {
    console.error('The project is not installed yet. Run "npm install" in the project folder once.');
    process.exit(3);
  }
  const release = await alone();
  // Somebody else may have built it while this one waited.
  if (stale()) {
    // Building replaces the files a running app is serving, so it is left alone while the app is open.
    if (existsSync(CLI) && (await answers(running()))) console.error('Note: the code is newer than the built copy. Close and open QA Platform to update it.');
    else {
      console.error('Preparing QA Platform (this takes a moment the first time)...');
      const built = spawnSync(process.execPath, [join(ROOT, 'scripts', 'build-local.mjs')], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'], encoding: 'utf8', windowsHide: true });
      if (built.status !== 0) {
        console.error(`The build failed:\n${(built.stderr || built.stdout || '').slice(-2000)}`);
        process.exit(3);
      }
    }
  }
  release();
}
await import(pathToFileURL(CLI).href);
