import { testConfig } from '../config/test.config';
import { buildCandidate, candidatePhotos, candidateSheet, file, type CandidateRow } from '../Helpers/candidateSheet';
import { expect, test } from '../Helpers/fixtures';

const { client } = testConfig;

test.describe('Client access control', () => {
  const protectedURLs = [client.dashboardURL, client.centersURL, client.centerDetailsURL, client.operatorsURL,
    client.examsURL, client.createExamURL, client.uploadURL];
  for (const url of protectedURLs) {
    test(`redirects a signed-out visitor from ${new URL(url).pathname}`, async ({ page }) => {
      await page.goto(url);
      await expect(page).toHaveURL(client.loginURL);
    });
  }

  test('rejects invalid credentials', async ({ clientPortal: { loginPage } }) => {
    await loginPage.openApplication(client.loginURL);
    await loginPage.signIn({ username: 'invalid-credentials@example.com', password: 'InvalidPassword123!' });
    await expect(loginPage.page.getByText('Incorrect username or password.')).toBeVisible();
    await expect(loginPage.page).toHaveURL(client.loginURL);
  });

  test('rejects a password that breaks the password rules', async ({ clientPortal: { loginPage } }) => {
    await loginPage.openApplication(client.loginURL);
    await loginPage.signIn({ username: 'client@example.com', password: 'weakpassword' });
    await expect(loginPage.page.getByText('Password must contain uppercase, lowercase, number & special symbol')).toBeVisible();
    await expect(loginPage.page).toHaveURL(client.loginURL);
  });

  test('refuses an admin user', async ({ mockBackend, clientPortal: { loginPage } }) => {
    mockBackend.groups = ['admin'];
    await loginPage.openApplication(client.loginURL);
    await loginPage.signIn({ username: 'admin@example.com', password: 'Mock@1234' });
    await expect(loginPage.page.getByText('You are not authorized to access the client portal.')).toBeVisible();
    await expect(loginPage.page).toHaveURL(client.loginURL);
  });

  test('returns to the login page when the API rejects the session', async ({ signedInClient, page }) => {
    signedInClient.failNext('GET', '/exams/1/centres', 401, 'Unauthorized');
    await page.goto(client.centersURL);
    await expect(page).toHaveURL(client.loginURL);
  });
});

test.describe('Client lists', () => {
  test('dashboard reports a failed load', async ({ signedInClient, page }) => {
    signedInClient.failNext('GET', '/exams/1/dashboard', 500, 'Internal server error');
    await page.reload();
    await expect(page.getByText('Error Loading Dashboard')).toBeVisible();
  });

  test('center list reports a failed load', async ({ signedInClient, clientPortal: { centers }, page }) => {
    signedInClient.failNext('GET', '/exams/1/centres', 500, 'Internal server error');
    await centers.open();
    await expect(page.getByText('Request failed with status code 500')).toBeVisible();
  });

  test('searches with no match show an empty state', async ({ signedInClient, clientPortal, page }) => {
    test.slow(); // Loads three pages after signing in.
    expect(signedInClient.exams).not.toHaveLength(0);
    await clientPortal.dashboard.searchBox.fill('no-such-record');
    await expect(page.getByText('No center statistics found.')).toBeVisible();
    await clientPortal.centers.open();
    await clientPortal.centers.searchBox.fill('no-such-record');
    await expect(page.getByText('No center records found.')).toBeVisible();
    await clientPortal.exams.open();
    await clientPortal.exams.searchBox.fill('no-such-record');
    await expect(page.getByText('No exams found')).toBeVisible();
  });
});

test.describe('Candidate upload', () => {
  test.beforeEach(async ({ signedInClient, clientPortal: { exams, upload } }) => {
    expect(signedInClient.exams).not.toHaveLength(0);
    await exams.open();
    await upload.openFromExamList();
  });

  test('rejects a sheet that is not an Excel file', async ({ clientPortal: { upload } }) => {
    await upload.addPhotos(candidatePhotos);
    await upload.addSheet(file('candidates.pdf', 'application/pdf'));
    await expect(upload.error('Please select a valid Excel file (.xls or .xlsx).')).toBeVisible();
  });

  test('requires photos before the sheet', async ({ clientPortal: { upload } }) => {
    await upload.addSheet(candidateSheet([buildCandidate()]));
    await expect(upload.error('Please select candidate photos & signatures')).toBeVisible();
    await expect(upload.mappingHeading).toBeHidden();
  });

  test('rejects an empty sheet', async ({ clientPortal: { upload } }) => {
    await upload.addPhotos(candidatePhotos);
    await upload.addSheet({ ...candidateSheet([]), buffer: Buffer.alloc(0) });
    await expect(upload.error('This file is empty.')).toBeVisible();
  });

  test('skips photos of an unsupported type', async ({ clientPortal: { upload } }) => {
    await upload.addPhotos([file('photo.gif', 'image/gif')]);
    await expect(upload.error('Only JPG, JPEG, PNG photos or a single ZIP are supported.')).toBeVisible();
  });

  test('refuses a ZIP together with single photos', async ({ clientPortal: { upload } }) => {
    await upload.addPhotos([...candidatePhotos, file('photos.zip', 'application/zip')]);
    await expect(upload.error('Choose either one photos ZIP or individual JPG/PNG photos, not both.')).toBeVisible();
  });

  test('blocks the review while a required column is not mapped', async ({ clientPortal: { upload } }) => {
    await upload.addPhotos(candidatePhotos);
    await upload.addSheet(candidateSheet([buildCandidate()], ['RollNum']));
    await expect(upload.mappingHeading).toBeVisible();
    await expect(upload.continueButton).toBeDisabled();
  });

  const invalidRows: [title: string, row: Partial<CandidateRow>][] = [
    ['a missing name', { Name: '' }],
    ['a malformed email', { EmailId: 'not-an-email' }],
    ['a 9-digit mobile number', { MobileNo: '987654321' }],
    ['a 4-digit center pincode', { CenterPincode: '2013' }],
  ];
  for (const [title, row] of invalidRows) {
    test(`does not import a candidate with ${title}`, async ({ clientPortal: { upload }, page }) => {
      await upload.goToReview(candidatePhotos, candidateSheet([buildCandidate(row)]));
      await expect(page.getByText('1 issue(s)')).toBeVisible();
      await expect(upload.importButton).toBeDisabled();
    });
  }

  test('flags a duplicate application number', async ({ clientPortal: { upload }, page }) => {
    await upload.goToReview(candidatePhotos, candidateSheet([buildCandidate(), buildCandidate({ RollNum: 'ROLL-2' })]));
    await expect(page.getByText('1 issue(s)')).toBeVisible();
    await expect(upload.importButton).toHaveText('Import Valid Only (1)');
  });

  test('warns about a photo that was not uploaded', async ({ clientPortal: { upload }, page }) => {
    await upload.goToReview(candidatePhotos, candidateSheet([buildCandidate({ Photo: 'missing.jpg' })]));
    await expect(page.getByText('1 row has a Photo file name that is not among the 2 selected photos.')).toBeVisible();
  });

  test('shows the server error when the import cannot start', async ({ mockBackend, clientPortal: { upload }, page }) => {
    mockBackend.failNext('POST', '/candidate-import/presign', 500, 'Upload service unavailable');
    await upload.goToReview(candidatePhotos, candidateSheet([buildCandidate()]));
    await upload.importButton.click();
    await expect(page.getByText('Upload service unavailable').first()).toBeVisible();
    expect(mockBackend.calls).not.toContain('PUT upload');
  });

  test('reports a candidate the server refuses', async ({ mockBackend, clientPortal: { upload }, page }) => {
    mockBackend.portalData.importError = 'Photo must reference ApplicationNo_p with an image extension';
    await upload.goToReview(candidatePhotos, candidateSheet([buildCandidate()]));
    expect((await upload.import()).counts.failed).toBe(1);
    await expect(page.getByText('Import failed')).toBeVisible();
  });

  test('upload history does not call a refused import completed', async ({ mockBackend, clientPortal: { upload }, page }) => {
    mockBackend.portalData.importError = 'Photo must reference ApplicationNo_p with an image extension';
    await upload.goToReview(candidatePhotos, candidateSheet([buildCandidate()]));
    await upload.import();
    await expect(page.getByText('Import failed')).toBeVisible();
    test.fail(true, 'Known app bug: the history shows "Completed" and 1 inserted. Remove this line once it is fixed.');
    await expect(page.getByRole('row').filter({ hasText: 'candidates.xls' })).not.toContainText(/completed/i, { timeout: 5000 });
  });
});
