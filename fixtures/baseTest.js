const fs = require('fs');
const path = require('path');
const base = require('@playwright/test');
const { LoginPage } = require('../pages/LoginPage');
const { DashboardPage } = require('../pages/DashboardPage');
const { CreateExamPage } = require('../pages/CreateExamPage');
const { DateShiftsPage } = require('../pages/DateShiftsPage');
const { ReviewLaunchPage } = require('../pages/ReviewLaunchPage');
const { UploadDataPage } = require('../pages/UploadDataPage');
const { userForRole } = require('../utils/csvHelper');
const { dateStamp, timeStamp } = require('../utils/dateHelper');

const SCREENSHOT_ROOT = path.resolve(__dirname, '..', 'screenshots');

const safe = (s) => s.replace(/[^a-z0-9]+/gi, '_').replace(/^_|_$/g, '').slice(0, 80);

const test = base.test.extend({
  loginPage: async ({ page }, use) => use(new LoginPage(page)),
  dashboardPage: async ({ page }, use) => use(new DashboardPage(page)),
  createExamPage: async ({ page }, use) => use(new CreateExamPage(page)),
  dateShiftsPage: async ({ page }, use) => use(new DateShiftsPage(page)),
  reviewLaunchPage: async ({ page }, use) => use(new ReviewLaunchPage(page)),
  uploadDataPage: async ({ page }, use) => use(new UploadDataPage(page)),

  /** Logs in as the Admin user from User_login.csv and lands on the admin dashboard. */
  adminSession: async ({ loginPage, dashboardPage }, use) => {
    const admin = userForRole('Admin');
    await base.test.step(`Login as ${admin.email}`, async () => {
      await loginPage.open();
      await loginPage.login(admin.email, admin.password);
      await loginPage.waitForLoginResult();
      await dashboardPage.verifyRoleDashboard('admin');
    });
    await use(admin);
  },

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
