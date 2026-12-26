import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['packages/*/src/**/*.test.ts', 'apps/web/src/**/*.test.ts', 'apps/local/src/**/*.test.ts', 'e2e/engine/**/*.test.ts'],
    environment: 'node',
    // Tests marked concurrent mostly wait for a page's timers, so more of them fit side by side than the default five.
    maxConcurrency: 10,
  },
});
