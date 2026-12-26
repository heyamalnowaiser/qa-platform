// Bundles one phone's suite: node scripts/build-phone-suite.mjs android|ios -> e2e/<phone>/dist/run.mjs.
// "sharp" and Appium stay outside: only the job of that phone installs them, from e2e/<phone>/package.json.
import { resolve } from 'node:path';
import { build } from 'vite';

const ROOT = resolve(import.meta.dirname, '..');
const phone = process.argv[2];
if (phone !== 'android' && phone !== 'ios') throw new Error('Say which phone: android or ios');
await build({
  logLevel: 'warn',
  configFile: false,
  root: ROOT,
  ssr: { noExternal: [/^@qa\//] },
  build: {
    outDir: resolve(ROOT, `e2e/${phone}/dist`),
    emptyOutDir: true,
    target: 'node22',
    minify: false,
    ssr: resolve(ROOT, `e2e/${phone}/src/run.ts`),
    rollupOptions: { external: ['sharp', /^node:/], output: { format: 'esm', entryFileNames: 'run.mjs' } },
  },
});
console.log(`Suite built in e2e/${phone}/dist`);
