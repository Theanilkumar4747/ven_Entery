import { expect, type Locator, type Page } from '@playwright/test';
import { testConfig, type Credentials } from '../config/test.config';

class LoginPage {
  readonly email: Locator;
  readonly password: Locator;
  readonly signInButton: Locator;
  readonly newPassword: Locator;
  readonly resetDialog: {
    email: Locator;
    code: Locator;
    password: Locator;
    confirmPassword: Locator;
    submit: Locator;
  };

  constructor(readonly page: Page) {
    this.email = page.getByRole('textbox', { name: 'Email Address' });
    this.password = page.getByRole('textbox', { name: 'Password' });
    this.signInButton = page.getByRole('button', { name: 'Sign In', exact: true });
    this.newPassword = page.getByPlaceholder('Enter New Password');
    // The reset dialog has no dialog role, and its labels are not linked to their inputs.
    const dialog = page.locator('div').filter({ has: page.getByRole('button', { name: 'Close dialog' }) }).last();
    const passwords = dialog.getByPlaceholder('••••••••');
    this.resetDialog = {
      email: dialog.getByPlaceholder('name@company.com'),
      code: dialog.locator('input[inputmode="numeric"]'),
      password: passwords.nth(0),
      confirmPassword: passwords.nth(1),
      submit: dialog.locator('button[type="submit"]'),
    };
  }

  async openApplication(url = testConfig.app.baseURL): Promise<void> {
    await this.page.goto(url);
    // Text typed before React takes over the page is thrown away.
    await expect.poll(() => this.email.evaluate((input) => Object.keys(input).some((key) => key.startsWith('__reactProps')))).toBe(true);
  }

  /** Submits the form. "Remember me" stays off: the app saves the password in a cookie when it is on. */
  async signIn({ username, password }: Credentials): Promise<void> {
    await this.email.fill(username);
    await this.password.fill(password);
    await this.signInButton.click();
  }

  /** Replaces a temporary password when the app asks for it after signing in. */
  async changeTemporaryPassword(password: string): Promise<void> {
    await this.newPassword.fill(password);
    await this.page.getByRole('button', { name: 'Change Password & Sign In' }).click();
  }

  /** Asks for a reset code. Only the client login offers this. */
  async requestResetCode(email: string): Promise<void> {
    await this.page.getByRole('button', { name: 'Forgot password?' }).click();
    await this.resetDialog.email.fill(email);
    await this.resetDialog.submit.click();
  }

  async resetPassword(code: string, password: string, confirmPassword = password): Promise<void> {
    await this.resetDialog.code.first().click();
    // One box per digit; the focus moves on by itself.
    await this.page.keyboard.type(code);
    await this.resetDialog.password.fill(password);
    await this.resetDialog.confirmPassword.fill(confirmPassword);
    await this.resetDialog.submit.click();
  }
}

export default LoginPage;
