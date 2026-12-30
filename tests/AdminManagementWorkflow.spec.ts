import { getAdminCredentials, testConfig, type Credentials } from '../config/test.config';
import { expect, test } from '../Helpers/fixtures';
import { buildClient, buildExam } from '../Helpers/testData';
import type ClientsPage from '../Pages/ClientsPage';
import type AdminDashboardPage from '../Pages/AdminDashboardPage';
import type ExamsPage from '../Pages/ExamsPage';
import type LoginPage from '../Pages/PortalLoginPage';

type Pages = {
  loginPage: LoginPage;
  dashboardPage: AdminDashboardPage;
  clientsPage: ClientsPage;
  examsPage: ExamsPage;
};

/** Sign in, check each list, create a client, create and launch an exam for that client, sign out. */
async function runAdminWorkflow(pages: Pages, credentials: Credentials): Promise<void> {
  const { loginPage, dashboardPage, clientsPage, examsPage } = pages;
  const { page } = loginPage;
  const client = buildClient();
  const exam = buildExam();

  await test.step('sign in and check the dashboard', async () => {
    await loginPage.signIn(credentials);
    await dashboardPage.verifyDashboardPage();
    await dashboardPage.verifySummaryCards();
    await dashboardPage.verifyPagination();
    const examCode = await page.getByRole('row').nth(1).getByRole('cell').nth(2).innerText();
    await dashboardPage.searchFor(examCode.trim());
    await dashboardPage.verifyExportMenu();
  });

  await test.step('check the client list', async () => {
    await dashboardPage.openFromSidebar('Clients');
    await expect(clientsPage.heading).toBeVisible();
    await clientsPage.verifyPagination();
    await clientsPage.verifyExportMenu();
  });

  await test.step('create a client', async () => {
    await clientsPage.openCreateForm();
    await clientsPage.fillForm(client);
    await clientsPage.submit();
    await clientsPage.confirmCreated(client);
    await clientsPage.searchFor(client.email);
    await expect(clientsPage.row(client.email)).toContainText(client.companyName);
  });

  await test.step('create an exam for the client', async () => {
    await clientsPage.manageExams(client);
    await expect(examsPage.heading).toBeVisible();
    await examsPage.create(exam, client.companyName);
  });

  await test.step('find the exam in the exam list', async () => {
    await examsPage.open();
    await examsPage.verifyPagination();
    await examsPage.verifyExportMenu();
    await examsPage.searchFor(exam.examCode);
    await expect(examsPage.row(exam.examCode)).toContainText(client.companyName);
  });

  await test.step('sign out and confirm the session has ended', async () => {
    await examsPage.signOut();
    await page.goto(testConfig.app.clientsURL);
    await expect(page).toHaveURL(`${testConfig.app.origin}/login`);
  });
}

test.describe('Admin workflow, end to end', () => {
  test('with a mocked backend', async ({ mockBackend, loginPage, dashboardPage, clientsPage, examsPage }) => {
    test.setTimeout(300000);
    await runAdminWorkflow(
      { loginPage, dashboardPage, clientsPage, examsPage },
      { username: 'admin@example.com', password: 'Mock@1234' },
    );
    expect(mockBackend.exams[0].status).toBe('created');
    expect(mockBackend.exams[0].schedule).toHaveLength(1);
  });

  test.describe('live', () => {
    // A retry would create a second client and exam.
    test.describe.configure({ retries: 0 });
    const credentials = getAdminCredentials();
    test.skip(!credentials, 'Set ADMIN_USERNAME and ADMIN_PASSWORD to run this against the real backend.');

    test('against the real backend @live', async ({ loginPage, dashboardPage, clientsPage, examsPage }) => {
      test.setTimeout(300000);
      await runAdminWorkflow({ loginPage, dashboardPage, clientsPage, examsPage }, credentials!);
    });
  });
});
