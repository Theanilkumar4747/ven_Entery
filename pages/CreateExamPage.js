const { expect } = require('@playwright/test');
const { BasePage } = require('./BasePage');
const { resolveDate } = require('../utils/dateHelper');

/** Step 1 of the Create Exam wizard: /admin/exam-management/create-exam */
class CreateExamPage extends BasePage {
  static PATH = '/admin/exam-management/create-exam';

  /** @param {import('@playwright/test').Page} page */
  constructor(page) {
    super(page);
    this.heading = page.getByRole('heading', { name: /New Examination Instance/i });
    this.detailsCard = page.getByText(/^\s*Exam Details\s*$/i).last();

    this.examBody = this.dropdown('Exam Body');
    this.clientId = this.field('Client ID');
    this.examName = this.field('Exam Name');
    this.examCode = this.field('Exam Code');
    this.academicYear = this.dropdown('Academic Year');
    this.startDate = this.field('Start Date');
    this.endDate = this.field('End Date');

    this.backButton = page.getByRole('button', { name: /^\s*Back\s*$/i });
    this.saveContinueButton = page.getByRole('button', { name: /Save\s*&\s*Continue/i });

    this.sidebarExamMgmt = page.getByRole('link', { name: /Exam Management/i }).first();
  }

  async open() {
    return this.navigate(CreateExamPage.PATH);
  }

  async verifyLoaded() {
    await expect(this.page).toHaveURL(/\/admin\/exam-management\/create-exam/);
    await expect(this.heading).toBeVisible();
    await expect(this.examBody).toBeVisible();
    await expect(this.saveContinueButton).toBeVisible();
    await this.verifyStepStatus('Exam Details', /In Progress/i);
  }

  /** Progress panel on the left: e.g. verifyStepStatus('Date & Shifts', /In Progress/i) */
  async verifyStepStatus(stepName, status) {
    const step = this.page
      .getByText(new RegExp(`^\\s*${stepName.replace(/[&]/g, '\\s*&\\s*')}\\s*$`, 'i'))
      .first()
      .locator('xpath=..');
    await expect(step, `${stepName} step status`).toContainText(status);
  }

  /**
   * Fills every field from one Exam_data.csv row.
   * @returns {Promise<{examBody: string, clientId: string, academicYear: string}>} values the app chose
   */
  async fillExamDetails(exam) {
    const examBody = await this.chooseOption(this.examBody, exam.examBody);

    // Client ID is read-only and auto-filled from the exam body
    await expect(this.clientId, 'Client ID auto-filled after picking exam body').not.toHaveValue('', { timeout: 10_000 });
    const clientId = await this.clientId.inputValue();

    await this.fillText(this.examName, exam.examName);
    await this.fillText(this.examCode, exam.examCode);
    const academicYear = await this.chooseOption(this.academicYear, exam.academicYear);
    await this.fillDate(this.startDate, resolveDate(exam.startDate));
    await this.fillDate(this.endDate, resolveDate(exam.endDate));

    return { examBody, clientId, academicYear };
  }

  async saveAndContinue() {
    await expect(this.saveContinueButton).toBeEnabled();
    await this.saveContinueButton.click();
  }

  /** Field-level errors shown after an invalid submit (text near the inputs). */
  validationMessages() {
    return this.page.locator('[role="alert"], .error, .text-red-500, .text-destructive, [class*="error"]').filter({
      hasText: /required|please|invalid|select|enter/i,
    });
  }
}

module.exports = { CreateExamPage };
