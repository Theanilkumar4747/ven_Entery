const pad = (n) => String(n).padStart(2, '0');

/** 2026-12-08 */
function dateStamp(d = new Date()) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** 14-35-07 (safe for file names) */
function timeStamp(d = new Date()) {
  return `${pad(d.getHours())}-${pad(d.getMinutes())}-${pad(d.getSeconds())}`;
}

/** 2026-12-08_14-35-07 (folder name for a run) */
function runStamp(d = new Date()) {
  return `${dateStamp(d)}_${timeStamp(d)}`;
}

/** 08-12-2026 14:35:07 (human readable, written into the test-data CSV) */
function displayDateTime(d = new Date()) {
  return `${pad(d.getDate())}-${pad(d.getMonth() + 1)}-${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

/**
 * Turns a test-data date into a Date. Accepts:
 *   TODAY, TODAY+7, TODAY-1   (relative, so test data never goes stale)
 *   25/12/2026, 25-12-2026, 25/12/26  (DD/MM/YYYY or DD/MM/YY)
 *   2026-12-25                (ISO)
 */
function resolveDate(value, base = new Date()) {
  const v = String(value || '').trim().toUpperCase();
  let m;
  if ((m = v.match(/^TODAY\s*([+-]\s*\d+)?$/))) {
    const d = new Date(base.getFullYear(), base.getMonth(), base.getDate());
    d.setDate(d.getDate() + (m[1] ? Number(m[1].replace(/\s/g, '')) : 0));
    return d;
  }
  // DD/MM/YYYY or DD/MM/YY (Excel often saves CSV dates with a 2-digit year); / - or . as separator
  if ((m = v.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2}|\d{4})$/))) {
    const year = m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3]);
    const d = new Date(year, +m[2] - 1, +m[1]);
    if (d.getDate() !== +m[1] || d.getMonth() !== +m[2] - 1) throw new Error(`Invalid date "${value}" (expected DD/MM/YYYY)`);
    return d;
  }
  if ((m = v.match(/^(\d{4})-(\d{2})-(\d{2})$/))) return new Date(+m[1], +m[2] - 1, +m[3]);
  throw new Error(`Unrecognised date "${value}". Use TODAY+N, DD/MM/YYYY, DD/MM/YY or YYYY-MM-DD`);
}

/** 25/12/2026 - what the app's DD/MM/YYYY fields expect */
const toDDMMYYYY = (d) => `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`;

/** 2026-12-25 - what a native <input type="date"> expects */
const toISODate = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/**
 * Normalises a time to 24h HH:mm. Accepts "09:00", "9:00", "9:00 AM", "02:30 PM".
 * @returns {{ h24: string, h12: string }} h24 = "14:30", h12 = "02:30 PM"
 */
function parseTime(value) {
  const m = String(value || '').trim().match(/^(\d{1,2}):(\d{2})\s*([AaPp][Mm])?$/);
  if (!m) throw new Error(`Unrecognised time "${value}". Use HH:mm or hh:mm AM/PM`);
  let h = Number(m[1]);
  const min = m[2];
  if (m[3]) {
    const pm = m[3].toUpperCase() === 'PM';
    if (h === 12) h = pm ? 12 : 0;
    else if (pm) h += 12;
  }
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return { h24: `${pad(h)}:${min}`, h12: `${pad(h12)}:${min} ${h < 12 ? 'AM' : 'PM'}` };
}

/** Short unique suffix for exam names/codes so reruns don't clash: 15163207 (DDHHmmss) */
const uniqueSuffix = (d = new Date()) => `${pad(d.getDate())}${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;

module.exports = {
  dateStamp,
  timeStamp,
  runStamp,
  displayDateTime,
  resolveDate,
  toDDMMYYYY,
  toISODate,
  parseTime,
  uniqueSuffix,
};
