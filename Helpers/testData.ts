import { randomBytes } from 'node:crypto';

export type ClientData = {
  clientName: string;
  companyName: string;
  contactNumber: string;
  aadhaarNumber: string;
  email: string;
  password: string;
};

export type ExamData = {
  examName: string;
  examCode: string;
  academicYear: string;
  /** DD/MM/YYYY, as typed into the form. */
  startDate: string;
  endDate: string;
};

const pad = (value: number) => String(value).padStart(2, '0');

/** A date relative to today, as DD/MM/YYYY. */
export function dateFromToday(days: number): string {
  const date = new Date();
  date.setDate(date.getDate() + days);
  return `${pad(date.getDate())}/${pad(date.getMonth() + 1)}/${date.getFullYear()}`;
}

/** The same, as YYYY-MM-DD. */
export const isoDateFromToday = (days: number) => dateFromToday(days).split('/').reverse().join('-');

/** Indian academic year (April to March) containing a DD/MM/YYYY date, e.g. 2026-27. */
export function academicYearOf(date: string): string {
  const [, month, year] = date.split('/').map(Number);
  const startYear = month >= 4 ? year : year - 1;
  return `${startYear}-${pad((startYear + 1) % 100)}`;
}

export function buildClient(overrides: Partial<ClientData> = {}): ClientData {
  const id = randomBytes(5).toString('hex');
  return {
    clientName: `QA Client ${id}`,
    companyName: `QA Company ${id}`,
    contactNumber: process.env.QA_CLIENT_CONTACT ?? '9999999999',
    // Issued Aadhaar numbers never start with 0, so this cannot belong to a real person.
    aadhaarNumber: process.env.QA_CLIENT_AADHAR ?? `0${String(Date.now()).slice(-11)}`,
    email: `qa-client-${id}@example.com`,
    // The form accepts at most 16 characters.
    password: `Qa1!${randomBytes(6).toString('hex')}`,
    ...overrides,
  };
}

export function buildExam(overrides: Partial<ExamData> = {}): ExamData {
  const startDate = process.env.QA_EXAM_START_DATE ?? dateFromToday(30);
  return {
    examName: process.env.QA_EXAM_NAME ?? 'QA Automation Exam',
    // The form accepts at most 20 characters.
    examCode: process.env.QA_EXAM_CODE ?? `QA-${randomBytes(5).toString('hex').toUpperCase()}`,
    academicYear: process.env.QA_ACADEMIC_YEAR ?? academicYearOf(startDate),
    startDate,
    endDate: process.env.QA_EXAM_END_DATE ?? startDate,
    ...overrides,
  };
}
