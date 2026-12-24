import { readFile } from 'node:fs/promises';
import { expect, type Locator, type Page } from '@playwright/test';
import { testConfig } from '../config/test.config';

/** Search, pagination and export controls shared by the list pages of both portals. */
class AdminListPage {
  readonly searchBox: Locator;
  private readonly pager: Locator;

  constructor(readonly page: Page, searchPlaceholder: RegExp) {
    this.searchBox = page.getByPlaceholder(searchPlaceholder);
    this.pager = page.locator('div').filter({ has: page.getByText(/^Showing/) }).last();
  }

  row(text: string): Locator {
    return this.page.getByRole('row').filter({ hasText: text });
  }

  /** Searches for text (the lists ignore terms under 3 characters) and expects a matching row. */
  async searchFor(text: string): Promise<void> {
    await this.searchBox.fill(text);
    await expect(this.row(text).first()).toBeVisible();
  }

  /** Goes to page 2 and back. Does nothing when the list fits on one page. */
  async verifyPagination(): Promise<void> {
    // Only the dashboard labels these buttons; on the other lists they are icon-only.
    const previous = this.pager.getByRole('button').first();
    const next = this.pager.getByRole('button').last();
    await expect(this.pager).toBeVisible();
    await expect(previous).toBeDisabled();
    if (await next.isDisabled()) return;
    // The lists jump back to page 1 when their search debounce first fires, 400 ms after opening,
    // which can undo an early click or go back by itself.
    await expect(async () => {
      if (await previous.isDisabled()) await next.click({ timeout: 1000 });
      await expect(this.pager).toContainText(/Showing\s*6/, { timeout: 2000 });
    }).toPass({ timeout: 20000 });
    await expect(async () => {
      if (await previous.isEnabled()) await previous.click({ timeout: 1000 });
      await expect(this.pager).toContainText(/Showing\s*1\s*[-–]/, { timeout: 2000 });
    }).toPass({ timeout: 20000 });
  }

  async verifyExportMenu(): Promise<void> {
    await this.page.getByRole('button', { name: 'Export' }).click();
    await expect(this.page.getByRole('menuitem', { name: 'Export CSV' })).toBeVisible();
    await expect(this.page.getByRole('menuitem', { name: 'Export PDF' })).toBeVisible();
    await this.page.keyboard.press('Escape');
    await expect(this.page.getByRole('menu')).toHaveCount(0);
  }

  /** Opens the filter panel, expands one filter and returns its inputs, for applyFilters() to use. */
  async openFilter(label: string): Promise<Locator> {
    await this.page.getByRole('button', { name: /^Filters?\b/ }).click();
    const panel = this.page.locator('div').filter({ has: this.page.getByRole('button', { name: 'Apply Filters' }) }).last().locator('..');
    const title = panel.getByText(label, { exact: true });
    // Every list builds a filter the same way: its title sits three levels inside its section.
    const inputs = title.locator('xpath=ancestor::div[3]').locator('input, select');
    // A filter that was used before is still expanded, and clicking it again would close it.
    if ((await inputs.count()) === 0) await title.click();
    return inputs;
  }

  async applyFilters(): Promise<void> {
    await this.page.getByRole('button', { name: 'Apply Filters' }).click();
  }

  async filterByText(label: string, value: string): Promise<void> {
    await (await this.openFilter(label)).fill(value);
    await this.applyFilters();
  }

  /** Clicks a column's sort button: ascending, then descending, then unsorted. */
  async sortBy(column: string): Promise<void> {
    await this.page.getByRole('button', { name: `Sort by ${column}`, exact: true }).click();
  }

  async selectRow(text: string): Promise<void> {
    await this.row(text).getByRole('checkbox').check();
  }

  /** Exports to CSV through the Export menu and returns the downloaded file. */
  async exportCsv(rows: 'Current Page' | 'Selected Rows' = 'Current Page'): Promise<{ name: string; content: Buffer }> {
    await this.page.getByRole('button', { name: 'Export' }).click();
    // Opened by keyboard, because a submenu opened by hovering closes again if the pointer drifts.
    await this.page.getByRole('menuitem', { name: 'Export CSV' }).press('ArrowRight');
    const download = this.page.waitForEvent('download');
    await this.page.getByRole('menuitem', { name: rows }).press('Enter');
    const file = await download;
    return { name: file.suggestedFilename(), content: await readFile(await file.path()) };
  }

  async openFromSidebar(label: string): Promise<void> {
    const link = this.page.getByRole('link', { name: label, exact: true });
    if (!(await link.isVisible())) await this.page.getByRole('button', { name: 'Toggle Sidebar' }).first().click();
    await link.click();
  }

  async signOut(loginURL = testConfig.app.baseURL): Promise<void> {
    await this.page.getByRole('main').getByRole('button', { name: /@/ }).click();
    await this.page.getByRole('menuitem', { name: 'Logout' }).click();
    await expect(this.page).toHaveURL(loginURL);
  }
}

export default AdminListPage;
