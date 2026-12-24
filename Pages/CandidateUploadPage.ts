import { expect, type Locator, type Page } from '@playwright/test';
import type { UploadFile } from '../Helpers/candidateSheet';

export type ImportResult = {
  status: string;
  counts: { succeeded: number; failed: number };
  failedItems: { errorMessage: string }[];
};

/** The four-step candidate upload: files, column mapping, review, import. */
class CandidateUploadPage {
  readonly heading: Locator;
  readonly examSelect: Locator;
  readonly mockExam: Locator;
  readonly mainExam: Locator;
  readonly mappingHeading: Locator;
  readonly reviewHeading: Locator;
  readonly continueButton: Locator;
  readonly importButton: Locator;
  private readonly photoInput: Locator;
  private readonly sheetInput: Locator;

  constructor(readonly page: Page) {
    this.heading = page.getByRole('heading', { name: 'Candidate Data Upload' });
    this.examSelect = page.getByRole('combobox', { name: 'Exam' });
    this.mainExam = page.getByRole('radio', { name: 'Main exam' });
    this.mockExam = page.getByRole('radio', { name: 'Mock exam' });
    this.mappingHeading = page.getByRole('heading', { name: 'Map your columns' });
    this.reviewHeading = page.getByRole('heading', { name: 'Review candidates' });
    this.continueButton = page.getByRole('button', { name: 'Continue to review' });
    this.importButton = page.getByRole('button', { name: /^Import/ });
    this.photoInput = page.locator('input[type="file"][accept*=".zip"]');
    this.sheetInput = page.locator('input[type="file"][accept*=".xls"]');
  }

  /** Opens the upload page of a listed exam: the one with this code, or else the first. */
  async openFromExamList(examCode?: string): Promise<void> {
    const rows = this.page.getByRole('row').filter({ hasText: examCode });
    await rows.getByRole('link', { name: 'Upload', exact: true }).first().click();
    await expect(this.heading).toBeVisible();
    await expect(this.examSelect).not.toHaveValue('');
  }

  async addPhotos(files: UploadFile[]): Promise<void> {
    await this.photoInput.setInputFiles(files);
  }

  async addSheet(sheet: UploadFile): Promise<void> {
    await this.sheetInput.setInputFiles(sheet);
  }

  /** Uploads the files and accepts the suggested column mapping. */
  async goToReview(photos: UploadFile[], sheet: UploadFile): Promise<void> {
    await this.addPhotos(photos);
    await this.addSheet(sheet);
    await expect(this.mappingHeading).toBeVisible();
    await this.continueButton.click();
    await expect(this.reviewHeading).toBeVisible();
  }

  /** Starts the import and returns the server's final result. */
  async import(): Promise<ImportResult> {
    const running = ['INITIALIZED', 'QUEUED', 'PENDING', 'PROCESSING'];
    const finished = this.page.waitForResponse(async (response) => (
      /\/candidate-import\/[^/]+\/status$/.test(new URL(response.url()).pathname)
      && response.request().method() === 'GET'
      && !running.includes((await response.json()).status)
    ), { timeout: 120000 });
    await this.importButton.click();
    return (await finished).json();
  }

  error(message: string | RegExp): Locator {
    return this.page.getByRole('alert').filter({ hasText: message });
  }
}

export default CandidateUploadPage;
