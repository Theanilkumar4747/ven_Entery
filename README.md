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
pages/           BasePage, LoginPage, DashboardPage
fixtures/        baseTest.js (page-object fixtures + failure screenshots)
reporters/       testDataStatusReporter.js (writes Status/Date to CSV)
utils/           csvHelper, dateHelper, envLoader
scripts/         allure.js (date-wise report generate/open)
tests/login/     appLaunch.spec.js, roleLogin.spec.js
tests/Testdata/  User_login.csv
```

## Adding a role
1. Add a row to `tests/Testdata/User_login.csv`.
2. Add the role to `config/roles.js` with its landing `url` (RegExp) and `anyText` (texts expected on that page).
