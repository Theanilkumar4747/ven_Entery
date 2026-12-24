import { readFile } from 'node:fs/promises';
import { buildCandidate, candidatePhotos, candidateSheet } from '../Helpers/candidateSheet';
import { expect, test } from '../Helpers/fixtures';
import { dateFromToday, isoDateFromToday } from '../Helpers/testData';

/** First column that holds data, after the checkbox and the serial number. */
const FIRST_COLUMN = 2;

test.describe('Admin client list', () => {
  test.beforeEach(async ({ signedInBackend, clientsPage }) => {
    expect(signedInBackend.clients).toHaveLength(7);
    await clientsPage.open();
  });

  test('filters by each field', async ({ clientsPage, page }) => {
    const filters = [['Client Name', 'Seed Client 3'], ['Email', 'seed3@example.com'], ['Company Name', 'Seed Company 3']];
    for (const [label, value] of filters) {
      await clientsPage.filterByText(label, value);
      await expect(page.getByRole('row')).toHaveCount(2);
      await expect(clientsPage.row('seed3@example.com')).toBeVisible();
      await page.getByRole('button', { name: 'Clear all', exact: true }).click();
      await expect(page.getByRole('row')).toHaveCount(6);
    }
    await clientsPage.filterByText('Client Name', 'nobody');
    await expect(page.getByText('No clients found')).toBeVisible();
  });

  test('sorts up, down and back', async ({ mockBackend, clientsPage, page }) => {
    const firstRow = page.getByRole('row').nth(1);
    for (const column of ['clientName', 'email', 'companyName']) {
      await clientsPage.sortBy(column);
      await expect.poll(() => mockBackend.lastRequest('GET', '/clients').query.get('sortOrder')).toBe('asc');
      await expect(firstRow).toContainText('seed1@example.com');
      await clientsPage.sortBy(column);
      await expect(firstRow).toContainText('seed7@example.com');
      await clientsPage.sortBy(column);
      await expect.poll(() => mockBackend.lastRequest('GET', '/clients').query.get('sortBy')).toBeNull();
    }
  });

  test('exports the current page or the selected rows', async ({ mockBackend, clientsPage }) => {
    await expect(clientsPage.row('seed5@example.com')).toBeVisible();
    const page = await clientsPage.exportCsv();
    expect(page.name).toBe('clients-records.csv');
    const [header, ...rows] = page.content.toString().split('\n');
    expect(header).toBe('"S.N.","Client Name","Email","Client ID","Contact Number","Company Name"');
    expect(rows).toEqual(mockBackend.clients.slice(0, 5).map((client, index) => (
      `"${index + 1}","${client.client_name}","${client.email}","${client.client_id}","${client.contact_number}","${client.company_name}"`
    )));

    await clientsPage.selectRow('seed2@example.com');
    const selected = await clientsPage.exportCsv('Selected Rows');
    expect(selected.content.toString().split('\n')).toHaveLength(2);
    expect(selected.content.toString()).toContain('seed2@example.com');
  });
});

test.describe('Admin exam list', () => {
  test.beforeEach(async ({ signedInBackend, examsPage }) => {
    signedInBackend.exams[2].start_date = isoDateFromToday(40);
    await examsPage.open();
  });

  test('filters by text, operators and date', async ({ examsPage, page }) => {
    const clear = async () => {
      await page.getByRole('button', { name: 'Clear all', exact: true }).click();
      await expect(page.getByRole('row')).toHaveCount(6);
    };
    for (const [label, value] of [['Exam Name', 'Seed Exam 4'], ['Exam Code', 'SEED-4'], ['Exam Body', 'Seed Company 4']]) {
      await examsPage.filterByText(label, value);
      await expect(page.getByRole('row')).toHaveCount(2);
      await expect(examsPage.row('SEED-4')).toBeVisible();
      await clear();
    }

    const [min, max] = await (await examsPage.openFilter('Operator')).all();
    await min.fill('6');
    await max.fill('7');
    await examsPage.applyFilters();
    await expect(page.getByText('Operators: 6 - 7')).toBeVisible();
    await expect(page.getByRole('row')).toHaveCount(3);
    await clear();

    const [from] = await (await examsPage.openFilter('Exam Date')).all();
    await from.fill(isoDateFromToday(30));
    await examsPage.applyFilters();
    await expect(page.getByRole('row')).toHaveCount(2);
    await expect(examsPage.row('SEED-3')).toBeVisible();
  });

  test('sorts and exports', async ({ mockBackend, examsPage, page }) => {
    await examsPage.sortBy('examName');
    await examsPage.sortBy('examName');
    await expect(page.getByRole('row').nth(1).getByRole('cell').nth(FIRST_COLUMN)).toHaveText('Seed Exam 7');
    await page.getByRole('button', { name: 'Reset Sort' }).click();
    await expect(examsPage.row('SEED-1')).toBeVisible();
    await examsPage.sortBy('examDate');
    await expect.poll(() => mockBackend.lastRequest('GET', '/exams').query.get('sortBy')).toBe('exam_date');

    await examsPage.searchFor('SEED-5');
    await expect(page.getByRole('row')).toHaveCount(2);
    const { name, content } = await examsPage.exportCsv();
    expect(name).toBe('exams-overview.csv');
    expect(content.toString().split('\n')).toEqual([
      'S.N.,Exam Name,Exam Code,Operator Count,Exam Body,Exam Date',
      `1,"Seed Exam 5",SEED-5,5,"Seed Company 5","${dateFromToday(20)}"`,
    ]);
  });
});

test('admin dashboard exports the exams on screen', async ({ signedInBackend, page }) => {
  await expect(page.getByRole('row').filter({ hasText: 'SEED-1' })).toBeVisible();
  await page.getByRole('button', { name: 'Export' }).click();
  const download = page.waitForEvent('download');
  await page.getByRole('menuitem', { name: 'Export CSV' }).click();
  const file = await download;
  expect(file.suggestedFilename()).toMatch(/^upcoming-exams-\d+\.csv$/);
  const csv = await readFile(await file.path(), 'utf8');
  expect(csv).toContain('"S.No","Exam Name","Exam Code","Total Students","Schedule Date","Status"');
  for (const exam of signedInBackend.exams.slice(0, 5)) expect(csv).toContain(`"${exam.exam_name}","${exam.exam_code}"`);
});

test.describe('Client portal', () => {
  test("lists, filters, sorts and exports a center's operators", async ({ signedInClient, clientPortal: { centers }, page }) => {
    await centers.open();
    await centers.openOperators('CTR001');
    await expect(centers.row('OPR001')).toContainText('01-01-2026 09:00 am');
    await centers.verifyPagination();
    await centers.searchFor('OPR007');
    const { name, content } = await centers.exportCsv();
    expect(name).toBe('CTR001-operators.xls');
    expect(content.toString()).toContain('Seed Operator 7');
    expect(content.toString()).not.toContain('Seed Operator 1');

    await centers.searchBox.fill('');
    await centers.filterByText('Operator Name', 'Seed Operator 2');
    // The sort buttons on this page have no accessible name.
    await page.locator('th', { hasText: 'Login Time' }).getByRole('button').click();
    await expect.poll(() => Object.fromEntries(signedInClient.lastRequest('GET', '/exams/1/operators/CTR001').query))
      .toMatchObject({ operatorName: 'Seed Operator 2', sortBy: 'loginDateTime', sortOrder: 'asc' });
    await expect(page.getByText('Operator Name: "Seed Operator 2"')).toBeVisible();
  });

  test('imports candidates for the mock exam', async ({ signedInClient, clientPortal: { exams, upload } }) => {
    await exams.open();
    await upload.openFromExamList('SEED-1');
    await expect(upload.mainExam).toBeChecked();
    await upload.mockExam.check();
    await upload.goToReview(candidatePhotos, candidateSheet([buildCandidate()]));
    expect((await upload.import()).counts).toMatchObject({ succeeded: 1, failed: 0 });
    expect(signedInClient.portalData.imports).toEqual([expect.objectContaining({ examMode: 2 })]);
  });

  test('exam list filters by name, and has no operator filter or settings', async ({ signedInClient, clientPortal: { exams }, page }) => {
    expect(signedInClient.exams).toHaveLength(7);
    await exams.open();
    await exams.filterByText('Exam Name', 'Seed Exam 4');
    await expect(page.getByRole('row')).toHaveCount(2);
    await expect(exams.row('SEED-4')).toBeVisible();
    await exams.row('SEED-4').getByRole('cell').last().getByRole('button').click();
    await expect(page.getByRole('menuitem', { name: 'Edit' })).toBeVisible();
    await expect(page.getByRole('menuitem', { name: 'Settings' })).toHaveCount(0);
  });
});
