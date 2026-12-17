const allure = require('allure-js-commons');
const { test, expect } = require('../../fixtures/baseTest');
const { readExams } = require('../../utils/csvHelper');
const { uniqueSuffix, resolveDate } = require('../../utils/dateHelper');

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
    await expect(dateShiftsPage.examinationDateLabel, 'did not move to Date & Shifts').toHaveCount(0);
  });

  test.describe('Create exam from CSV (Exam_data.csv + Exam_shifts.csv)', () => {
    // Each run creates real records - do it once (Chromium) unless asked for all browsers.
    test.skip(
      ({ browserName }) => browserName !== 'chromium' && !process.env.EXAM_ALL_BROWSERS,
      'Creates data - runs on Chromium only (set EXAM_ALL_BROWSERS=1 to run everywhere)',
    );

    for (const exam of exams) {
      const title = exam.createExam
        ? `[${exam.srNo}] Create exam "${exam.examName}" with shifts on every date${exam.candidateFile ? ' + upload candidates' : ''}`
        : `[${exam.srNo}] Upload candidates to "${exam.uploadExam}" (client "${exam.uploadClient || exam.examBody}")`;

      test(
        title,
        {
          annotation: [
            { type: 'srNo', description: exam.srNo },
            { type: 'dataFile', description: 'Exam_data.csv' },
          ],
        },
        async ({ createExamPage, dateShiftsPage, reviewLaunchPage, uploadDataPage, browserName }, testInfo) => {
          test.setTimeout(exam.candidateFile ? 600_000 : 180_000);

          const uid = `${uniqueSuffix()}${browserName[0].toUpperCase()}`;
          const data = { ...exam, examName: withUid(exam.examName, uid), examCode: withUid(exam.examCode, uid) };
          let chosen = {};

          if (!exam.createExam) {
            expect(exam.uploadExam, `Exam_data.csv row ${exam.srNo}: CreateExam = N needs UploadExam`).toBeTruthy();
            expect(exam.candidateFile, `Exam_data.csv row ${exam.srNo}: CreateExam = N needs CandidateFile`).toBeTruthy();
          }

          if (exam.createExam) {
            await allure.story('Create exam with shifts');
            await allure.parameter('Exam Name', data.examName);
            await allure.parameter('Exam Code', data.examCode);

            // ---- Step 1: Exam Details ----
            chosen = await test.step('Fill Exam Details', () => createExamPage.fillExamDetails(data));
            await allure.parameter('Exam Body', chosen.examBody);
            await allure.parameter('Client ID', chosen.clientId);
            await allure.parameter('Academic Year', chosen.academicYear);

            await test.step('Save & Continue to Date & Shifts', async () => {
              await createExamPage.saveAndContinue();
              await dateShiftsPage.verifyLoaded();
              await createExamPage.verifyStepStatus('Exam Details', /Completed/i);
              await createExamPage.verifyStepStatus('Date & Shifts', /In Progress/i);
            });

            // ---- Step 2: Date & Shifts - every date card gets Shift Tag + Start/End time ----
            expect(data.shifts.length, `Exam_shifts.csv has rows for ExamSrNo ${exam.srNo}`).toBeGreaterThan(0);
            const filled = await test.step('Set shifts for every examination date', () =>
              dateShiftsPage.fillAllDates(data.shifts, resolveDate(data.startDate), resolveDate(data.endDate), (t, fn) =>
                test.step(t, fn),
              ),
            );
            await allure.parameter('Dates', filled.map((f) => `${f.date} (${f.shifts})`).join(', '));
            expect(filled.length, 'at least one examination date card').toBeGreaterThan(0);

            await test.step('Save & Continue to Review & Launch', async () => {
              await dateShiftsPage.saveAndContinue();
              await createExamPage.verifyStepStatus('Date & Shifts', /Completed/i);
              await createExamPage.verifyStepStatus('Review & Launch', /In Progress/i);
            });

            // ---- Step 3: Review & Launch - create the exam ----
            await test.step('Review shows the exam that was entered', async () => {
              await reviewLaunchPage.verifyShows(data.examCode);
              await reviewLaunchPage.verifyShows(data.examName);
            });
            await test.step('Create exam', () => reviewLaunchPage.createExam());
          }

          // ---- Step 4: Upload Data ----
          if (!exam.candidateFile) return; // CandidateFile empty in Exam_data.csv = no upload

          // Client / Exam come from Exam_data.csv when filled in (UploadClient / UploadExam);
          // otherwise the client and exam created above are used.
          const clientCandidates = exam.uploadClient
            ? [exam.uploadClient]
            : [chosen.clientId, chosen.examBody, exam.examBody].filter(Boolean);
          expect(clientCandidates.length, `Exam_data.csv row ${exam.srNo}: set UploadClient (or ExamBody)`).toBeGreaterThan(0);
          const target = exam.uploadExam
            ? { examName: exam.uploadExam, examCode: exam.uploadExam }
            : { examName: data.examName, examCode: data.examCode, examStartDate: resolveDate(data.startDate) };

          await allure.story(exam.createExam ? 'Create exam + upload candidates' : 'Upload candidates');
          await test.step('Open Upload Data', () => uploadDataPage.open());
          const up = await test.step(`Upload candidates into "${target.examName}"`, () =>
            uploadDataPage.uploadCandidates(
              {
                clientCandidates,
                ...target,
                businessDate: exam.businessDate ? resolveDate(exam.businessDate) : undefined,
                photoFile: exam.photoFile,
                candidateFile: exam.candidateFile,
                invalidRowsDir: testInfo.outputPath('invalid-rows'),
              },
              (t, fn) => test.step(t, fn),
            ),
          );
          await allure.parameter('Upload client', up.client);
          await allure.parameter('Upload exam', up.exam);
          await allure.parameter('Rows (valid / total)', `${up.validRows} / ${up.totalRows}`);
          if (up.invalidRowsFile) await testInfo.attach('invalid-rows', { path: up.invalidRowsFile, contentType: 'text/csv' });
          console.log(`[upload] client "${up.client}" | exam "${up.exam}": imported ${up.validRows} of ${up.totalRows} rows | history: ${up.historyRow}`);
        },
      );
    }
  });
});
