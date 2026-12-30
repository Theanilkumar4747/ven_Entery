import { expect, test as base } from '@playwright/test';
import ClientsPage from '../Pages/ClientsPage';
import CandidateUploadPage from '../Pages/CandidateUploadPage';
import CentersPage from '../Pages/CentersPage';
import ClientDashboardPage from '../Pages/ClientDashboardPage';
import AdminDashboardPage from '../Pages/AdminDashboardPage';
import ExamsPage from '../Pages/ExamsPage';
import ExamCentersPage from '../Pages/ExamCentersPage';
import ExamOperatorsPage from '../Pages/ExamOperatorsPage';
import ExamSettingsPage from '../Pages/ExamSettingsPage';
import CenterManagementPage from '../Pages/CenterManagementPage';
import LoginPage from '../Pages/PortalLoginPage';
import MockManagementPage from '../Pages/MockManagementPage';
import { testConfig } from '../config/test.config';
import { MockBackend } from './mockBackend';
import { isFresh, restoreSession, saveSession, type Session } from './session';

export type Portal = 'admin' | 'client';

export type ClientPortal = {
  loginPage: LoginPage;
  dashboard: ClientDashboardPage;
  centers: CentersPage;
  exams: ExamsPage;
  upload: CandidateUploadPage;
};

/** The admin pages that belong to one exam. */
export type ExamAdminPages = {
  centers: ExamCentersPage;
  centerManagement: CenterManagementPage;
  operators: ExamOperatorsPage;
  mock: MockManagementPage;
  settings: ExamSettingsPage;
  upload: CandidateUploadPage;
};

type CustomFixtures = {
  loginPage: LoginPage;
  dashboardPage: AdminDashboardPage;
  clientsPage: ClientsPage;
  examsPage: ExamsPage;
  examAdmin: ExamAdminPages;
  /** Requesting this fixture replaces Cognito and the admin API with an in-memory fake. */
  mockBackend: MockBackend;
  /** Signs in to a portal of the fake backend and opens its dashboard. */
  signInTo: (portal: Portal) => Promise<void>;
  /** The fake backend, already signed in as an admin. */
  signedInBackend: MockBackend;
  clientPortal: ClientPortal;
  /** The fake backend, already signed in to the client portal. */
  signedInClient: MockBackend;
};

type WorkerFixtures = {
  /** Sessions the login form has created in this worker, for later tests to reuse. */
  sessions: Partial<Record<Portal, Session>>;
};

export const test = base.extend<CustomFixtures, WorkerFixtures>({
  // eslint-disable-next-line no-empty-pattern
  sessions: [async ({}, use) => use({}), { scope: 'worker' }],
  loginPage: async ({ page }, use) => {
    const loginPage = new LoginPage(page);
    await loginPage.openApplication();
    await use(loginPage);
  },
  dashboardPage: async ({ page }, use) => use(new AdminDashboardPage(page)),
  clientsPage: async ({ page }, use) => use(new ClientsPage(page)),
  examsPage: async ({ page }, use) => use(new ExamsPage(page)),
  examAdmin: async ({ page }, use) => use({
    centers: new ExamCentersPage(page),
    centerManagement: new CenterManagementPage(page),
    operators: new ExamOperatorsPage(page),
    mock: new MockManagementPage(page),
    settings: new ExamSettingsPage(page),
    upload: new CandidateUploadPage(page),
  }),
  mockBackend: async ({ page }, use) => {
    const backend = new MockBackend();
    await backend.install(page);
    await use(backend);
    expect(backend.unhandled, 'requests the fake backend has no handler for').toEqual([]);
  },
  signInTo: async ({ page, mockBackend, sessions, dashboardPage, clientPortal }, use) => use(async (portal) => {
    const isAdmin = portal === 'admin';
    const { loginURL, dashboardURL } = isAdmin
      ? { loginURL: testConfig.app.baseURL, dashboardURL: testConfig.app.dashboardURL }
      : testConfig.client;
    const verifyDashboard = () => (isAdmin ? dashboardPage.verifyDashboardPage() : clientPortal.dashboard.verify());
    if (!isAdmin) mockBackend.useClientPortal();

    const session = sessions[portal];
    if (isFresh(session)) {
      await restoreSession(page, session);
      await page.goto(dashboardURL);
      return verifyDashboard();
    }
    const loginPage = new LoginPage(page);
    await loginPage.openApplication(loginURL);
    await loginPage.signIn({ username: `${portal}@example.com`, password: 'Mock@1234' });
    await verifyDashboard();
    sessions[portal] = await saveSession(page);
  }),
  signedInBackend: async ({ mockBackend, signInTo }, use) => {
    await signInTo('admin');
    await use(mockBackend);
  },
  clientPortal: async ({ page }, use) => use({
    loginPage: new LoginPage(page),
    dashboard: new ClientDashboardPage(page),
    centers: new CentersPage(page),
    exams: new ExamsPage(page, testConfig.client.examsURL),
    upload: new CandidateUploadPage(page),
  }),
  signedInClient: async ({ mockBackend, signInTo }, use) => {
    await signInTo('client');
    await use(mockBackend);
  },
});

export { expect };
