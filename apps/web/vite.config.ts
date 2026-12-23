import { resolve } from 'node:path';
import { defineConfig } from 'vite';

// The site is served from https://<user>.github.io/qa-platform/.
export default defineConfig({
  base: '/qa-platform/',
  build: {
    target: 'es2022',
    rollupOptions: {
      input: {
        main: resolve(import.meta.dirname, 'index.html'),
        shop: resolve(import.meta.dirname, 'demo/shop/index.html'),
        clinic: resolve(import.meta.dirname, 'demo/clinic/index.html'),
      },
    },
  },
  preview: { port: 4173, strictPort: true },
});
