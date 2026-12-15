const fs = require('fs');
const path = require('path');
const base = require('@playwright/test');
const { LoginPage } = require('../pages/LoginPage');
const { DashboardPage } = require('../pages/DashboardPage');
const { dateStamp, timeStamp } = require('../utils/dateHelper');

const SCREENSHOT_ROOT = path.resolve(__dirname, '..', 'screenshots');

const safe = (s) => s.replace(/[^a-z0-9]+/gi, '_').replace(/^_|_$/g, '').slice(0, 80);

const test = base.test.extend({
  loginPage: async ({ page }, use) => use(new LoginPage(page)),
  dashboardPage: async ({ page }, use) => use(new DashboardPage(page)),

  /** Auto fixture: on failure, saves screenshots/<YYYY-MM-DD>/<HH-mm-ss>_<test>_<browser>.png */
  failureScreenshot: [
    async ({ page }, use, testInfo) => {
      await use();
      if (testInfo.status === testInfo.expectedStatus) return;

      const now = new Date();
      const dir = path.join(SCREENSHOT_ROOT, dateStamp(now));
      fs.mkdirSync(dir, { recursive: true });
      const file = path.join(dir, `${timeStamp(now)}_${safe(testInfo.title)}_${testInfo.project.name}.png`);
      try {
        await page.screenshot({ path: file, fullPage: true });
        await testInfo.attach('failure-screenshot', { path: file, contentType: 'image/png' });
      } catch (e) {
        console.warn(`Could not capture failure screenshot: ${e.message}`);
      }
    },
    { auto: true },
  ],
});

module.exports = { test, expect: base.expect };
