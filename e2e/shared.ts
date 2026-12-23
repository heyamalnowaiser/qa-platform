import { devices, type PlaywrightTestConfig } from '@playwright/test';

/**
 * QA_BASE_URL points the suites at an already-running site (for example the
 * live GitHub Pages link). Without it, the built site is served locally.
 */
const external = process.env.QA_BASE_URL;
export const baseURL = external ?? 'http://localhost:4173/qa-platform/';

export function config(name: 'lab' | 'generated' | 'parity', testDir: string): PlaywrightTestConfig {
  const base: PlaywrightTestConfig = {
    testDir,
    outputDir: `.results/${name}-output`,
    fullyParallel: true,
    forbidOnly: !!process.env.CI,
    retries: 0,
    timeout: 60_000,
    reporter: [['list'], ['json', { outputFile: `.results/${name}.json` }]],
    use: { baseURL, screenshot: 'on', trace: 'retain-on-failure' },
    projects: [
      { name: 'desktop', use: { ...devices['Desktop Chrome'] } },
      { name: 'phone', use: { ...devices['Pixel 7'] } },
    ],
  };
  if (!external) {
    base.webServer = { command: 'npm run preview', url: baseURL, reuseExistingServer: !process.env.CI, timeout: 60_000, cwd: '..' };
  }
  return base;
}
