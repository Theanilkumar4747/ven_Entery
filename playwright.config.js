// @ts-check
const path = require('path');
const { defineConfig, devices } = require('@playwright/test');
const { loadEnv } = require('./utils/envLoader');
const { runStamp } = require('./utils/dateHelper');

const { env, baseURL } = loadEnv();

// One timestamp per run. Set in the main process first; workers inherit it via env,
// so every worker writes into the same date-time folder.
process.env.RUN_TS = process.env.RUN_TS || runStamp();

module.exports = defineConfig({
  testDir: './tests',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  workers: process.env.CI ? 1 : undefined,
  timeout: 60_000,
  expect: { timeout: 15_000 },

  reporter: [
    ['list'],
    ['html', { outputFolder: 'playwright-report', open: 'never' }],
    [
      'allure-playwright',
      {
        resultsDir: path.join('allure-results', process.env.RUN_TS),
        detail: false, // show only test.step() steps; raw API steps like Fill "<password>" would leak secrets
        environmentInfo: { ENV: env, BASE_URL: baseURL, RUN: process.env.RUN_TS },
      },
    ],
    ['./reporters/testDataStatusReporter.js'],
  ],

  use: {
    baseURL,
    screenshot: 'off', // failure screenshots are saved by fixtures/baseTest.js
    trace: 'retain-on-failure',
    video: 'retain-on-failure',
    actionTimeout: 15_000,
    navigationTimeout: 30_000,
  },

  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
    { name: 'firefox', use: { ...devices['Desktop Firefox'] } },
    { name: 'webkit', use: { ...devices['Desktop Safari'] } },
  ],
});
