import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['packages/*/src/**/*.test.ts', 'apps/web/src/**/*.test.ts', 'apps/local/src/**/*.test.ts', 'e2e/engine/**/*.test.ts'],
    environment: 'node',
  },
});
