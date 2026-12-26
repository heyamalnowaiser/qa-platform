// Builds the local app into apps/local/dist:
//   web/            the same interface as the public site, served from "/" instead of "/qa-platform/"
//   page-agent.js   the Lab's own DOM code, bundled to be injected into the page under test
//   axe.js          axe-core, the accessibility rules, injected into the page under test
//   server.mjs      the local server (Playwright stays an ordinary dependency, not bundled)
//   cli.mjs         the command line, and the MCP server for AI assistants (node apps/local/qa.mjs mcp)
import { copyFileSync, rmSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { build } from 'vite';

const ROOT = resolve(import.meta.dirname, '..');
const OUT = resolve(ROOT, 'apps/local/dist');
const quiet = { logLevel: 'warn' };

export async function buildAgent(outDir = OUT) {
  await build({
    ...quiet,
    configFile: false,
    root: ROOT,
    build: {
      outDir,
      emptyOutDir: false,
      target: 'es2022',
      minify: true,
      lib: { entry: resolve(ROOT, 'packages/runner-playwright/src/agent.ts'), formats: ['iife'], name: 'qaPageAgent', fileName: () => 'page-agent.js' },
    },
  });
  return resolve(outDir, 'page-agent.js');
}

async function main() {
  rmSync(OUT, { recursive: true, force: true });
  await build({ ...quiet, root: resolve(ROOT, 'apps/web'), configFile: resolve(ROOT, 'apps/web/vite.config.ts'), base: '/', build: { outDir: resolve(OUT, 'web'), emptyOutDir: true } });
  await buildAgent();
  // The accessibility rules, exactly as published (MPL-2.0, its notice is in the file). They run inside the page under test.
  copyFileSync(resolve(ROOT, 'node_modules/axe-core/axe.min.js'), resolve(OUT, 'axe.js'));
  for (const name of ['server', 'cli']) {
    await build({
      ...quiet,
      configFile: false,
      root: ROOT,
      ssr: { noExternal: [/^@qa\//] },
      build: {
        outDir: OUT,
        emptyOutDir: false,
        target: 'node22',
        minify: false,
        ssr: resolve(ROOT, `apps/local/src/${name}.ts`),
        rollupOptions: { external: ['@playwright/test', 'pixelmatch', 'pngjs', /^@modelcontextprotocol\//, /^zod/, /^node:/], output: { format: 'esm', entryFileNames: `${name}.mjs` } },
      },
    });
  }
  console.log('Local app built in apps/local/dist');
}

// Run only when started directly, not when another script imports buildAgent. pathToFileURL gives the
// same address form on Windows, Linux and macOS; building the address by hand did not on Linux.
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) await main();
