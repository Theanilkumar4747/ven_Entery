import { defineConfig, devices } from '@playwright/test';
import baseConfig, { maximizedWindow } from './playwright.config';

/**
 * Other browsers, used by the test-firefox, test-edge, test-chromium and test-webkit scripts.
 * Live tests are left out so that running several browsers does not create several sets of real data.
 */
export default defineConfig({
  ...baseConfig,
  grepInvert: /@live/,
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'], ...maximizedWindow } },
    { name: 'firefox', use: { ...devices['Desktop Firefox'] } },
    { name: 'webkit', use: { ...devices['Desktop Safari'] } },
    { name: 'Microsoft Edge', use: { ...devices['Desktop Edge'], ...maximizedWindow, channel: 'msedge' } },
  ],
});
