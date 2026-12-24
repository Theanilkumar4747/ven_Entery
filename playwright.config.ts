import { defineConfig, devices } from '@playwright/test';
import { getAdminCredentials, getClientCredentials, testConfig } from './config/test.config';

// Traces, videos, screenshots and detailed report steps could record the real password or real data.
const hasRealCredentials = Boolean(getAdminCredentials() || getClientCredentials());

/** Opens Chrome, Chromium and Edge maximized. Spread it after the device preset. */
export const maximizedWindow = {
  // The device preset fixes the page at 1280x720. Clear it so the page fills the maximized window.
  viewport: null,
  deviceScaleFactor: undefined,
  launchOptions: {
    // --screen-info only affects headless, which otherwise has an 800x600 screen to maximize to.
    args: ['--start-maximized', '--screen-info={1920x1080}']
  }
};

export default defineConfig({
  testDir: './tests',
  timeout: 120 * 1000,
  expect: { timeout: 30 * 1000 },
  retries: 1,
  fullyParallel: true,
  // Each worker keeps a browser busy. On a 4-core machine a fourth makes every test slower.
  workers: 3,
  projects: [
    {
      name: 'chrome',
      use: {
        ...devices['Desktop Chrome'],
        ...maximizedWindow,
        channel: 'chrome',
      },
    },
  ],
  use: {
    baseURL: testConfig.app.baseURL,
    trace: hasRealCredentials ? 'off' : 'on-first-retry',
    // Headed by default. The "*-headless" npm scripts run without a browser window.
    headless: Boolean(process.env.npm_lifecycle_event?.endsWith('-headless')),
    actionTimeout: 30 * 1000,
    // Every test, passed or failed, gets a video and a final screenshot in the report.
    screenshot: hasRealCredentials ? 'off' : 'on',
    video: hasRealCredentials ? 'off' : { mode: 'on', size: { width: 1280, height: 720 } },
    viewport: null
  },
  reporter: [
    ['list'],
    ['html', { open: 'never' }],
    // Kept in test-results, which Playwright empties before each run.
    // Detailed steps include the text typed into each field, so real credentials turn them off.
    ['allure-playwright', { resultsDir: 'test-results/allure-results', detail: !hasRealCredentials }],
  ],
});