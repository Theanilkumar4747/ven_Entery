import { expect, type Locator, type Page } from '@playwright/test';
import AdminListPage from './AdminListPage';

/** The admin's list of one exam's centers, with their attendance. */
class ExamCentersPage extends AdminListPage {
  readonly heading: Locator;

  constructor(page: Page) {
    super(page, /^Search center name, code, city\.\.\./);
    this.heading = page.getByRole('heading', { name: 'Exam Centers' });
  }

  /** Opens the page through the exam code in the exam list. */
  async openFromExamList(examCode: string): Promise<void> {
    await this.page.getByRole('link', { name: examCode, exact: true }).click();
    await expect(this.heading).toBeVisible();
  }

  async selectMode(mode: 'Main' | 'Mock'): Promise<void> {
    const tab = this.page.getByRole('tab', { name: mode });
    await tab.click();
    await expect(tab).toHaveAttribute('aria-selected', 'true');
  }
}

export default ExamCentersPage;
