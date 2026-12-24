import { testConfig } from '../config/test.config';
import { expect, test as base, type Portal } from '../Helpers/fixtures';
import type { MockBackend } from '../Helpers/mockBackend';
import { dateFromToday, isoDateFromToday } from '../Helpers/testData';
import ExamsPage from '../Pages/ExamsPage';

// Seeded exams have one date, 20 days from now, with one shift.
const test = base.extend<{ portal: Portal; exams: ExamsPage; backend: MockBackend }>({
  portal: ['admin', { option: true }],
  // Not signedInBackend and signedInClient, because depending on both would sign in to both portals.
  backend: async ({ portal, mockBackend, signInTo }, use) => {
    await signInTo(portal);
    await use(mockBackend);
  },
  exams: async ({ page, portal, backend }, use) => {
    expect(backend.exams).toHaveLength(7);
    const exams = new ExamsPage(page, portal === 'admin' ? testConfig.app.examsURL : testConfig.client.examsURL);
    await exams.open();
    await use(exams);
  },
});

for (const portal of ['admin', 'client'] as const) {
  test.describe(`Editing an exam as ${portal}`, () => {
    test.use({ portal });

    test('changes the details, adds a date and a shift, and saves', async ({ backend, exams, page }) => {
      const [exam] = backend.exams;
      await exams.edit(exam);
      await exams.examName.fill('Renamed Exam');
      await exams.endDate.fill(dateFromToday(21));
      await exams.goToSchedule();
      expect(backend.lastRequest('PATCH', '/exam-creation/1/details').body)
        .toMatchObject({ exam_name: 'Renamed Exam', end_date: isoDateFromToday(21) });

      await expect(exams.attendanceStart).toHaveValue('08:30');
      await page.getByRole('button', { name: 'Add New Shift' }).click();
      const times = page.locator('input[type="time"]');
      await times.nth(3).fill('14:00');
      await times.nth(4).fill('17:00');
      await times.nth(5).fill('13:45');
      await page.getByRole('button', { name: 'Add Exam Date' }).click();
      await expect(exams.scheduleDates.nth(1)).toHaveValue(dateFromToday(21));
      await times.nth(8).fill('08:00');
      await exams.goToReview();
      await expect(page.getByText('2 Shifts Configured')).toBeVisible();
      await expect(page.getByText(`Examination Date: ${dateFromToday(21)}`)).toBeVisible();
      expect(backend.lastRequest('PUT', '/exam-creation/1/schedule').body).toEqual({
        exam_dates: [
          {
            exam_date: isoDateFromToday(20),
            shifts: [
              { shift_name: 'Morning Shift', start_time: '09:00:00', end_time: '12:00:00', early_login_minutes: 30 },
              { shift_name: 'Afternoon Shift', start_time: '14:00', end_time: '17:00', early_login_minutes: 15 },
            ],
          },
          {
            exam_date: isoDateFromToday(21),
            shifts: [{ shift_name: 'Morning Shift', start_time: '09:00', end_time: '12:00', early_login_minutes: 60 }],
          },
        ],
      });

      await exams.launch();
      await expect(exams.row(exam.exam_code)).toContainText('Renamed Exam');
    });

    test('deletes a saved shift and a saved date', async ({ backend, exams, page }) => {
      const [exam] = backend.exams;
      const [morning] = exam.schedule[0].shifts;
      exam.schedule[0].shifts.push({ ...morning, shift_id: 2, shift_name: 'Afternoon Shift', start_time: '14:00:00', end_time: '17:00:00' });
      exam.end_date = isoDateFromToday(21);
      exam.schedule.push({ exam_date: exam.end_date, shifts: [{ ...morning, shift_id: 3 }] });
      const deleteShift = page.getByRole('button', { name: 'Delete shift instance' });
      const deleteDate = page.getByRole('button', { name: 'Delete Date' });

      await exams.edit(exam);
      await exams.goToSchedule();
      await expect(deleteShift).toHaveCount(3);
      await deleteShift.nth(1).click();
      await exams.answerDelete('Delete Shift?', 'Cancel');
      await expect(deleteShift).toHaveCount(3);
      expect(backend.calls.filter((call) => call.startsWith('DELETE'))).toEqual([]);

      await deleteShift.nth(1).click();
      await exams.answerDelete('Delete Shift?', 'Delete');
      await expect(deleteShift).toHaveCount(2);
      await deleteDate.nth(1).click();
      await exams.answerDelete('Delete Exam Date?', 'Delete');
      await expect(exams.scheduleDates).toHaveCount(1);
      expect(backend.calls.filter((call) => call.startsWith('DELETE')))
        .toEqual(['DELETE /exam-creation/1/shifts/2', `DELETE /exam-creation/1/dates/${isoDateFromToday(21)}`]);

      // The last date and the last shift have to stay.
      await expect(deleteShift).toBeDisabled();
      await expect(deleteDate).toBeDisabled();
    });

    test('keeps a shift the server refuses to delete', async ({ backend, exams, page }) => {
      const [exam] = backend.exams;
      exam.schedule[0].shifts.push({ ...exam.schedule[0].shifts[0], shift_id: 2, shift_name: 'Evening Shift' });
      backend.failNext('DELETE', '/exam-creation/1/shifts/2', 409, 'Shift already has candidates');
      await exams.edit(exam);
      await exams.goToSchedule();
      await page.getByRole('button', { name: 'Delete shift instance' }).nth(1).click();
      await exams.answerDelete('Delete Shift?', 'Delete');
      await expect(exams.error('Shift already has candidates')).toBeVisible();
      await expect(page.getByRole('button', { name: 'Delete shift instance' })).toHaveCount(2);
    });

    test('returns from the review to each step, and saves a draft', async ({ backend, exams, page }) => {
      const [exam] = backend.exams;
      await exams.edit(exam);
      await exams.goToSchedule();
      await exams.goToReview();
      const editButtons = page.getByRole('button', { name: 'Edit', exact: true });
      await editButtons.nth(1).click();
      await expect(exams.scheduleDates).toHaveValue(dateFromToday(20));
      await expect(exams.attendanceStart).toHaveValue('08:30');
      await exams.goToReview();
      await editButtons.nth(0).click();
      await expect(exams.examName).toHaveValue(exam.exam_name);
      await exams.goToSchedule();
      await exams.goToReview();

      await page.getByRole('button', { name: 'Save as Draft' }).click();
      await expect(exams.heading).toBeVisible();
      await expect(exams.row(exam.exam_code)).toContainText('Draft');
      expect(backend.lastRequest('POST', '/exam-creation/1/submit').body).toEqual({ is_submit: false });
    });

    test('refuses to edit an exam whose date has passed', async ({ backend, exams, page }) => {
      const [exam] = backend.exams;
      Object.assign(exam, { start_date: isoDateFromToday(-3), end_date: isoDateFromToday(-2) });
      await exams.open();
      await exams.chooseFromRowMenu(exam.exam_code, 'Edit');
      await expect(page.getByText('This exam cannot be edited as its scheduled date has passed.')).toBeVisible();
      expect(backend.calls).not.toContain('POST /exam-creation/1/edit');
    });

    test('shows the reason when the server refuses to open an exam', async ({ backend, exams, page }) => {
      backend.failNext('POST', '/exam-creation/1/edit', 403, 'This exam is locked');
      await exams.chooseFromRowMenu('SEED-1', 'Edit');
      await expect(page.getByRole('alert').first()).toBeVisible();
      test.fail(true, 'Known app bug: it shows "Request failed with status code 403" instead of the reason. Remove this line once it is fixed.');
      await expect(exams.error('This exam is locked')).toBeVisible({ timeout: 5000 });
    });
  });
}

test('requires an exam mode', async ({ backend, exams, page }) => {
  test.fail(true, 'Known app bug: an exam can be saved with no mode ticked. Remove this line once it is fixed.');
  await exams.edit(backend.exams[0]);
  for (const mode of ['Main Exam', 'Mock Exam']) await page.getByRole('checkbox', { name: mode }).uncheck();
  await exams.saveAndContinue();
  await expect(exams.scheduleHeading.or(page.getByRole('alert').first())).toBeVisible();
  await expect(exams.scheduleHeading).toBeHidden({ timeout: 5000 });
});
