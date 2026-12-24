import { defineConfig } from 'vitest/config';

export default defineConfig({ test: { include: ['benchmark/held-out/**/*.test.ts'], environment: 'node' } });
