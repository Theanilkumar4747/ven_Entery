import { expect, type Page } from '@playwright/test';
import { testConfig } from '../config/test.config';
import AdminListPage from './AdminListPage';

class AdminDashboardPage extends AdminListPage {
  constructor(page: Page) {
    super(page, /^Search by Exam/);
  }

  async verifyDashboardPage(): Promise<void> {
    await this.page.waitForURL(testConfig.app.dashboardURL, { waitUntil: 'domcontentloaded' });
    await expect(this.page.getByRole('heading', { name: 'Examinations Status & Schedule' })).toBeVisible();
    // The header cells are not exposed with the columnheader role.
    await expect(this.page.locator('th', { hasText: 'Exam Name' })).toBeVisible();
  }

  async verifySummaryCards(): Promise<void> {
    for (const label of ['Total Exams', 'Total Operators', 'Total Candidates', 'Total Centers']) {
      await expect(this.page.getByText(label, { exact: true })).toBeVisible();
    }
  }
}

export default AdminDashboardPage;
