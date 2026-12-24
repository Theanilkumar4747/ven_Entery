import { testConfig } from '../config/test.config';
import { expect, test } from '../Helpers/fixtures';

const EMAIL = 'client@example.com';
const TEMPORARY_PASSWORD = 'Temp@1234';
const NEW_PASSWORD = 'Fresh@5678';

test.describe('First sign-in with a temporary password', () => {
  test.beforeEach(({ mockBackend }) => { mockBackend.newPasswordRequired = true; });

  test('admin sets a new password and reaches the dashboard', async ({ mockBackend, loginPage, dashboardPage }) => {
    await loginPage.signIn({ username: 'admin@example.com', password: TEMPORARY_PASSWORD });
    await loginPage.changeTemporaryPassword(NEW_PASSWORD);
    await dashboardPage.verifyDashboardPage();
    expect(mockBackend.newPasswords).toEqual([NEW_PASSWORD]);
  });

  test('client sets a new password and reaches the dashboard', async ({ mockBackend, clientPortal: { loginPage, dashboard } }) => {
    mockBackend.useClientPortal();
    await loginPage.openApplication(testConfig.client.loginURL);
    await loginPage.signIn({ username: EMAIL, password: TEMPORARY_PASSWORD });
    await loginPage.changeTemporaryPassword(NEW_PASSWORD);
    await dashboard.verify();
    expect(mockBackend.newPasswords).toEqual([NEW_PASSWORD]);
  });

  test('shows why a new password was refused, and stays on the form', async ({ mockBackend, loginPage, page }) => {
    await loginPage.signIn({ username: 'admin@example.com', password: TEMPORARY_PASSWORD });
    await expect(loginPage.newPassword).toBeVisible();
    mockBackend.failNext('POST', 'RespondToAuthChallenge', 400, 'Password does not conform to policy');
    await loginPage.changeTemporaryPassword('weak');
    await expect(page.getByText('Password does not conform to policy')).toBeVisible();
    await expect(loginPage.newPassword).toBeVisible();
    await expect(page).toHaveURL(testConfig.app.baseURL);
  });
});

test.describe('Forgot password', () => {
  test.beforeEach(async ({ mockBackend, clientPortal: { loginPage } }) => {
    mockBackend.useClientPortal();
    await loginPage.openApplication(testConfig.client.loginURL);
  });

  test('sets a new password and signs in with it', async ({ mockBackend, clientPortal: { loginPage, dashboard }, page }) => {
    await loginPage.requestResetCode(EMAIL);
    await expect(page.getByRole('heading', { name: 'Reset Password' })).toBeVisible();
    await loginPage.resetPassword(mockBackend.resetCode, NEW_PASSWORD);
    await expect(page.getByRole('heading', { name: 'Password Updated!' })).toBeVisible();
    expect(mockBackend.newPasswords).toEqual([NEW_PASSWORD]);
    // The dialog closes by itself and leaves the email filled in.
    await expect(page.getByRole('heading', { name: 'Password Updated!' })).toBeHidden();
    await expect(loginPage.email).toHaveValue(EMAIL);
    await loginPage.signIn({ username: EMAIL, password: NEW_PASSWORD });
    await dashboard.verify();
  });

  test('rejects an invalid email and an unknown user', async ({ mockBackend, clientPortal: { loginPage }, page }) => {
    // The browser accepts this address, so it is the app's own check that has to catch it.
    await loginPage.requestResetCode('client@example');
    await expect(page.getByText('Please enter a valid email address.')).toBeVisible();
    expect(mockBackend.calls).not.toContain('ForgotPassword');

    mockBackend.failNext('POST', 'ForgotPassword', 400, 'Username/client id combination not found.');
    await loginPage.resetDialog.email.fill('nobody@example.com');
    await loginPage.resetDialog.submit.click();
    await expect(page.getByText('Username/client id combination not found.')).toBeVisible();
  });

  const invalidResets: [title: string, code: string, password: string, confirmation: string, message: string][] = [
    ['an incomplete code', '123', NEW_PASSWORD, NEW_PASSWORD, 'Please enter all 6 digits of the OTP.'],
    ['a weak password', '123456', 'weakpassword', 'weakpassword', 'Password must be at least 8 characters'],
    ['passwords that differ', '123456', NEW_PASSWORD, 'Other@5678', 'Passwords do not match.'],
  ];
  for (const [title, code, password, confirmation, message] of invalidResets) {
    test(`rejects ${title}`, async ({ mockBackend, clientPortal: { loginPage }, page }) => {
      await loginPage.requestResetCode(EMAIL);
      await loginPage.resetPassword(code, password, confirmation);
      await expect(page.getByText(message)).toBeVisible();
      expect(mockBackend.calls).not.toContain('ConfirmForgotPassword');
    });
  }

  test('clears a wrong code and lets the user ask for another', async ({ mockBackend, clientPortal: { loginPage }, page }) => {
    await loginPage.requestResetCode(EMAIL);
    await loginPage.resetPassword('000000', NEW_PASSWORD);
    await expect(page.getByText('Invalid verification code provided, please try again.')).toBeVisible();
    for (const box of await loginPage.resetDialog.code.all()) await expect(box).toHaveValue('');
    await page.getByRole('button', { name: 'Resend code' }).click();
    await expect(page.getByText('Verification code sent again')).toBeVisible();
    expect(mockBackend.calls.filter((call) => call === 'ForgotPassword')).toHaveLength(2);
    expect(mockBackend.newPasswords).toEqual([]);
  });
});
