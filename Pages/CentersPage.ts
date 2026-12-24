import { expect, type Locator, type Page } from '@playwright/test';
import { testConfig } from '../config/test.config';
import AdminListPage from './AdminListPage';

/** Center records, and the candidate and operator lists of one center. */
class CentersPage extends AdminListPage {
  readonly heading: Locator;
  readonly operatorsHeading: Locator;
  private readonly rows: Locator;

  constructor(page: Page) {
    super(page, /^Search any field/);
    this.heading = page.getByRole('heading', { name: 'Center Records' });
    this.operatorsHeading = page.getByRole('heading', { name: 'Operators Overview' });
    this.rows = page.getByRole('row');
  }

  async open(): Promise<void> {
    await this.page.goto(testConfig.client.centersURL);
    await expect(this.heading).toBeVisible();
  }

  /** Code of the first center listed. */
  async firstCenterCode(): Promise<string> {
    const link = this.page.locator('a[href*="/client/center/details"]').first();
    return (await link.innerText()).trim();
  }

  async openCandidates(centerCode: string): Promise<void> {
    await this.page.getByRole('link', { name: centerCode, exact: true }).click();
    await expect(this.page.getByText('TOTAL CANDIDATES')).toBeVisible();
    await expect(this.page.getByText(centerCode, { exact: true })).toBeVisible();
  }

  /** Opens the first candidate's verification details and returns the roll number. */
  async openFirstCandidate(): Promise<string> {
    const button = this.rows.nth(1).getByRole('button');
    const rollNumber = (await button.innerText()).trim();
    await button.click();
    await expect(this.page.getByRole('heading', { name: `Candidate Details of Roll No: ${rollNumber}` })).toBeVisible();
    return rollNumber;
  }

  async openOperators(centerCode: string): Promise<void> {
    await this.row(centerCode).locator('a[href*="/client/center/operators"]').click();
    await expect(this.operatorsHeading).toBeVisible();
  }

  async backToCenters(): Promise<void> {
    await this.page.getByRole('link', { name: 'Back to Center Records' }).click();
    await expect(this.heading).toBeVisible();
  }
}

export default CentersPage;
