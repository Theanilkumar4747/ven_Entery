# OMS Automation

Playwright + Page Object Model + Allure. Checks that the OMS portal opens, logs in with every user in
`tests/Testdata/User_login.csv` and verifies that the role's dashboard opens.

## Setup
```
npm install
npx playwright install
```
Set the URLs in `config/env/.env.dev`, `.env.stage`, `.env.prod` (`BASE_URL=`).

## Run
| Command | What it does |
|---|---|
| `npm run test:stage` | All tests on stage, 3 browsers (default ENV = stage) |
| `npm run test:dev` / `npm run test:prod` | Same against dev / prod |
| `npm run test:chromium` | Chromium only |
| `npm run test:headed` | Chromium, visible browser |
| `npm run test:exam` | Create Exam tests (login + Exam Details + Date & Shifts), Chromium |
| `npm run test:exam:headed` | Same, visible browser |
| `npm run allure:generate` | Builds `allure-report/<date_time>/` from the latest `allure-results/<date_time>/` |
| `npm run allure:open` | Opens the latest Allure report |

## Outputs
- `tests/Testdata/User_login.csv` - `Status` (`PASS` / `FAIL (browsers)`) and `Date` (run date-time) updated after each run. Close the file in Excel/LibreOffice before running.
- `screenshots/<YYYY-MM-DD>/<HH-mm-ss>_<test>_<browser>.png` - failed tests only.
- `allure-results/<YYYY-MM-DD_HH-mm-ss>/` and `allure-report/<YYYY-MM-DD_HH-mm-ss>/` - one per run.

## Structure
```
config/env/      .env.dev | .env.stage | .env.prod
config/roles.js  Role -> expected landing URL + texts
pages/           BasePage (form helpers), LoginPage, DashboardPage, CreateExamPage, DateShiftsPage
fixtures/        baseTest.js (page-object fixtures + failure screenshots)
reporters/       testDataStatusReporter.js (writes Status/Date to CSV)
utils/           csvHelper, dateHelper, envLoader
scripts/         allure.js (date-wise report generate/open)
tests/login/     appLaunch.spec.js, Login.spec.js
tests/exam/      createExam.spec.js
tests/Testdata/  User_login.csv, Exam_data.csv, Exam_shifts.csv
```

## Adding a role
1. Add a row to `tests/Testdata/User_login.csv`.
2. Add the role to `config/roles.js` with its landing `url` (RegExp) and `anyText` (texts expected on that page).

## Create Exam tests (`tests/exam/createExam.spec.js`)
Logs in as the **Admin** row of `User_login.csv`, opens `/admin/exam-management/create-exam` and:
1. Checks every Exam Details field is shown (Client ID read-only, steps 2-3 Pending).
2. Clicks Save & Continue on an empty form and checks it stays on Exam Details.
3. For every row in `Exam_data.csv`: fills Exam Details -> checks Client ID auto-fills -> Save & Continue ->
   adds that exam's shifts from `Exam_shifts.csv` -> Save & Continue -> checks Review & Launch shows the exam.
   Status/Date are written back to `Exam_data.csv`. These tests create real exams, so they run on Chromium only
   (set `EXAM_ALL_BROWSERS=1` to run on all browsers).

### Exam_data.csv
| Column | Notes |
|---|---|
| Sr.No | Key; links shifts via `ExamSrNo` |
| Run | `N` skips the row |
| ExamBody, AcademicYear | Option text to pick. **Leave empty to pick the first option.** |
| ExamName, ExamCode | `{uid}` is replaced with a run-unique suffix (DDHHmmss + browser letter) so reruns don't clash |
| StartDate, EndDate | `TODAY+N` (recommended, never goes stale), `DD/MM/YYYY` or `YYYY-MM-DD` |

### Exam_shifts.csv
One row per shift: `ExamSrNo, ShiftNo, ShiftDate, ShiftName, StartTime, EndTime`.
Dates as above; times as `09:00`, `14:30` or `02:30 PM`.

### If the Date & Shifts screen uses different wording
Edit only `LABELS` / `BUTTONS` at the top of `pages/DateShiftsPage.js` (each label lists accepted alternatives).
Fields are found by their visible label text, so markup changes rarely break them.
