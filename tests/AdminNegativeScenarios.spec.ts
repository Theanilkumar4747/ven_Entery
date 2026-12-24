import { testConfig } from '../config/test.config';
import { expect, test } from '../Helpers/fixtures';
import { buildClient, buildExam, dateFromToday, type ClientData, type ExamData } from '../Helpers/testData';
import type ExamsPage from '../Pages/ExamsPage';

const { app } = testConfig;

test.describe('Access control', () => {
  for (const url of [app.dashboardURL, app.clientsURL, app.examsURL, app.createExamURL]) {
    test(`redirects a signed-out visitor from ${new URL(url).pathname}`, async ({ page }) => {
      await page.goto(url);
      await expect(page).toHaveURL(`${app.origin}/login`);
    });
  }

  test('redirects a signed-out visitor from the Add Client form', async ({ page }) => {
    test.fail(true, 'Known app bug: the form stays open to signed-out visitors. Remove this line once it is fixed.');
    await page.goto(app.createClientURL);
    await expect(page).toHaveURL(`${app.origin}/login`);
  });

  test('refuses a user who is not in the admin group', async ({ mockBackend, loginPage }) => {
    mockBackend.groups = ['client'];
    await loginPage.signIn({ username: 'client@example.com', password: 'Mock@1234' });
    await expect(loginPage.page.getByText('You are not authorized to access the admin portal.')).toBeVisible();
    await expect(loginPage.page).toHaveURL(app.baseURL);
  });

  test('returns to the login page when the API rejects the session', async ({ signedInBackend, page }) => {
    signedInBackend.failNext('GET', '/clients', 401, 'Unauthorized');
    await page.goto(app.clientsURL);
    await expect(page).toHaveURL(`${app.origin}/login`);
  });
});

test.describe('Lists', () => {
  test('dashboard reports a failed load', async ({ signedInBackend, page }) => {
    signedInBackend.failNext('GET', '/dashboard', 500, 'Internal server error');
    await page.reload();
    await expect(page.getByText('Failed to load dashboard data.')).toBeVisible();
  });

  test('client list reports a failed load and recovers on retry', async ({ signedInBackend, clientsPage, page }) => {
    signedInBackend.failNext('GET', '/clients', 500, 'Internal server error');
    await clientsPage.open();
    await expect(page.getByText('Internal server error')).toBeVisible();
    await page.getByRole('button', { name: 'Retry Loading' }).click();
    await expect(clientsPage.row('seed1@example.com')).toBeVisible();
  });

  test('searches with no match show an empty state', async ({ signedInBackend, dashboardPage, clientsPage, examsPage, page }) => {
    test.slow(); // Loads three pages after signing in.
    expect(signedInBackend.clients).not.toHaveLength(0);
    await dashboardPage.searchBox.fill('no-such-record');
    await expect(page.getByText('No examinations found')).toBeVisible();
    await clientsPage.open();
    await clientsPage.searchBox.fill('no-such-record');
    await expect(page.getByText('No clients found')).toBeVisible();
    await examsPage.open();
    await examsPage.searchBox.fill('no-such-record');
    await expect(page.getByText('No exams found')).toBeVisible();
  });
});

test.describe('Create client', () => {
  test.beforeEach(async ({ signedInBackend, clientsPage }) => {
    expect(signedInBackend.calls).not.toContain('POST /clients');
    await clientsPage.open();
    await clientsPage.openCreateForm();
  });

  test('requires every field', async ({ mockBackend, clientsPage }) => {
    await clientsPage.submit();
    for (const field of ['Client name', 'Company name', 'Contact number', 'Aadhaar number', 'Email', 'Temporary password']) {
      await expect(clientsPage.fieldError(`${field} is required.`)).toBeVisible();
    }
    expect(mockBackend.calls).not.toContain('POST /clients');
  });

  const weakPassword = 'Password must be at least 8 characters long';
  const invalidEmail = 'Please enter a valid email address';
  const invalidValues: [title: string, field: keyof ClientData, value: string, message: string][] = [
    ['a blank client name', 'clientName', '   ', 'Client name is required.'],
    ['a 9-digit contact number', 'contactNumber', '987654321', 'Contact number must be exactly 10 digits.'],
    ['a contact number starting with 5', 'contactNumber', '5876543210', 'Contact number must start with 6, 7, 8 or 9.'],
    ['an 11-digit Aadhaar number', 'aadhaarNumber', '01234567890', 'Aadhaar number must be exactly 12 digits.'],
    ['an email without a domain', 'email', 'qa-client@', invalidEmail],
    ['an email containing braces', 'email', 'qa{client}@example.com', invalidEmail],
    ['a password under 8 characters', 'password', 'Qa1!abc', weakPassword],
    ['a password without uppercase', 'password', 'qa1!abcdef', weakPassword],
    ['a password without a digit', 'password', 'Qaa!abcdef', weakPassword],
    ['a password without a symbol', 'password', 'Qa1abcdefg', weakPassword],
  ];
  for (const [title, field, value, message] of invalidValues) {
    test(`rejects ${title}`, async ({ mockBackend, clientsPage }) => {
      await clientsPage.fillForm(buildClient({ [field]: value }));
      await clientsPage.submit();
      await expect(clientsPage.fieldError(message)).toBeVisible();
      await expect(clientsPage.page.getByText('Please correct the highlighted fields.')).toBeVisible();
      expect(mockBackend.calls).not.toContain('POST /clients');
    });
  }

  test('ignores letters typed into number fields', async ({ clientsPage }) => {
    await clientsPage.fields.contactNumber.pressSequentially('98ab76');
    await expect(clientsPage.fields.contactNumber).toHaveValue('9876');
    await clientsPage.fields.aadhaarNumber.pressSequentially('12cd34');
    await expect(clientsPage.fields.aadhaarNumber).toHaveValue('1234');
  });

  test('shows the server error for a duplicate email', async ({ mockBackend, clientsPage, page }) => {
    const count = mockBackend.clients.length;
    await clientsPage.fillForm(buildClient({ email: 'seed1@example.com' }));
    await clientsPage.submit();
    await expect(page.getByText('Client with this email already exists')).toBeVisible();
    await expect(clientsPage.formHeading).toBeVisible();
    expect(mockBackend.clients).toHaveLength(count);
  });

  test('discards the form on Back', async ({ mockBackend, clientsPage, page }) => {
    await clientsPage.fillForm(buildClient());
    await page.getByRole('button', { name: 'Back' }).click();
    await expect(clientsPage.heading).toBeVisible();
    expect(mockBackend.calls).not.toContain('POST /clients');
  });
});

test.describe('Create exam', () => {
  const createCall = 'POST /exam-creation/details';

  test.beforeEach(async ({ signedInBackend, examsPage }) => {
    expect(signedInBackend.calls).not.toContain(createCall);
    await examsPage.open();
    await examsPage.openCreateForm();
  });

  async function fillDetails(examsPage: ExamsPage, overrides: Partial<ExamData> = {}): Promise<ExamData> {
    const exam = buildExam(overrides);
    await examsPage.selectOption('Exam Body', 'Seed Company 1');
    await examsPage.fillDetails(exam);
    return exam;
  }

  test('requires every field', async ({ mockBackend, examsPage }) => {
    await examsPage.saveAndContinue();
    await expect(examsPage.error('This field is required')).toHaveCount(7);
    expect(mockBackend.calls).not.toContain(createCall);
  });

  const invalidDetails: [title: string, overrides: Partial<ExamData>, message: string][] = [
    ['a 2-character exam name', { examName: 'QA' }, 'Exam name must be at least 3 characters'],
    ['a 1-character exam code', { examCode: 'Q' }, 'Exam code must be at least 2 characters'],
    ['an end date before the start date', { startDate: dateFromToday(10), endDate: dateFromToday(9) }, 'End date cannot be before start date'],
    ['dates in the past', { startDate: dateFromToday(-2), endDate: dateFromToday(-1) }, 'End date cannot be in the past'],
    ['a date that does not exist', { startDate: '31/02/2099', endDate: '01/03/2099' }, 'This field is required'],
  ];
  for (const [title, overrides, message] of invalidDetails) {
    test(`rejects ${title}`, async ({ mockBackend, examsPage }) => {
      await fillDetails(examsPage, { academicYear: buildExam().academicYear, ...overrides });
      await examsPage.saveAndContinue();
      await expect(examsPage.error(message)).toBeVisible();
      await expect(examsPage.scheduleHeading).toBeHidden();
      expect(mockBackend.calls).not.toContain(createCall);
    });
  }

  test('limits the exam code to 20 characters', async ({ examsPage }) => {
    await examsPage.examCode.pressSequentially('X'.repeat(25));
    await expect(examsPage.examCode).toHaveValue('X'.repeat(20));
  });

  test('shows the server error on the field it belongs to', async ({ mockBackend, examsPage }) => {
    const reason = 'Exam code already exists';
    mockBackend.failNext('POST', '/exam-creation/details', 409, 'Validation failed', [
      { field: 'exam_code', code: 'DUPLICATE', reason },
    ]);
    await fillDetails(examsPage);
    await examsPage.saveAndContinue();
    await expect(examsPage.error(reason)).toBeVisible();
    await expect(examsPage.examCode).toHaveAttribute('aria-invalid', 'true');
    await expect(examsPage.scheduleHeading).toBeHidden();
  });

  test.describe('schedule', () => {
    let exam: ExamData;

    test.beforeEach(async ({ examsPage }) => {
      exam = await fillDetails(examsPage, { startDate: dateFromToday(10), endDate: dateFromToday(12) });
      await examsPage.saveAndContinue();
      await expect(examsPage.scheduleHeading).toBeVisible();
    });

    test.afterEach(async ({ mockBackend, examsPage }) => {
      await expect(examsPage.reviewHeading).toBeHidden();
      expect(mockBackend.exams[0].schedule).toHaveLength(0);
    });

    test('requires an attendance start time', async ({ examsPage }) => {
      await examsPage.saveAndContinue();
      await expect(examsPage.error('This field is required')).toBeVisible();
    });

    test('rejects an attendance time after the shift starts', async ({ examsPage }) => {
      await examsPage.attendanceStart.fill('09:30');
      await examsPage.saveAndContinue();
      await expect(examsPage.error('Must not be after the start time')).toBeVisible();
    });

    test('rejects a shift that ends before it starts', async ({ examsPage }) => {
      await examsPage.shiftEnd.fill('08:00');
      await examsPage.saveAndContinue();
      await expect(examsPage.error('Must be after start')).toBeVisible();
    });

    test('rejects overlapping shifts', async ({ examsPage, page }) => {
      // A new shift defaults to the same hours as the first.
      await page.getByRole('button', { name: 'Add New Shift' }).click();
      await examsPage.saveAndContinue();
      await expect(examsPage.error('Overlaps with Morning Shift')).toBeVisible();
    });

    test('rejects the same date twice', async ({ examsPage, page }) => {
      await page.getByRole('button', { name: 'Add Exam Date' }).click();
      await examsPage.scheduleDates.nth(1).fill(exam.startDate);
      await examsPage.saveAndContinue();
      await expect(examsPage.error('This date is already added')).toBeVisible();
    });

    test('warns about a date outside the exam period', async ({ examsPage, page }) => {
      await examsPage.scheduleDates.first().fill(dateFromToday(13));
      await examsPage.attendanceStart.fill('08:30');
      await examsPage.saveAndContinue();
      await expect(page.getByRole('heading', { name: 'Date Outside Exam Timeline' })).toBeVisible();
      await page.getByRole('button', { name: 'Got it' }).click();
    });
  });
});
