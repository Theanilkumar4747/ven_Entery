import { expect, type Locator, type Page } from '@playwright/test';
import { testConfig } from '../config/test.config';
import type { ExamData } from '../Helpers/testData';
import AdminListPage from './AdminListPage';

/** The exam list and the three-step wizard: details, date and shifts, review. */
class ExamsPage extends AdminListPage {
  readonly heading: Locator;
  readonly wizardHeading: Locator;
  readonly editHeading: Locator;
  readonly examBody: Locator;
  readonly examName: Locator;
  readonly examCode: Locator;
  readonly startDate: Locator;
  readonly endDate: Locator;
  readonly scheduleHeading: Locator;
  readonly reviewHeading: Locator;
  readonly scheduleDates: Locator;
  /** Times of the first shift. */
  readonly shiftStart: Locator;
  readonly shiftEnd: Locator;
  readonly attendanceStart: Locator;

  constructor(page: Page, private readonly url = testConfig.app.examsURL) {
    super(page, /^Search Exam Name/);
    this.heading = page.getByRole('heading', { name: 'Exams Management' });
    this.wizardHeading = page.getByRole('heading', { name: 'New Examination Instance' });
    this.editHeading = page.getByRole('heading', { name: 'Edit Examination' });
    this.examBody = page.getByLabel('Exam Body');
    this.examName = page.getByRole('textbox', { name: 'Exam Name' });
    this.examCode = page.getByRole('textbox', { name: 'Exam Code' });
    this.startDate = page.getByRole('textbox', { name: 'Start Date' });
    this.endDate = page.getByRole('textbox', { name: 'End Date' });
    this.scheduleHeading = page.getByRole('heading', { name: 'Schedule Instances' });
    this.reviewHeading = page.getByRole('heading', { name: 'Review Form' });
    // The step 2 labels are not linked to their inputs, so these go by type and order.
    this.scheduleDates = page.getByPlaceholder('DD/MM/YYYY');
    const times = page.locator('input[type="time"]');
    this.shiftStart = times.nth(0);
    this.shiftEnd = times.nth(1);
    this.attendanceStart = times.nth(2);
  }

  async open(): Promise<void> {
    await this.page.goto(this.url);
    await expect(this.heading).toBeVisible();
  }

  async openCreateForm(): Promise<void> {
    await this.page.getByRole('button', { name: 'Create Exam' }).click();
    await expect(this.wizardHeading).toBeVisible();
  }

  /** Chooses from the "more" menu at the end of an exam's row. */
  async chooseFromRowMenu(examCode: string, item: 'Edit' | 'Settings'): Promise<void> {
    await this.row(examCode).getByRole('cell').last().getByRole('button').click();
    await this.page.getByRole('menuitem', { name: item }).click();
  }

  /** Opens an exam for editing, on the first step. */
  async edit(exam: { exam_code: string }): Promise<void> {
    await this.chooseFromRowMenu(exam.exam_code, 'Edit');
    await expect(this.editHeading).toBeVisible();
    await expect(this.examCode).toHaveValue(exam.exam_code);
  }

  async goToSchedule(): Promise<void> {
    await this.saveAndContinue();
    await expect(this.scheduleHeading).toBeVisible();
  }

  async goToReview(): Promise<void> {
    await this.saveAndContinue();
    await expect(this.reviewHeading).toBeVisible();
  }

  /** Answers the "Delete Exam Date?" or "Delete Shift?" question. */
  async answerDelete(question: string, answer: 'Delete' | 'Cancel'): Promise<void> {
    const dialog = this.page.getByRole('alertdialog', { name: question });
    await dialog.getByRole('button', { name: answer }).click();
    await expect(dialog).toBeHidden();
  }

  /** Picks from a dropdown that loads more options as it is scrolled. */
  async selectOption(label: string, option: string): Promise<void> {
    await this.page.getByRole('button', { name: label }).click();
    const list = this.page.getByRole('listbox');
    const choice = list.getByRole('option', { name: option, exact: true });
    await expect(async () => {
      await list.evaluate((element) => element.scrollTo(0, element.scrollHeight));
      await expect(choice).toBeVisible({ timeout: 500 });
    }).toPass({ timeout: 20000 });
    await choice.click();
  }

  async fillDetails(exam: ExamData): Promise<void> {
    await this.examName.fill(exam.examName);
    await this.examCode.fill(exam.examCode);
    await this.selectOption('Academic Year', exam.academicYear);
    await this.startDate.fill(exam.startDate);
    await this.endDate.fill(exam.endDate);
  }

  async saveAndContinue(): Promise<void> {
    await this.page.getByRole('button', { name: 'Save & Continue' }).click();
  }

  error(message: string): Locator {
    return this.page.getByRole('alert').filter({ hasText: message });
  }

  async verifyReview(exam: ExamData, examBody: string): Promise<void> {
    await expect(this.reviewHeading).toBeVisible();
    for (const value of [exam.examName, exam.examCode, examBody, exam.academicYear]) {
      await expect(this.page.getByRole('definition').filter({ hasText: value }).first()).toBeVisible();
    }
    await expect(this.page.getByText(`Examination Date: ${exam.startDate}`)).toBeVisible();
  }

  /** Goes through the whole wizard for a client whose exam body is already filled in. */
  async create(exam: ExamData, examBody: string): Promise<void> {
    await this.openCreateForm();
    await expect(this.examBody).toHaveValue(examBody);
    await this.fillDetails(exam);
    await this.saveAndContinue();

    await expect(this.scheduleHeading).toBeVisible();
    await expect(this.scheduleDates).toHaveValue(exam.startDate);
    await this.attendanceStart.fill('08:30');
    await this.saveAndContinue();

    await this.verifyReview(exam, examBody);
    await this.launch();
  }

  async launch(): Promise<void> {
    await this.page.getByRole('button', { name: 'Create Exam' }).click();
    await expect(this.heading).toBeVisible();
  }
}

export default ExamsPage;
