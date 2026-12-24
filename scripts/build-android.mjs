// Bundles the Android suite into e2e/android/dist/run.mjs. "sharp" and Appium stay outside: only the
// Android job installs them, from e2e/android/package.json.
import { resolve } from 'node:path';
import { build } from 'vite';

const ROOT = resolve(import.meta.dirname, '..');
await build({
  logLevel: 'warn',
  configFile: false,
  root: ROOT,
  ssr: { noExternal: [/^@qa\//] },
  build: {
    outDir: resolve(ROOT, 'e2e/android/dist'),
    emptyOutDir: true,
    target: 'node22',
    minify: false,
    ssr: resolve(ROOT, 'e2e/android/src/soak.ts'),
    rollupOptions: { external: ['sharp', /^node:/], output: { format: 'esm', entryFileNames: 'run.mjs' } },
  },
});
console.log('Android suite built in e2e/android/dist');
