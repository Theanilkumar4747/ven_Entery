
const { expect } = require('@playwright/test');
const { BasePage } = require('./BasePage');
const roles = require('../config/roles');

const escape = (s) =>
  s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

class DashboardPage extends BasePage {

  /** @param {import('@playwright/test').Page} page */
  constructor(page) {
    super(page);
  }

  static configFor(role) {
    const cfg = roles[String(role).trim().toLowerCase()];

    if (!cfg) {
      throw new Error(
        `No dashboard config for role "${role}" in config/roles.js`
      );
    }

    return cfg;
  }

  async getCurrentURL() {
    return this.page.url();
  }

  /** Verify role dashboard */
  async verifyRoleDashboard(role) {

    const cfg = DashboardPage.configFor(role);

    // Get current URL
    const currentURL = await this.getCurrentURL();

    console.log('Current URL:', currentURL);

    // Verify expected URL
    await expect(
      this.page,
      `${role} landing URL`
    ).toHaveURL(cfg.url);

    // Verify dashboard text
    const marker = this.page.getByText(
      new RegExp(
        `^\\s*(${cfg.anyText.map(escape).join('|')})\\s*$`,
        'i'
      )
    );

    await expect(
      marker.first(),
      `One of [${cfg.anyText.join(', ')}] should be visible`
    ).toBeVisible();
  }
}

module.exports = { DashboardPage };
