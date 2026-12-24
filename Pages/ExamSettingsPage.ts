import { expect, type Locator, type Page } from '@playwright/test';

/** Login window, verification and location rules of one exam. */
class ExamSettingsPage {
  readonly heading: Locator;
  readonly attendanceStart: Locator;
  readonly locationCheck: Locator;
  readonly radius: Locator;
  readonly biometric: Locator;
  readonly faceRecognition: Locator;
  readonly saveButton: Locator;
  readonly resetButton: Locator;

  constructor(readonly page: Page) {
    this.heading = page.getByRole('heading', { name: 'Exam Settings' });
    this.attendanceStart = page.locator('input[type="time"]');
    this.locationCheck = page.getByRole('checkbox', { name: /^(Enabled|Disabled)$/ });
    this.radius = page.getByPlaceholder('Not set');
    this.biometric = page.getByRole('checkbox', { name: /^Biometric required/ });
    this.faceRecognition = page.getByRole('checkbox', { name: /^Face recognition required/ });
    this.saveButton = page.getByRole('button', { name: 'Save Changes' });
    this.resetButton = page.getByRole('button', { name: 'Reset' });
  }

  async verifyOpen(): Promise<void> {
    await expect(this.heading).toBeVisible();
    await expect(this.attendanceStart).toBeVisible();
  }
}

export default ExamSettingsPage;
