import { expect, type Locator, type Page } from '@playwright/test';
import { testConfig } from '../config/test.config';
import type { ClientData } from '../Helpers/testData';
import AdminListPage from './AdminListPage';

class ClientsPage extends AdminListPage {
  readonly heading: Locator;
  readonly formHeading: Locator;
  readonly fields: Record<keyof ClientData, Locator>;

  constructor(page: Page) {
    super(page, /^Search Name, Email/);
    this.heading = page.getByRole('heading', { name: 'Clients Overview' });
    this.formHeading = page.getByRole('heading', { name: 'Add New Client' });
    this.fields = {
      clientName: page.getByRole('textbox', { name: 'Client Name' }),
      companyName: page.getByRole('textbox', { name: 'Company Name' }),
      contactNumber: page.getByRole('textbox', { name: 'Contact Number' }),
      aadhaarNumber: page.getByRole('textbox', { name: 'Aadhar Number' }),
      email: page.getByRole('textbox', { name: 'Username (Email)' }),
      password: page.getByRole('textbox', { name: 'Temporary Password' }),
    };
  }

  async open(): Promise<void> {
    await this.page.goto(testConfig.app.clientsURL);
    await expect(this.heading).toBeVisible();
  }

  async openCreateForm(): Promise<void> {
    await this.page.getByRole('button', { name: 'Add Client' }).click();
    await expect(this.formHeading).toBeVisible();
  }

  async fillForm(client: ClientData): Promise<void> {
    for (const key of Object.keys(this.fields) as (keyof ClientData)[]) {
      await this.fields[key].fill(client[key]);
    }
  }

  async submit(): Promise<void> {
    await this.page.getByRole('button', { name: 'Create Client' }).click();
  }

  fieldError(message: string): Locator {
    return this.page.getByRole('alert').filter({ hasText: message });
  }

  async confirmCreated(client: ClientData): Promise<void> {
    await expect(this.page.getByRole('heading', { name: 'Client Created Successfully!' })).toBeVisible();
    await expect(this.page.getByText(client.clientName, { exact: true })).toBeVisible();
    await this.page.getByRole('button', { name: 'Go to Clients List' }).click();
    await expect(this.heading).toBeVisible();
  }

  async manageExams(client: ClientData): Promise<void> {
    await this.row(client.email).getByRole('button', { name: 'Manage Exams' }).click();
  }
}

export default ClientsPage;
