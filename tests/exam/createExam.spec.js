const allure = require('allure-js-commons');
const { test, expect } = require('../../fixtures/baseTest');
const { readExams } = require('../../utils/csvHelper');
const { uniqueSuffix } = require('../../utils/dateHelper');

const exams = readExams();

/** Replaces {uid} in names/codes so each run (and each browser) creates a unique exam. */
const withUid = (value, uid) => String(value || '').replaceAll('{uid}', uid);

test.describe('Exam Management - Create Exam', () => {
  test.beforeEach(async ({ adminSession, createExamPage }) => {
    await allure.feature('Exam Management');
    await allure.parameter('ENV', process.env.ENV);
    await test.step('Open Create Exam', async () => {
      await createExamPage.open();
      await createExamPage.verifyLoaded();
    });
  });

  test('Create Exam page shows all Exam Details fields', async ({ createExamPage }) => {
    await allure.story('Exam Details - layout');
    const p = createExamPage;
    for (const [name, field] of Object.entries({
      'Exam Body': p.examBody,
      'Client ID': p.clientId,
      'Exam Name': p.examName,
      'Exam Code': p.examCode,
      'Academic Year': p.academicYear,
      'Start Date': p.startDate,
      'End Date': p.endDate,
    })) {
      await expect(field, `${name} field`).toBeVisible();
    }
    await expect(p.clientId, 'Client ID is auto-filled, not typed').not.toBeEditable();
    await p.verifyStepStatus('Date & Shifts', /Pending/i);
    await p.verifyStepStatus('Review & Launch', /Pending/i);
  });

  test('Save & Continue with empty form stays on Exam Details', async ({ page, createExamPage, dateShiftsPage }) => {
    await allure.story('Exam Details - validation');
    await createExamPage.saveContinueButton.click();
    await expect(page).toHaveURL(/create-exam/);
    await expect(createExamPage.heading).toBeVisible();
    await createExamPage.verifyStepStatus('Exam Details', /In Progress/i);
    await expect(dateShiftsPage.addShiftButton, 'did not move to Date & Shifts').toBeHidden();
  });

  test.describe('Create exam from CSV (Exam_data.csv + Exam_shifts.csv)', () => {
    // Each run creates real records - do it once (Chromium) unless asked for all browsers.
    test.skip(
      ({ browserName }) => browserName !== 'chromium' && !process.env.EXAM_ALL_BROWSERS,
      'Creates data - runs on Chromium only (set EXAM_ALL_BROWSERS=1 to run everywhere)',
    );

    for (const exam of exams) {
      test(
        `[${exam.srNo}] Create exam "${exam.examName}" with ${exam.shifts.length} shift(s)`,
        {
          annotation: [
            { type: 'srNo', description: exam.srNo },
            { type: 'dataFile', description: 'Exam_data.csv' },
          ],
        },
        async ({ createExamPage, dateShiftsPage, browserName }) => {
          test.setTimeout(120_000);

          const uid = `${uniqueSuffix()}${browserName[0].toUpperCase()}`;
          const data = { ...exam, examName: withUid(exam.examName, uid), examCode: withUid(exam.examCode, uid) };

          await allure.story('Create exam with shifts');
          await allure.parameter('Exam Name', data.examName);
          await allure.parameter('Exam Code', data.examCode);
          await allure.parameter('Shifts', String(data.shifts.length));

          // ---- Step 1: Exam Details ----
          const chosen = await test.step('Fill Exam Details', () => createExamPage.fillExamDetails(data));
          await allure.parameter('Exam Body', chosen.examBody);
          await allure.parameter('Client ID', chosen.clientId);
          await allure.parameter('Academic Year', chosen.academicYear);

          await test.step('Save & Continue to Date & Shifts', async () => {
            await createExamPage.saveAndContinue();
            await dateShiftsPage.verifyLoaded();
            await createExamPage.verifyStepStatus('Date & Shifts', /In Progress/i);
          });

          // ---- Step 2: Date & Shifts ----
          expect(data.shifts.length, `Exam_shifts.csv has rows for ExamSrNo ${exam.srNo}`).toBeGreaterThan(0);
          await test.step(`Add ${data.shifts.length} shift(s)`, () => dateShiftsPage.addShifts(data.shifts));

          await test.step('Save & Continue to Review & Launch', async () => {
            await dateShiftsPage.saveAndContinue();
            await createExamPage.verifyStepStatus('Review & Launch', /In Progress/i);
          });

          await test.step('Review shows the exam that was entered', async () => {
            await expect(createExamPage.page.getByText(data.examCode).first()).toBeVisible();
            await expect(createExamPage.page.getByText(data.examName).first()).toBeVisible();
          });
        },
      );
    }
  });
});
