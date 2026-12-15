const allure = require('allure-js-commons');
const { test } = require('../../fixtures/baseTest');
const { readUsers } = require('../../utils/csvHelper');

const users = readUsers();

test.describe('Role-wise login', () => {
  for (const user of users) {
    test(`[${user.srNo}] ${user.role} login opens ${user.role} dashboard`, {
      annotation: { type: 'srNo', description: user.srNo },
    }, async ({ loginPage, dashboardPage }) => {
      await allure.feature('Login');
      await allure.story(`${user.role} dashboard`);
      await allure.parameter('Role', user.role);
      await allure.parameter('Email', user.email);
      await allure.parameter('ENV', process.env.ENV);

      await test.step('Open login page', async () => {
        await loginPage.open();
        await loginPage.verifyLoaded();
      });

      await test.step(`Login as ${user.email}`, async () => {
        await loginPage.login(user.email, user.password);
        await loginPage.waitForLoginResult();
      });

await dashboardPage.verifyRoleDashboard('admin');    });
  }
});
