const fs = require('fs');
const path = require('path');
const { parse } = require('csv-parse/sync');
const { stringify } = require('csv-stringify/sync');

const TESTDATA_DIR = path.resolve(__dirname, '..', 'tests', 'Testdata');
const USER_CSV = path.join(TESTDATA_DIR, 'User_login.csv');
const EXAM_CSV = path.join(TESTDATA_DIR, 'Exam_data.csv');
const SHIFT_CSV = path.join(TESTDATA_DIR, 'Exam_shifts.csv');

/** Reads the CSV into an array of row objects. Headers and values are trimmed. */
function readCsv(file = USER_CSV) {
  const buf = fs.readFileSync(file);
  // Excel on Windows often saves CSV as ANSI (Windows-1252), not UTF-8: "·" then reads as "\uFFFD".
  // Fall back to latin1 (same bytes as Windows-1252 for these characters) when UTF-8 decoding fails.
  let text = buf.toString('utf8');
  if (text.includes('\uFFFD')) text = buf.toString('latin1');
  const rows = parse(text, {
    bom: true,
    columns: (header) => header.map((h) => h.trim()),
    skip_empty_lines: true,
    trim: true,
  });
  const headers = rows.length ? Object.keys(rows[0]) : [];
  return { headers, rows };
}

function writeCsv(headers, rows, file = USER_CSV) {
  const out = stringify(rows, { header: true, columns: headers });
  fs.writeFileSync(file, out, 'utf8');
}

/** Users for data-driven login tests (rows without an Email are skipped). */
function readUsers(file = USER_CSV) {
  return readCsv(file)
    .rows.filter((r) => r.Email)
    .map((r) => ({ srNo: r['Sr.No'], role: r.Role, email: r.Email, password: r.Password }));
}

/** First user in User_login.csv with the given role (case-insensitive). */
function userForRole(role, file = USER_CSV) {
  const user = readUsers(file).find((u) => u.role.toLowerCase() === role.toLowerCase());
  if (!user) throw new Error(`No "${role}" user in ${path.basename(file)}`);
  return user;
}

/**
 * Exams for data-driven create-exam tests, each with its shifts from Exam_shifts.csv.
 * Exam_shifts.csv: ExamSrNo, ShiftDate (date or ALL), ShiftTag, StartTime, EndTime.
 * Rows with Run = N are skipped (column optional).
 * Optional columns: CreateExam (Y/N), UploadClient, UploadExam, BusinessDate,
 * CandidateFile, PhotoFile (file names in tests/Testdata).
 */
function readExams(examFile = EXAM_CSV, shiftFile = SHIFT_CSV) {
  const shifts = fs.existsSync(shiftFile) ? readCsv(shiftFile).rows : [];
  return readCsv(examFile)
    .rows.filter((r) => r['Sr.No'] && !/^n/i.test(r.Run || 'Y'))
    .map((r) => ({
      srNo: r['Sr.No'],
      examBody: r.ExamBody,
      examName: r.ExamName,
      examCode: r.ExamCode,
      academicYear: r.AcademicYear,
      startDate: r.StartDate,
      endDate: r.EndDate,
      // Upload Data after the exam is created (leave CandidateFile empty to skip the upload)
      createExam: !/^n/i.test(r.CreateExam || 'Y'), // N = skip creating, only upload into UploadExam
      uploadClient: r.UploadClient, // Client to pick on Upload Data (empty = client of the exam created)
      uploadExam: r.UploadExam, // Exam name/code to pick on Upload Data (empty = the exam created)
      businessDate: r.BusinessDate,
      candidateFile: r.CandidateFile ? path.resolve(TESTDATA_DIR, r.CandidateFile) : '',
      photoFile: r.PhotoFile ? path.resolve(TESTDATA_DIR, r.PhotoFile) : '',
      shifts: shifts
        .filter((s) => s.ExamSrNo === r['Sr.No'])
        .map((s) => ({
          shiftDate: s.ShiftDate,
          shiftTag: s.ShiftTag || s.ShiftName, // ShiftName accepted for older CSVs
          startTime: s.StartTime,
          endTime: s.EndTime,
        })),
    }));
}

/**
 * Writes Status/Date for the given Sr.No values into any test-data CSV.
 * @param {Record<string, {status: string, date: string}>} updates keyed by Sr.No
 */
function updateStatus(updates, file = USER_CSV) {
  const { headers, rows } = readCsv(file);
  for (const col of ['Status', 'Date']) if (!headers.includes(col)) headers.push(col);
  for (const row of rows) {
    const u = updates[row['Sr.No']];
    if (u) {
      row.Status = u.status;
      row.Date = u.date;
    }
  }
  writeCsv(headers, rows, file);
}

/** Kept for backwards compatibility. */
const updateUserStatus = (updates, file = USER_CSV) => updateStatus(updates, file);

module.exports = {
  TESTDATA_DIR,
  USER_CSV,
  EXAM_CSV,
  SHIFT_CSV,
  readCsv,
  readUsers,
  userForRole,
  readExams,
  updateStatus,
  updateUserStatus,
};