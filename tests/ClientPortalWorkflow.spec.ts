import { readFile } from 'node:fs/promises';
import path from 'node:path';
import type { Page } from '@playwright/test';
import { getClientCredentials, testConfig, type Credentials } from '../config/test.config';
import { buildCandidate, candidatePhotos, candidateSheet } from '../Helpers/candidateSheet';
import { expect, test, type ClientPortal } from '../Helpers/fixtures';
import { buildExam } from '../Helpers/testData';

const { client } = testConfig;
const QA_EXAM_NAME = 'QA Automation Exam (delete me)';

/** Visits every client module without saving anything, so it is safe against real data. */
async function browseAllModules(portal: ClientPortal, credentials: Credentials): Promise<void> {
  const { loginPage, dashboard, centers, exams, upload } = portal;
  const { page } = loginPage;

  await test.step('sign in and check the dashboard', async () => {
    await loginPage.openApplication(client.loginURL);
    await loginPage.signIn(credentials);
    await dashboard.verify();
    await dashboard.verifyViews();
    await dashboard.selectFirstShift();
  });

  await test.step('check the center records', async () => {
    await centers.openFromSidebar('Center Records');
    await expect(centers.heading).toBeVisible();
    await centers.verifyPagination();
    await centers.verifyExportMenu();
  });

  const centerCode = await centers.firstCenterCode();

  await test.step("check a center's candidates", async () => {
    await centers.searchFor(centerCode);
    await centers.openCandidates(centerCode);
    await centers.verifyPagination();
    await centers.verifyExportMenu();
    const rollNumber = await centers.openFirstCandidate();
    await page.reload();
    await centers.searchFor(rollNumber);
    await centers.backToCenters();
  });

  await test.step("check a center's operators", async () => {
    await centers.openOperators(centerCode);
    await expect(page.getByText('Total Devices')).toBeVisible();
    await centers.backToCenters();
  });

  await test.step('check the exam list', async () => {
    await exams.openFromSidebar('Exam Management');
    await expect(exams.heading).toBeVisible();
    await exams.verifyPagination();
    await exams.verifyExportMenu();
    const examCode = (await page.getByRole('row').nth(1).getByRole('cell').nth(3).innerText()).trim();
    await exams.searchFor(examCode);
  });

  await test.step('prepare a candidate upload, stopping before the import', async () => {
    await upload.openFromExamList();
    await upload.goToReview(candidatePhotos, candidateSheet([buildCandidate()]));
    await expect(upload.importButton).toBeEnabled();
  });
}

/** Lets through only the writes that create one exam, and those that name that exam or a reused QA exam. */
async function allowWritesToQaExamOnly(page: Page): Promise<{ blocked: string[]; allowExam(uploadLink: URL): void }> {
  const blocked: string[] = [];
  let examId: string | undefined;
  await page.route((url) => url.pathname.startsWith('/api/v1/'), async (route) => {
    const request = route.request();
    const method = request.method();
    const { pathname } = new URL(request.url());
    if (method === 'GET' || method === 'OPTIONS') return route.continue();

    if (method === 'POST' && pathname === '/api/v1/admin/exam-creation/details' && !examId) {
      const response = await route.fetch();
      examId = String((await response.json()).data?.exam_id ?? '') || undefined;
      return route.fulfill({ response });
    }
    const body = request.postDataJSON() ?? {};
    const isQaExam = examId !== undefined
      && (pathname.startsWith(`/api/v1/admin/exam-creation/${examId}/`) || String(body.examId) === examId);
    if (isQaExam) return route.continue();

    blocked.push(`${method} ${pathname}`);
    return route.abort();
  });
  return { blocked, allowExam: (uploadLink) => { examId = uploadLink.searchParams.get('examId') ?? undefined; } };
}

async function signOut({ exams }: ClientPortal): Promise<void> {
  await test.step('sign out and confirm the session has ended', async () => {
    await exams.signOut(client.loginURL);
    await exams.page.goto(client.centersURL);
    await expect(exams.page).toHaveURL(client.loginURL);
  });
}

test.describe('Client portal, end to end', () => {
  test('all modules, with a mocked backend', async ({ mockBackend, clientPortal }) => {
    test.setTimeout(300000);
    const { exams, upload } = clientPortal;
    const { page } = exams;
    const data = mockBackend.useClientPortal();
    await browseAllModules(clientPortal, { username: 'client@example.com', password: 'Mock@1234' });

    await test.step('import the candidates', async () => {
      const result = await upload.import();
      expect(result.counts).toMatchObject({ succeeded: 1, failed: 0 });
      await expect(page.getByRole('row').filter({ hasText: 'candidates.xls' })).toContainText(/completed/i);
      expect(data.imports).toHaveLength(1);
      expect(mockBackend.calls.filter((call) => call === 'PUT upload')).toHaveLength(2);
    });

    await test.step('create an exam', async () => {
      const exam = buildExam();
      const { company_name: examBody } = mockBackend.clients[0];
      await exams.open();
      await exams.create(exam, examBody);
      await exams.searchFor(exam.examCode);
    });

    await signOut(clientPortal);
  });

  test.describe('live', () => {
    const credentials = getClientCredentials();
    test.skip(!credentials, 'Set CLIENT_USERNAME and CLIENT_PASSWORD to run this against the real backend.');

    test('all modules, read-only, against the real backend @live', async ({ page, clientPortal }) => {
      test.setTimeout(300000);
      // Block anything that would change real data. Signing in goes to Cognito, not to this API.
      const blocked: string[] = [];
      await page.route((url) => url.pathname.startsWith('/api/v1/'), (route) => {
        const method = route.request().method();
        if (method === 'GET' || method === 'OPTIONS') return route.continue();
        blocked.push(`${method} ${route.request().url()}`);
        return route.abort();
      });
      await browseAllModules(clientPortal, credentials!);
      await signOut(clientPortal);
      expect(blocked).toEqual([]);
    });

    test('creates an exam and imports a candidate into it @live', async ({ page, clientPortal }) => {
      test.skip(process.env.LIVE_WRITES !== '1', 'Set LIVE_WRITES=1 to allow this. It leaves a real exam and candidate behind.');
      test.setTimeout(300000);
      const { loginPage, dashboard, exams, upload } = clientPortal;
      // LIVE_EXAM_CODE reuses an exam from an earlier run instead of leaving another one behind.
      const existingCode = process.env.LIVE_EXAM_CODE;
      const exam = buildExam({ examName: QA_EXAM_NAME, ...(existingCode && { examCode: existingCode }) });
      const guard = await allowWritesToQaExamOnly(page);

      await loginPage.openApplication(client.loginURL);
      await loginPage.signIn(credentials!);
      await dashboard.verify();

      await test.step('create an exam, or find the one to reuse', async () => {
        await exams.open();
        if (existingCode) {
          await exams.searchFor(existingCode);
          const cells = exams.row(existingCode).getByRole('cell');
          await expect(cells.nth(2), 'only exams made by this test may be reused').toHaveText(QA_EXAM_NAME);
          exam.startDate = (await cells.nth(5).innerText()).trim().slice(0, 10);
          guard.allowExam(new URL((await exams.row(existingCode).getByRole('link', { name: 'Upload' }).getAttribute('href'))!, client.examsURL));
          return;
        }
        const examBody = (await page.getByRole('row').nth(1).getByRole('cell').nth(4).innerText()).trim();
        await exams.create(exam, examBody);
        await exams.searchFor(exam.examCode);
      });

      await test.step('import one candidate into that exam', async () => {
        await upload.openFromExamList(exam.examCode);
        await expect(upload.examSelect.locator('option:checked')).toContainText(exam.examCode);
        const image = await readFile(path.join(__dirname, '..', 'test-data', 'product-image.png'));
        const applicationNo = `QA${Date.now()}`;
        const [photo, sign] = [`${applicationNo}_p.png`, `${applicationNo}_s.png`];
        const photos = [photo, sign].map((name) => ({ name, mimeType: 'image/png', buffer: image }));
        const candidate = buildCandidate({
          ApplicationNo: applicationNo,
          RollNum: applicationNo,
          Name: 'QA Automation Candidate',
          MobileNo: '',
          Photo: photo,
          Sign: sign,
          exam_date: exam.startDate.replaceAll('/', '-'),
        });
        await upload.goToReview(photos, candidateSheet([candidate]));
        // Not the upload history: it says "Completed" even when every candidate was refused.
        const result = await upload.import();
        expect(result.failedItems).toEqual([]);
        expect(result.counts).toMatchObject({ succeeded: 1, failed: 0 });
      });

      expect(guard.blocked).toEqual([]);
    });
  });
});
