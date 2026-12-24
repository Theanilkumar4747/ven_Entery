import { expect, type Locator, type Page } from '@playwright/test';
import { testConfig } from '../config/test.config';

class ClientDashboardPage {
  readonly searchBox: Locator;

  constructor(readonly page: Page) {
    this.searchBox = page.getByPlaceholder('Search Center, City...');
  }

  async verify(): Promise<void> {
    await this.page.waitForURL(testConfig.client.dashboardURL, { waitUntil: 'domcontentloaded', timeout: 60000 });
    for (const card of ['Enrollment Started', 'Attendance Rate', 'Sync Status']) {
      await expect(this.page.getByText(card, { exact: true })).toBeVisible();
    }
  }

  /** Switches the chart between its groupings. Each one becomes the default sort order. */
  async verifyViews(): Promise<void> {
    for (const view of ['City', 'Enrollment Time', 'Center']) {
      await this.page.getByRole('radio', { name: view }).click();
      await expect(this.page.getByRole('radio', { name: view })).toBeChecked();
      await expect(this.page.getByRole('combobox')).toHaveText(view);
    }
  }

  async selectFirstShift(): Promise<void> {
    await this.page.getByRole('button', { name: 'All Shifts' }).click();
    const shift = this.page.getByRole('menuitem').nth(1);
    const label = (await shift.innerText()).trim();
    await shift.click();
    await expect(this.page.getByRole('button', { name: label })).toBeVisible();
  }
}

export default ClientDashboardPage;
