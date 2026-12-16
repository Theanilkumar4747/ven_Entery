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
  const text = fs.readFileSync(file, 'utf8');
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
 * Rows with Run = N are skipped (column optional).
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
      shifts: shifts
        .filter((s) => s.ExamSrNo === r['Sr.No'])
        .map((s) => ({
          shiftDate: s.ShiftDate,
          shiftName: s.ShiftName,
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
