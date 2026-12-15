const fs = require('fs');
const path = require('path');
const { parse } = require('csv-parse/sync');
const { stringify } = require('csv-stringify/sync');

const USER_CSV = path.resolve(__dirname, '..', 'tests', 'Testdata', 'User_login.csv');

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

/**
 * Writes Status/Date for the given Sr.No values.
 * @param {Record<string, {status: string, date: string}>} updates keyed by Sr.No
 */
function updateUserStatus(updates, file = USER_CSV) {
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

module.exports = { USER_CSV, readUsers, updateUserStatus };
