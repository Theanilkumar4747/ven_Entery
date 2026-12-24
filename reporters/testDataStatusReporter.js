const { updateUserStatus } = require('../utils/csvHelper');
const { displayDateTime } = require('../utils/dateHelper');

/**
 * Writes the result of each data-driven login test back into test-data/User_login.csv.
 * Runs in the main runner process only, once at the end, so parallel workers / browsers
 * never write the file concurrently.
 *   Status = PASS                      -> passed on every browser that ran
 *            FAIL (firefox, webkit)    -> failed on the listed browsers
 *   Date   = run end date-time (DD-MM-YYYY HH:mm:ss)
 */
class TestDataStatusReporter {
  onBegin(config, suite) {
    this.suite = suite;
  }

  onEnd() {
    const bySrNo = {};
    for (const test of this.suite.allTests()) {
      const srNo = test.annotations.find((a) => a.type === 'srNo')?.description;
      if (!srNo || test.results.length === 0) continue; // not a data-driven test, or never ran

      const outcome = test.outcome();
      if (outcome === 'skipped') continue;
      const entry = (bySrNo[srNo] ||= { failed: [] });
      if (outcome === 'unexpected') entry.failed.push(test.parent.project()?.name || 'unknown');
    }

    const srNos = Object.keys(bySrNo);
    if (!srNos.length) return;

    const date = displayDateTime();
    const updates = {};
    for (const srNo of srNos) {
      const { failed } = bySrNo[srNo];
      updates[srNo] = { status: failed.length ? `FAIL (${failed.join(', ')})` : 'PASS', date };
    }

    try {
      updateUserStatus(updates);
      console.log(`\n[test-data] Status/Date updated for Sr.No ${srNos.join(', ')} in tests/Testdata/User_login.csv`);
    } catch (e) {
      console.warn(`\n[test-data] Could not update User_login.csv (is it open in Excel?): ${e.message}`);
    }
  }

  printsToStdio() {
    return false;
  }
}

module.exports = TestDataStatusReporter;
