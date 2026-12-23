import { defineConfig, devices } from '@playwright/test';

/**
 * Drives the local app: the same interface, served from this computer, testing a website in
 * a real browser. The "website" is the built demo site served on its own port, exactly as a
 * project running on the user's machine would be. Skipped when QA_BASE_URL points the suites
 * at the public link: the local app does not exist there.
 */
const external = !!process.env.QA_BASE_URL;

export default defineConfig({
  testDir: './local',
  testIgnore: external ? ['**'] : [],
  outputDir: '.results/local-output',
  // The local engine does one job at a time, as it does for one person.
  fullyParallel: false,
  workers: 1,
  forbidOnly: !!process.env.CI,
  retries: 0,
  timeout: 120_000,
  reporter: [['list'], ['json', { outputFile: '.results/local.json' }]],
  use: { baseURL: 'http://127.0.0.1:4877/', screenshot: 'on', trace: 'retain-on-failure' },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'] } },
    { name: 'phone', use: { ...devices['Pixel 7'] } },
  ],
  webServer: external
    ? []
    : [
        { command: 'npm run preview', url: 'http://localhost:4173/qa-platform/', reuseExistingServer: !process.env.CI, timeout: 60_000, cwd: '..' },
        { command: 'node e2e/local/serve.mjs', url: 'http://127.0.0.1:4877/api/ping', reuseExistingServer: false, timeout: 60_000, cwd: '..' },
      ],
});
