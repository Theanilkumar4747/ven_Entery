
import { test, expect } from '../Helpers/fixtures';
import { getAdminCredentials, testConfig } from '../config/test.config';

test.describe('Admin login and dashboard tests', () => {
  test('shows the login form', async ({ loginPage }) => {
    await expect(loginPage.page).toHaveURL(testConfig.app.baseURL);
    await expect(loginPage.page.getByRole('heading', { name: 'Welcome' })).toBeVisible();
    await expect(loginPage.page.getByRole('textbox', { name: 'Email Address' })).toBeVisible();
    await expect(loginPage.page.getByRole('textbox', { name: 'Password' })).toBeVisible();
    await expect(loginPage.page.getByRole('checkbox', { name: 'Remember me' })).toBeVisible();
    await expect(loginPage.page.getByRole('button', { name: 'Sign In' })).toBeVisible();
  });

  test('validates an invalid email address', async ({ loginPage }) => {
    const email = loginPage.page.getByRole('textbox', { name: 'Email Address' });
    const password = loginPage.page.getByRole('textbox', { name: 'Password' });

    await email.fill('not-an-email');
    await password.fill('not-used');
    await loginPage.page.getByRole('button', { name: 'Sign In' }).click();

    await expect(email).toHaveAttribute('type', 'email');
    await expect(loginPage.page.locator('input:invalid')).toHaveCount(1);
    await expect(loginPage.page).toHaveURL(testConfig.app.baseURL);
  });

  test('requires a password', async ({ loginPage }) => {
    await loginPage.page.getByRole('textbox', { name: 'Email Address' }).fill('smoke-test@example.com');
    await loginPage.page.getByRole('button', { name: 'Sign In' }).click();

    await expect(loginPage.page.getByText('Password is required')).toBeVisible();
    await expect(loginPage.page).toHaveURL(testConfig.app.baseURL);
  });

  test('validates missing credentials', async ({ loginPage }) => {
    await loginPage.page.getByRole('button', { name: 'Sign In' }).click();

    await expect(loginPage.page.getByText('Please enter a valid email')).toBeVisible();
    await expect(loginPage.page).toHaveURL(testConfig.app.baseURL);
  });

  test('rejects invalid credentials', async ({ loginPage }) => {
    await loginPage.page.getByRole('textbox', { name: 'Email Address' }).fill('invalid-credentials@example.com');
    await loginPage.page.getByRole('textbox', { name: 'Password' }).fill('InvalidPassword123!');
    await loginPage.page.getByRole('button', { name: 'Sign In' }).click();

    await expect(loginPage.page.getByText('Incorrect username or password.')).toBeVisible();
    await expect(loginPage.page).toHaveURL(testConfig.app.baseURL);
  });

  test('signs in as admin and opens the dashboard @live', async ({ loginPage, dashboardPage }) => {
    const credentials = getAdminCredentials();
    test.skip(!credentials, 'Set ADMIN_USERNAME and ADMIN_PASSWORD to run the authenticated dashboard test.');

    await loginPage.signIn(credentials!);
    await dashboardPage.verifyDashboardPage();
  });
});
