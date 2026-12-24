const allure = require('allure-js-commons');
const { test, expect } = require('../../fixtures/baseTest');

test.describe('Application launch', () => {
  test('Ven Id URL opens and login page is displayed', async ({ loginPage, baseURL }) => {
    await allure.feature('Application Launch');
    await allure.parameter('URL', baseURL);
    await allure.parameter('ENV', process.env.ENV);
    const response = await test.step(`Open ${baseURL}`, () => loginPage.open());
    await test.step('URL responds successfully', async () => {
      expect(response, 'navigation response').not.toBeNull();
      expect(response.status(), 'HTTP status').toBeLessThan(400);
      expect(await loginPage.title()).not.toBe('');
    });

    await test.step('Login form is visible', () => loginPage.verifyLoaded());
  });
});
