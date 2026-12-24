import { expect, type Locator, type Page } from '@playwright/test';

/** Mock dates and shifts of an exam, and whether its main or mock exam is running. */
class MockManagementPage {
  readonly heading: Locator;
  readonly date: Locator;
  readonly shiftName: Locator;
  readonly start: Locator;
  readonly end: Locator;
  readonly earlyLogin: Locator;
  readonly addDateButton: Locator;
  readonly saveButton: Locator;

  constructor(readonly page: Page) {
    this.heading = page.getByRole('heading', { name: 'Mock Management' });
    // The labels are not linked to the inputs. These match one input per shift, in order.
    this.date = page.getByPlaceholder('dd-mm-yyyy');
    this.shiftName = page.getByPlaceholder('Morning');
    this.start = page.locator('input[type="time"]').nth(0);
    this.end = page.locator('input[type="time"]').nth(1);
    this.earlyLogin = page.getByRole('spinbutton');
    this.addDateButton = page.getByRole('button', { name: 'Add Mock Date' });
    this.saveButton = page.getByRole('button', { name: 'Save Mock Schedule' });
  }

  async openFromExamList(examCode: string): Promise<void> {
    await this.page.getByRole('row').filter({ hasText: examCode }).getByRole('link', { name: 'Mock', exact: true }).click();
    await expect(this.heading).toBeVisible();
    await expect(this.saveButton).toBeVisible();
  }

  async selectMode(mode: 'Auto' | 'Main' | 'Mock'): Promise<void> {
    await this.page.getByRole('button', { name: mode, exact: true }).click();
    await expect(this.page.getByText('Active mode updated.').first()).toBeVisible();
  }

  async fillShift(shift: { name: string; start: string; end: string; earlyLogin: string }): Promise<void> {
    await this.shiftName.fill(shift.name);
    await this.start.fill(shift.start);
    await this.end.fill(shift.end);
    await this.earlyLogin.fill(shift.earlyLogin);
  }

  error(message: string): Locator {
    return this.page.getByRole('alert').filter({ hasText: message });
  }
}

export default MockManagementPage;
