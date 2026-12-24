import { defineConfig, devices } from '@playwright/test';

/** Runs code the held-out tests produced, unchanged. Started by parts/browser.test.ts, which sets these variables. */
export default defineConfig({
  testDir: process.env.QA_HELD_DIR ?? './.out/run/generated',
  outputDir: './.out/playwright',
  fullyParallel: true,
  workers: 6,
  retries: 0,
  timeout: 60_000,
  reporter: [['json', { outputFile: process.env.QA_HELD_REPORT ?? './.out/report.json' }]],
  use: { baseURL: process.env.QA_BASE_URL ?? 'http://localhost:4173/qa-platform/' },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'] } },
    { name: 'phone', use: { ...devices['Pixel 7'] } },
  ],
});
