import { expect, type Locator, type Page } from '@playwright/test';
import type { UploadFile } from '../Helpers/candidateSheet';
import AdminListPage from './AdminListPage';

/** Operator and device counts of an exam's centers, edited one by one or through an Excel file. */
class CenterManagementPage extends AdminListPage {
  readonly heading: Locator;
  readonly editHeading: Locator;
  readonly deviceCount: Locator;
  readonly operatorCount: Locator;
  readonly saveButton: Locator;
  readonly downloadButton: Locator;
  private readonly fileInput: Locator;

  constructor(page: Page) {
    super(page, /^Search center name, code, city, state/);
    this.heading = page.getByRole('heading', { name: 'Center Management' });
    this.editHeading = page.getByRole('heading', { name: 'Edit Center Counts' });
    // The labels are not linked to the inputs.
    this.deviceCount = page.getByRole('spinbutton').nth(0);
    this.operatorCount = page.getByRole('spinbutton').nth(1);
    this.saveButton = page.getByRole('button', { name: 'Save Changes' });
    this.downloadButton = page.getByRole('button', { name: 'Download Excel File' });
    this.fileInput = page.locator('input[type="file"]');
  }

  async openFromExamList(examCode: string): Promise<void> {
    await this.row(examCode).getByRole('link', { name: 'Centers', exact: true }).click();
    await expect(this.heading).toBeVisible();
  }

  async editCenter(centerCode: string): Promise<void> {
    await this.row(centerCode).getByRole('button', { name: 'Edit' }).click();
    await expect(this.editHeading).toBeVisible();
    await expect(this.deviceCount).not.toHaveValue('');
  }

  async uploadSheet(sheet: UploadFile): Promise<void> {
    await this.fileInput.setInputFiles(sheet);
  }
}

export default CenterManagementPage;
