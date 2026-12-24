const { expect } = require('@playwright/test');
const { BasePage } = require('./BasePage');

class LoginPage extends BasePage {
  /** @param {import('@playwright/test').Page} page */
  constructor(page) {
    super(page);
    // The page renders a mobile and a desktop form; ":visible" picks the one on screen.
    this.emailInput = page.getByRole('textbox',{name:'Email Address'})
    this.passwordInput = page.getByRole('textbox',{name:'Password'})
    this.signInButton = page.getByRole('button', { name: 'Sign In' })
    this.welcomeHeading = page.getByRole('heading',{name:'Welcome'})
    this.errorAlert = page.getByRole('alert').filter({ hasText: /sign in failed|incorrect|invalid/i });
  }

  async open() {
    return this.navigate('/adminlogin');
  }

  async verifyLoaded() {
    await expect(this.welcomeHeading).toBeVisible();
    await expect(this.emailInput).toBeVisible();
    await expect(this.passwordInput).toBeVisible();
    await expect(this.signInButton).toBeEnabled();
  }

  async login(email, password) {
    await this.emailInput.fill(email);
    await this.passwordInput.fill(password);
    await this.signInButton.click();
  }

  /** Waits for either leaving the login page or a login error; throws with the app's message on error. */
  async waitForLoginResult(timeout = 20000) {
    const left = this.page.waitForURL((url) => !url.pathname.startsWith('/auth/login') && url.pathname !== '/', { timeout });
    const failed = this.errorAlert.first().waitFor({ state: 'visible', timeout });
    const winner = await Promise.race([left.then(() => 'ok'), failed.then(() => 'error')]).catch(() => 'timeout');
    // Still on the login form: clear the password so it is not captured in failure snapshots.
    if (winner !== 'ok') await this.passwordInput.fill('').catch(() => {});
    if (winner === 'error') {
      const msg = (await this.errorAlert.first().innerText()).replace(/\s+/g, ' ').trim();
      throw new Error(`Login failed: ${msg}`);
    }
    if (winner === 'timeout') throw new Error(`Login did not complete within ${timeout} ms (still on ${this.page.url()})`);
  }
}

module.exports = { LoginPage };
