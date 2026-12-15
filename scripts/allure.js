/**
 * Date-wise Allure reports.
 *   node scripts/allure.js generate [RUN_TS]  -> allure-results/<RUN_TS>  =>  allure-report/<RUN_TS>
 *   node scripts/allure.js open [RUN_TS]      -> opens allure-report/<RUN_TS>
 * RUN_TS defaults to the newest folder.
 */
const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const root = path.resolve(__dirname, '..');
const [cmd = 'generate', tsArg] = process.argv.slice(2);

function latest(dir) {
  if (!fs.existsSync(dir)) return null;
  const runs = fs.readdirSync(dir).filter((d) => fs.statSync(path.join(dir, d)).isDirectory()).sort();
  return runs.at(-1) || null;
}

const baseDir = path.join(root, cmd === 'open' ? 'allure-report' : 'allure-results');
const ts = tsArg || latest(baseDir);
if (!ts) {
  console.error(`No runs found in ${path.relative(root, baseDir)}/. Run the tests first.`);
  process.exit(1);
}

const results = path.join('allure-results', ts);
const report = path.join('allure-report', ts);
const run = (c) => execSync(c, { cwd: root, stdio: 'inherit' });

if (cmd === 'generate') {
  run(`npx allure generate "${results}" -o "${report}" --name "OMS Automation - ${ts}"`);
  console.log(`\nAllure report: ${path.join(root, report, 'index.html')}`);
} else if (cmd === 'open') {
  run(`npx allure open "${report}"`);
} else {
  console.error(`Unknown command "${cmd}". Use generate | open`);
  process.exit(1);
}
