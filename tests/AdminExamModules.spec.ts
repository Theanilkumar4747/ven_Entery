import { buildCandidate, candidatePhotos, candidateSheet, file } from '../Helpers/candidateSheet';
import { expect, test } from '../Helpers/fixtures';
import { dateFromToday, isoDateFromToday } from '../Helpers/testData';

const EXAM = 'SEED-1';
const excelFile = file('centers.xlsx', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');

test.beforeEach(async ({ signedInBackend, examsPage }) => {
  expect(signedInBackend.exams[0].exam_code).toBe(EXAM);
  await examsPage.open();
});

test.describe('Exam centers', () => {
  test.beforeEach(async ({ examAdmin }) => examAdmin.centers.openFromExamList(EXAM));

  test('lists, searches, filters and exports the centers', async ({ mockBackend, examAdmin: { centers }, page }) => {
    await centers.verifyPagination();
    await centers.searchFor('CTR007');
    const { name, content } = await centers.exportCsv();
    expect(name).toBe('exam-centers.csv');
    expect(content.toString()).toContain('1,"Seed Center 7",CTR007,"Noida",4,1,4,7');

    await centers.searchBox.fill('');
    const [min, max] = await (await centers.openFilter('Present')).all();
    await min.fill('2');
    await max.fill('6');
    await centers.applyFilters();
    await expect(page.getByText('Present: 2 - 6')).toBeVisible();
    await centers.sortBy('centerName');
    await expect.poll(() => Object.fromEntries(mockBackend.lastRequest('GET', '/exams/1/centres').query))
      .toMatchObject({ enrollmentsMin: '2', enrollmentsMax: '6', sortBy: 'centerName', sortOrder: 'asc' });
  });

  test('switches between the main and the mock exam', async ({ mockBackend, examAdmin: { centers } }) => {
    for (const [mode, sent] of [['Mock', '2'], ['Main', '1']] as const) {
      await centers.selectMode(mode);
      await expect.poll(() => mockBackend.lastRequest('GET', '/exams/1/centres').query.get('exam_mode')).toBe(sent);
      await expect(centers.row('CTR001')).toBeVisible();
    }
  });

  test('shows an empty state and a failed load', async ({ mockBackend, examAdmin: { centers }, page }) => {
    await centers.searchBox.fill('no-such-center');
    await expect(page.getByText('No centers found')).toBeVisible();
    mockBackend.failNext('GET', '/exams/1/centres', 500, 'Internal server error');
    await page.reload();
    await expect(page.getByText('Internal server error')).toBeVisible();
  });
});

test.describe('Center management', () => {
  test.beforeEach(async ({ examAdmin }) => examAdmin.centerManagement.openFromExamList(EXAM));

  test("changes a center's device and operator counts", async ({ mockBackend, examAdmin: { centerManagement: centers }, page }) => {
    await centers.verifyPagination();
    await centers.searchFor('CTR002');
    await centers.editCenter('CTR002');
    await centers.deviceCount.fill('12');
    await centers.operatorCount.fill('34');
    await centers.saveButton.click();
    await expect(page.getByText('Exam center counts updated successfully')).toBeVisible();
    expect(mockBackend.lastRequest('PATCH', '/exams/1/centers/2').body).toEqual({ device_count: 12, operator_count: 34 });
    await expect(centers.row('CTR002').getByRole('cell').nth(6)).toHaveText('34');
    await expect(centers.row('CTR002').getByRole('cell').nth(7)).toHaveText('12');
  });

  test('refuses counts below one and keeps the dialog open when saving fails', async ({ mockBackend, examAdmin: { centerManagement: centers }, page }) => {
    await centers.editCenter('CTR001');
    await expect(centers.saveButton).toBeDisabled();
    for (const value of ['0', '-1', '1.5', '']) {
      await centers.deviceCount.fill(value);
      await expect(page.getByText('Whole number, minimum 1.')).toBeVisible();
      await expect(centers.saveButton).toBeDisabled();
    }
    mockBackend.failNext('PATCH', '/exams/1/centers/1', 500, 'Could not update the center');
    await centers.deviceCount.fill('3');
    await centers.saveButton.click();
    await expect(page.getByText('Could not update the center')).toBeVisible();
    await expect(centers.editHeading).toBeVisible();
    expect(mockBackend.examAdmin.centers[0].device_count).toBe(2);
  });

  test('downloads and uploads the Excel file', async ({ mockBackend, examAdmin: { centerManagement: centers }, page }) => {
    const download = page.waitForEvent('download');
    await centers.downloadButton.click();
    expect((await download).suggestedFilename()).toBe('exam-centers.xlsx');

    await centers.uploadSheet(excelFile);
    await expect(page.getByRole('heading', { name: 'Import completed successfully' })).toBeVisible();
    await expect(page.getByText('Updated: 1')).toBeVisible();
    expect(mockBackend.calls).toContain('POST /center-credentials/import');
  });

  test('rejects a file that is not Excel', async ({ mockBackend, examAdmin: { centerManagement: centers }, page }) => {
    await centers.uploadSheet(file('centers.csv', 'text/csv'));
    await expect(page.getByText('Please select an Excel file (.xlsx or .xls).')).toBeVisible();
    expect(mockBackend.calls).not.toContain('POST /center-credentials/import');
  });

  test('lists the rows the server refuses', async ({ mockBackend, examAdmin: { centerManagement: centers }, page }) => {
    mockBackend.examAdmin.importErrors = [
      { row_number: 3, center_code: 'CTR009', status: 'FAILED', error: 'Password must contain a number' },
    ];
    await centers.uploadSheet(excelFile);
    await expect(page.getByRole('heading', { name: 'Import finished with errors' })).toBeVisible();
    await expect(page.getByRole('listitem').filter({ hasText: 'Row 3 · CTR009: Password must contain a number' })).toBeVisible();
  });
});

test.describe('Exam operators', () => {
  test.beforeEach(async ({ examAdmin }) => examAdmin.operators.openFromExamList(EXAM));

  test('lists, filters, sorts and exports the operators', async ({ examAdmin: { operators }, page }) => {
    await expect(page.getByText(/Showing\s*1-10\s*of\s*12/)).toBeVisible();
    await operators.sortBy('operatorCode');
    await operators.sortBy('operatorCode');
    await expect(page.getByRole('row').nth(1)).toContainText('OPR010');
    await operators.filterByText('Operator Code', 'OPR003');
    await expect(page.getByRole('row')).toHaveCount(2);
    const { name, content } = await operators.exportCsv();
    expect(name).toBe('operators-exam-1.csv');
    expect(content.toString().split('\n')).toEqual([
      'S.N.,Operator Code,Operator Name,Contact No,Aadhar No',
      '1,"OPR003","Seed Operator 3","9000000003","000000000003"',
    ]);
  });

  test('finds an operator who is on another page', async ({ examAdmin: { operators } }) => {
    test.fail(true, 'Known app bug: the search only looks at the ten operators on screen. Remove this line once it is fixed.');
    await operators.searchBox.fill('OPR012');
    await expect(operators.row('OPR012')).toBeVisible({ timeout: 5000 });
  });

  test("logs out an operator's device", async ({ mockBackend, examAdmin: { operators } }) => {
    await operators.logOutDevice('OPR002');
    await expect(operators.row('OPR002')).toContainText('Logged out');
    expect(mockBackend.lastRequest('POST', '/center-credentials/devices/logout').body).toEqual({ device_unique_id: 'DEVICE-2' });
    await expect(operators.row('OPR001')).toContainText('Logged in');
  });

  test('keeps the operator logged in when the logout fails', async ({ mockBackend, examAdmin: { operators }, page }) => {
    mockBackend.failNext('POST', '/center-credentials/devices/logout', 500, 'Device could not be logged out');
    await operators.logOutDevice('OPR002');
    await expect(page.getByText('Device could not be logged out')).toBeVisible();
    await expect(operators.logoutHeading).toBeVisible();
    await expect(operators.row('OPR002')).toContainText('Logged in');
  });

  test('approves an OTP bypass, but not without remarks', async ({ mockBackend, examAdmin: { operators }, page }) => {
    await operators.openTab('Bypass OTP');
    await operators.startApproval('Waiting Operator 1');
    await operators.confirmApproval('  ');
    await expect(page.getByText('Remarks are required.')).toBeVisible();
    expect(mockBackend.calls).not.toContain('POST /operators/direct-requests/force-verify');

    await operators.confirmApproval('Documents checked');
    await expect(operators.row('Waiting Operator 1')).toContainText('VERIFIED');
    await expect(operators.row('Waiting Operator 1').getByRole('button', { name: 'Approve' })).toBeDisabled();
    await expect(operators.row('Waiting Operator 2')).toContainText('PENDING');
    expect(mockBackend.lastRequest('POST', '/operators/direct-requests/force-verify').body)
      .toEqual({ otp_request_id: 1, remarks: 'Documents checked' });
  });

  test('rejects an OTP bypass', async ({ examAdmin: { operators }, page }) => {
    test.fail(true, 'Known app bug: Reject only says "Reject API is not connected yet." Remove this line once it is fixed.');
    const messages: string[] = [];
    page.on('dialog', async (dialog) => {
      messages.push(dialog.message());
      await dialog.accept();
    });
    await operators.openTab('Bypass OTP');
    await operators.row('Waiting Operator 1').getByRole('button', { name: 'Reject' }).click();
    expect(messages).toEqual([]);
  });

  test('logs out an unregistered user', async ({ examAdmin: { operators }, page }) => {
    await operators.openTab('Unregistered Logins');
    await operators.logOutDevice('GHOST01');
    await expect(page.getByText('No unregistered logged-in users')).toBeVisible();
  });

  test('shows a failed load and recovers on retry', async ({ mockBackend, examAdmin: { operators }, page }) => {
    mockBackend.failNext('GET', '/exams/1/operators', 500, 'Internal server error');
    await page.reload();
    await expect(page.getByText('Internal server error')).toBeVisible();
    await page.getByRole('button', { name: 'Retry Loading' }).click();
    await expect(operators.row('OPR001')).toBeVisible();
  });
});

test.describe('Mock management', () => {
  const shift = { name: 'Morning', start: '10:00', end: '11:00', earlyLogin: '15' };
  const saveCall = 'PUT /exams/1/mock/schedule';

  test.describe('exam with a mock', () => {
    test.beforeEach(async ({ examAdmin }) => examAdmin.mock.openFromExamList(EXAM));

    test('saves mock dates, both typed and suggested', async ({ mockBackend, examAdmin: { mock }, page }) => {
      await mock.addDateButton.click();
      await mock.date.fill(dateFromToday(10).replaceAll('/', '-'));
      await mock.fillShift(shift);
      const suggested = mockBackend.examAdmin.suggestedMockDate;
      await page.getByRole('button', { name: `+ ${suggested}` }).click();
      await mock.shiftName.nth(1).fill('Evening');
      await page.locator('input[type="time"]').nth(2).fill('17:00');
      await page.locator('input[type="time"]').nth(3).fill('18:00');
      await mock.saveButton.click();
      await expect(page.getByText('Mock schedule saved.')).toBeVisible();

      expect(mockBackend.lastRequest('PUT', '/exams/1/mock/schedule').body).toEqual({
        auto_map_exam_centers: true,
        mock_dates: [
          {
            mock_date: isoDateFromToday(10),
            shifts: [{ shift_number: 1, shift_name: 'Morning', start_time: '10:00:00', end_time: '11:00:00', early_login_minutes: 15 }],
          },
          {
            mock_date: suggested,
            shifts: [{ shift_number: 1, shift_name: 'Evening', start_time: '17:00:00', end_time: '18:00:00', early_login_minutes: 0 }],
          },
        ],
      });
      await page.reload();
      await expect(mock.shiftName).toHaveCount(2);
      await expect(mock.date.first()).toHaveValue(dateFromToday(10).replaceAll('/', '-'));
    });

    test('forces the mock exam on and returns to automatic', async ({ mockBackend, examAdmin: { mock }, page }) => {
      await mock.selectMode('Mock');
      await expect(page.getByText('Currently running: Mock')).toBeVisible();
      expect(mockBackend.examAdmin.activeMode).toBe('2');
      await mock.selectMode('Auto');
      await expect(page.getByText('Currently running: Main')).toBeVisible();
      expect(mockBackend.examAdmin.activeMode).toBe('AUTO');
    });

    test('requires a date', async ({ mockBackend, examAdmin: { mock } }) => {
      await mock.saveButton.click();
      await expect(mock.error('Add at least one mock date.')).toBeVisible();
      await mock.addDateButton.click();
      await mock.saveButton.click();
      for (const message of ['Mock date is required.', 'Shift name is required.', 'Start time is required.', 'End time is required.']) {
        await expect(mock.error(message)).toBeVisible();
      }
      expect(mockBackend.calls).not.toContain(saveCall);
    });

    const invalidShifts: [title: string, change: Partial<typeof shift>, message: string][] = [
      ['a shift that ends before it starts', { end: '09:00' }, 'End time must be after start time.'],
      ['an early login of more than a day', { earlyLogin: '1441' }, 'Early login must be 0–1440 minutes.'],
      ['a negative early login', { earlyLogin: '-1' }, 'Early login must be 0–1440 minutes.'],
    ];
    for (const [title, change, message] of invalidShifts) {
      test(`rejects ${title}`, async ({ mockBackend, examAdmin: { mock } }) => {
        await mock.addDateButton.click();
        await mock.date.fill(dateFromToday(10).replaceAll('/', '-'));
        await mock.fillShift({ ...shift, ...change });
        await mock.saveButton.click();
        await expect(mock.error(message)).toBeVisible();
        expect(mockBackend.calls).not.toContain(saveCall);
      });
    }

    test('rejects the same date twice', async ({ mockBackend, examAdmin: { mock } }) => {
      for (const index of [0, 1]) {
        await mock.addDateButton.click();
        await mock.date.nth(index).fill(dateFromToday(10).replaceAll('/', '-'));
      }
      await mock.saveButton.click();
      await expect(mock.error('is added twice.')).toBeVisible();
      expect(mockBackend.calls).not.toContain(saveCall);
    });
  });

  test('cannot be edited for an exam without a mock', async ({ mockBackend, examsPage, examAdmin: { mock }, page }) => {
    mockBackend.exams[0].exam_type = '1';
    await examsPage.open();
    await expect(examsPage.row(EXAM)).toBeVisible();
    await expect(examsPage.row(EXAM).getByRole('link', { name: 'Mock', exact: true })).toHaveCount(0);
    await page.goto(`${new URL(page.url()).origin}/admin/exam-management/mock-management?examId=1`);
    await expect(page.getByText('Mock is not enabled for this exam.')).toBeVisible();
    await expect(mock.addDateButton).toBeDisabled();
    await expect(mock.saveButton).toBeDisabled();
  });
});

test.describe('Exam settings', () => {
  test.beforeEach(async ({ examsPage, examAdmin }) => {
    await examsPage.chooseFromRowMenu(EXAM, 'Settings');
    await examAdmin.settings.verifyOpen();
  });

  test('saves only what was changed', async ({ mockBackend, examAdmin: { settings }, page }) => {
    await expect(settings.attendanceStart).toHaveValue('08:30');
    await expect(settings.saveButton).toBeDisabled();
    await settings.attendanceStart.fill('08:00');
    await settings.locationCheck.check();
    await settings.radius.fill('250');
    await settings.biometric.check();
    await settings.saveButton.click();
    await expect(page.getByText('Exam settings updated successfully')).toBeVisible();
    expect(mockBackend.lastRequest('PATCH', '/exams/1/settings').body).toEqual({
      early_login_minutes: 60, location_check_required: true, allowed_radius_meters: 250, biometric_required: true,
    });
    await page.reload();
    await expect(settings.attendanceStart).toHaveValue('08:00');
    await expect(settings.biometric).toBeChecked();
    await expect(settings.faceRecognition).not.toBeChecked();
  });

  test('refuses an attendance time after the exam starts, and a radius of zero', async ({ examAdmin: { settings }, page }) => {
    await settings.attendanceStart.fill('09:30');
    await expect(page.getByText('Must not be after the start time (09:00 AM).')).toBeVisible();
    await expect(settings.saveButton).toBeDisabled();
    await settings.resetButton.click();
    await expect(settings.attendanceStart).toHaveValue('08:30');

    await expect(settings.radius).toBeDisabled();
    await settings.locationCheck.check();
    await settings.radius.fill('0');
    await expect(settings.saveButton).toBeDisabled();
  });

  test('keeps the changes on screen when saving fails', async ({ mockBackend, examAdmin: { settings }, page }) => {
    mockBackend.failNext('PATCH', '/exams/1/settings', 500, 'Settings could not be saved');
    await settings.faceRecognition.check();
    await settings.saveButton.click();
    await expect(page.getByText('Settings could not be saved')).toBeVisible();
    await expect(settings.faceRecognition).toBeChecked();
    expect(mockBackend.examAdmin.settings.fr_required).toBe(false);
  });
});

test.describe('Admin candidate upload', () => {
  test('goes from the files to the review', async ({ mockBackend, examAdmin: { upload } }) => {
    await upload.openFromExamList(EXAM);
    await expect(upload.examSelect.locator('option:checked')).toContainText(EXAM);
    await upload.goToReview(candidatePhotos, candidateSheet([buildCandidate()]));
    await expect(upload.importButton).toBeEnabled();
    expect(mockBackend.calls.filter((call) => call.includes('candidate-import'))).toEqual([]);
  });
});
