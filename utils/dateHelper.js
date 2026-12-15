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

module.exports = { dateStamp, timeStamp, runStamp, displayDateTime };
