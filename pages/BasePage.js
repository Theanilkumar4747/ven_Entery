class BasePage {
  /** @param {import('@playwright/test').Page} page */
  constructor(page) {
    this.page = page;
  }

  /** Navigates to a path relative to baseURL and returns the main response. */
  async navigate(path = '/adminlogin') {
    const response = await this.page.goto(path, { waitUntil: 'domcontentloaded' });
    await this.page.waitForLoadState('networkidle').catch(() => {});
    return response;
  }

  async title() {
    return this.page.title();
  }
}

module.exports = { BasePage };
