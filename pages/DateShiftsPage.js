const { expect } = require('@playwright/test');
const { BasePage } = require('./BasePage');
const { resolveDate } = require('../utils/dateHelper');

/**
 * Step 2 of the Create Exam wizard: Date & Shifts.
 *
 * NOTE: Labels/buttons below are taken from the wizard's naming style (step 1 screenshot).
 * If the real screen uses different wording, change only the LABELS / BUTTONS constants.
 */
const LABELS = {
  shiftDate: ['Shift Date', 'Exam Date', 'Date'],
  shiftName: ['Shift Name', 'Shift'],
  startTime: ['Start Time', 'From'],
  endTime: ['End Time', 'To'],
};
const BUTTONS = {
  addShift: /^\s*\+?\s*Add\s+(New\s+)?Shift\s*$/i,
  saveContinue: /Save\s*&\s*Continue/i,
};

class DateShiftsPage extends BasePage {
  /** @param {import('@playwright/test').Page} page */
  constructor(page) {
    super(page);
    this.sectionHeading = page.getByText(/^\s*Date\s*&\s*Shifts?\s*$/i).last();
    this.addShiftButton = page.getByRole('button', { name: BUTTONS.addShift });
    this.saveContinueButton = page.getByRole('button', { name: BUTTONS.saveContinue });
  }

  async verifyLoaded() {
    await expect(this.sectionHeading).toBeVisible();
    await expect(this.saveContinueButton).toBeVisible();
  }

  /** First label from the candidates that exists on the page. */
  async labelFor(key) {
    for (const label of LABELS[key]) {
      const control = this.field(label);
      if (await control.count()) return label;
    }
    throw new Error(
      `Date & Shifts: none of the labels [${LABELS[key].join(', ')}] found - update LABELS in pages/DateShiftsPage.js`,
    );
  }

  /** How many shift rows are currently on the form (counted by the Start Time label). */
  async shiftRowCount() {
    const label = await this.labelFor('startTime');
    return this.page.getByText(new RegExp(`^\\s*${label}\\s*\\*?\\s*$`, 'i')).count();
  }

  /**
   * Adds every shift for an exam. Row 1 uses the empty row the form usually shows;
   * "Add Shift" is clicked for each further row (and for row 1 if the form starts empty).
   */
  async addShifts(shifts) {
    let labels; // resolved once the first shift row is on screen

    for (let i = 0; i < shifts.length; i++) {
      const s = shifts[i];
      if ((await this.shiftRowCount().catch(() => 0)) <= i) {
        await this.addShiftButton.click();
        await expect.poll(() => this.shiftRowCount(), { message: 'new shift row appears' }).toBeGreaterThan(i);
      }
      labels ||= {
        shiftDate: await this.labelFor('shiftDate').catch(() => null),
        shiftName: await this.labelFor('shiftName').catch(() => null),
      };

      if (labels.shiftDate) await this.fillDate(this.field(labels.shiftDate, i), resolveDate(s.shiftDate));
      if (labels.shiftName && s.shiftName) {
        const ctl = this.field(labels.shiftName, i);
        const tag = await ctl.evaluate((el) => el.tagName.toLowerCase());
        const isDropdown = tag === 'select' || (await ctl.getAttribute('role')) === 'combobox';
        if (isDropdown) await this.chooseOption(ctl, s.shiftName);
        else await this.fillText(ctl, s.shiftName);
      }
      await this.fillTime(this.field(await this.labelFor('startTime'), i), s.startTime);
      await this.fillTime(this.field(await this.labelFor('endTime'), i), s.endTime);
    }
  }

  async saveAndContinue() {
    await expect(this.saveContinueButton).toBeEnabled();
    await this.saveContinueButton.click();
  }
}

module.exports = { DateShiftsPage, LABELS, BUTTONS };
