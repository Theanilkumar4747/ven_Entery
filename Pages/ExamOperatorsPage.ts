import { expect, type Locator, type Page } from '@playwright/test';
import AdminListPage from './AdminListPage';

/** One exam's operators, their requests to skip the OTP, and logins by unregistered users. */
class ExamOperatorsPage extends AdminListPage {
  readonly heading: Locator;
  readonly remarks: Locator;
  readonly logoutHeading: Locator;

  constructor(page: Page) {
    super(page, /^Search (code, operator name|name, phone|code, center)/);
    this.heading = page.getByRole('heading', { name: 'Operators Overview' });
    this.remarks = page.getByPlaceholder('e.g. SMS OTP delayed; verified documents manually');
    this.logoutHeading = page.getByRole('heading', { name: 'Logout device' });
  }

  async openFromExamList(examCode: string): Promise<void> {
    await this.row(examCode).locator('a[href*="/exam-management/operators"]').click();
    await expect(this.heading).toBeVisible();
  }

  async openTab(name: 'Logged In Operators' | 'Bypass OTP' | 'Unregistered Logins'): Promise<void> {
    await this.page.getByRole('button', { name }).click();
  }

  /** Asks to log out the device in a row, then confirms. */
  async logOutDevice(rowText: string): Promise<void> {
    await this.row(rowText).getByRole('button', { name: 'Logout' }).click();
    await expect(this.logoutHeading).toBeVisible();
    await this.logoutHeading.locator('..').getByRole('button', { name: 'Logout' }).click();
  }

  async startApproval(name: string): Promise<void> {
    await this.row(name).getByRole('button', { name: 'Approve' }).click();
    await expect(this.page.getByRole('heading', { name: 'Approve bypass OTP' })).toBeVisible();
  }

  async confirmApproval(remarks: string): Promise<void> {
    await this.remarks.fill(remarks);
    await this.remarks.locator('..').getByRole('button', { name: 'Approve' }).click();
  }
}

export default ExamOperatorsPage;
