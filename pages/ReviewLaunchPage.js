const { expect } = require('@playwright/test');
const { BasePage } = require('./BasePage');

/**
 * Step 3 of the Create Exam wizard: Review & Launch.
 * The final button's wording isn't known yet, so CREATE_BUTTON accepts the usual names -
 * narrow it once you've seen the screen.
 */
const CREATE_BUTTON = /^\s*(Create\s+Exam|Launch(\s+Exam)?|Submit|Publish(\s+Exam)?|Confirm(\s*&\s*Launch)?|Save\s*&\s*Launch|Finish)\b/i;
const SUCCESS_TEXT = /(created|launched|published|saved)\s+success|success(fully)?/i;

class ReviewLaunchPage extends BasePage {
  /** @param {import('@playwright/test').Page} page */
  constructor(page) {
    super(page);
    this.createButton = page.getByRole('button', { name: CREATE_BUTTON }).last();
    this.successMessage = page.getByText(SUCCESS_TEXT).first();
  }

  async verifyShows(text) {
    await expect.soft(this.page.getByText(text).first(), `Review shows "${text}"`).toBeVisible();
  }

  /** Clicks the final create/launch button and waits for a success message or for the wizard to close. */
  async createExam() {
    await expect(this.createButton, 'Create/Launch button on Review & Launch').toBeEnabled();
    await this.createButton.click();

    // Some apps ask "Are you sure?" first
    const confirm = this.page.getByRole('dialog').getByRole('button', { name: /^(Yes|Confirm|OK|Create|Launch)\b/i });
    if (await confirm.first().isVisible({ timeout: 2_000 }).catch(() => false)) await confirm.first().click();

    await expect
      .poll(
        async () =>
          (await this.successMessage.isVisible().catch(() => false)) || !/create-exam/.test(this.page.url()),
        { message: 'success message or redirect after creating the exam', timeout: 30_000 },
      )
      .toBe(true);
  }
}

module.exports = { ReviewLaunchPage, CREATE_BUTTON };
