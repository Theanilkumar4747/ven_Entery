const { expect } = require('@playwright/test');
const { BasePage } = require('./BasePage');
const { resolveDate, toDDMMYYYY } = require('../utils/dateHelper');

/**
 * Step 2 of the Create Exam wizard: Date & Shifts.
 *
 * Every day from the exam's Start Date to End Date (step 1) gets an "Examination Date" card.
 * Cards the app already created are reused; a missing date is added with the "Add Date" button.
 * Each card has: date box, "Delete Date", "Configured Shifts" with "+ Add New Shift",
 * and one row per shift: SHIFT TAG (dropdown), START TIME, END TIME.
 *
 * Shifts per date come from Exam_shifts.csv: rows for that exact date, otherwise the ALL rows.
 * The card ends up with exactly that many shift rows (extra rows are deleted, missing ones added).
 */
const ADD_DATE_BUTTON = /^\s*\+?\s*Add\s+(New\s+)?(Exam(ination)?\s+)?Date\s*$/i;

class DateShiftsPage extends BasePage {
  /** @param {import('@playwright/test').Page} page */
  constructor(page) {
    super(page);
    this.examinationDateLabel = page.getByText(/^\s*Examination Date\s*\*?\s*$/i);
    this.deleteDateButtons = page.getByRole('button', { name: /Delete Date/i });
    this.saveContinueButton = page.getByRole('button', { name: /Save\s*&\s*Continue/i });
    this.previousStepButton = page.getByRole('button', { name: /Previous Step/i });
    this.addDateButton = page.getByRole('button', { name: ADD_DATE_BUTTON }).last();
  }

  async verifyLoaded() {
    await expect(this.examinationDateLabel.first(), 'Examination Date cards are shown').toBeVisible();
    await expect(this.saveContinueButton).toBeVisible();
  }

  /** Card i = nearest block around the i-th "Examination Date" label that also holds "Configured Shifts". */
  dateCard(i) {
    return this.examinationDateLabel
      .nth(i)
      .locator('xpath=ancestor::*[.//*[normalize-space()="Configured Shifts"]][1]');
  }

  async dateCardCount() {
    return this.examinationDateLabel.count();
  }

  /** DD/MM/YYYY shown in card i. */
  async cardDate(card) {
    return this.dateValue(this.field('Examination Date', 0, card));
  }

  /** Every day from start to end (inclusive) as DD/MM/YYYY. */
  static datesInRange(start, end) {
    const out = [];
    const d = new Date(start.getFullYear(), start.getMonth(), start.getDate());
    while (d <= end) {
      out.push(toDDMMYYYY(d));
      d.setDate(d.getDate() + 1);
    }
    return out;
  }

  /** The card showing this date, or null. */
  async findCard(ddmmyyyy) {
    const n = await this.dateCardCount();
    for (let i = 0; i < n; i++) {
      const card = this.dateCard(i);
      if ((await this.cardDate(card)) === ddmmyyyy) return card;
    }
    return null;
  }

  /** Card for a date: existing one, an empty card the app left, or a new one via "Add Date". */
  async cardFor(ddmmyyyy) {
    const existing = await this.findCard(ddmmyyyy);
    if (existing) return existing;

    // reuse a card whose date box is still empty
    const n = await this.dateCardCount();
    let card = null;
    for (let i = 0; i < n && !card; i++) {
      if (!(await this.cardDate(this.dateCard(i)))) card = this.dateCard(i);
    }
    if (!card) {
      if (!(await this.addDateButton.count())) {
        throw new Error(`No card for ${ddmmyyyy} and no "Add Date" button found - update ADD_DATE_BUTTON in pages/DateShiftsPage.js`);
      }
      await this.addDateButton.click();
      await expect.poll(() => this.dateCardCount(), { message: `new date card for ${ddmmyyyy}` }).toBeGreaterThan(n);
      card = this.dateCard(n);
    }
    await this.fillDate(this.field('Examination Date', 0, card), resolveDate(ddmmyyyy));
    return (await this.findCard(ddmmyyyy)) || card;
  }

  /** Removes shift rows from the end of a card until it has `count` rows (trash icon in each row). */
  async trimShiftRows(card, count) {
    for (let guard = 0; guard < 20 && (await this.shiftRowCount(card)) > count; guard++) {
      const before = await this.shiftRowCount(card);
      const lastRowTime = this.field('End Time', before - 1, card);
      const trash = lastRowTime.locator('xpath=following::button[1]');
      await trash.click();
      const confirm = this.page.getByRole('dialog').getByRole('button', { name: /^(Yes|Confirm|OK|Delete|Remove)\b/i });
      if (await confirm.first().isVisible({ timeout: 1_000 }).catch(() => false)) await confirm.first().click();
      await expect.poll(() => this.shiftRowCount(card), { message: 'extra shift row removed' }).toBeLessThan(before);
    }
  }

  /** Shift rows in a card are counted by their START TIME labels. */
  shiftRowCount(card) {
    return card.getByText(/^\s*Start Time\s*\*?\s*$/i).count();
  }

  /**
   * Shifts from Exam_shifts.csv that belong to a date:
   * rows whose ShiftDate is that date, otherwise rows with ShiftDate = ALL (or empty).
   */
  static shiftsForDate(shifts, ddmmyyyy) {
    const own = shifts.filter((s) => s.shiftDate && !/^all$/i.test(s.shiftDate) && toDDMMYYYY(resolveDate(s.shiftDate)) === ddmmyyyy);
    return own.length ? own : shifts.filter((s) => !s.shiftDate || /^all$/i.test(s.shiftDate));
  }

  /**
   * Adds shifts for every date from start to end (the exam range from step 1).
   * @param {Array} shifts  rows from Exam_shifts.csv for this exam
   * @param {Date} start    exam Start Date
   * @param {Date} end      exam End Date
   * @param {(title: string, fn: Function) => Promise<any>} step  test.step wrapper for the report
   * @returns {Promise<Array<{date: string, shifts: number}>>}
   */
  async fillAllDates(shifts, start, end, step = async (_t, fn) => fn()) {
    await this.verifyLoaded();
    const dates = DateShiftsPage.datesInRange(start, end);

    // Fail fast, before touching the form, if any date has no shifts in the CSV.
    const plan = dates.map((date) => ({ date, shifts: DateShiftsPage.shiftsForDate(shifts, date) }));
    const missing = plan.filter((p) => !p.shifts.length).map((p) => p.date);
    if (missing.length) {
      throw new Error(`Exam_shifts.csv has no shifts for ${missing.join(', ')}. Add rows with those ShiftDates, or ShiftDate = ALL.`);
    }

    for (const { date, shifts: mine } of plan) {
      await step(`${date}: ${mine.length} shift(s) - ${mine.map((s) => `${s.shiftTag} ${s.startTime}-${s.endTime}`).join(', ')}`, async () => {
        const card = await this.cardFor(date);
        await card.scrollIntoViewIfNeeded();

        for (let j = 0; j < mine.length; j++) {
          if ((await this.shiftRowCount(card)) <= j) {
            await card.getByRole('button', { name: /Add New Shift/i }).click();
            await expect.poll(() => this.shiftRowCount(card), { message: `shift row ${j + 1} appears for ${date}` }).toBeGreaterThan(j);
          }
          const s = mine[j];
          await this.chooseOption(this.dropdown('Shift Tag', j, card), s.shiftTag);
          await this.fillTime(this.field('Start Time', j, card), s.startTime);
          await this.fillTime(this.field('End Time', j, card), s.endTime);
        }
        await this.trimShiftRows(card, mine.length);
        await expect.poll(() => this.shiftRowCount(card), { message: `${date} has ${mine.length} shift(s)` }).toBe(mine.length);
      });
    }

    // Every date in the range has a card; report cards outside the range (not deleted automatically).
    const n = await this.dateCardCount();
    const extra = [];
    for (let i = 0; i < n; i++) {
      const d = await this.cardDate(this.dateCard(i));
      if (!dates.includes(d)) extra.push(d || '(empty)');
    }
    if (extra.length) throw new Error(`Date cards outside the exam range ${dates[0]} - ${dates.at(-1)}: ${extra.join(', ')}`);

    return plan.map((p) => ({ date: p.date, shifts: p.shifts.length }));
  }

  async saveAndContinue() {
    await expect(this.saveContinueButton).toBeEnabled();
    await this.saveContinueButton.click();
  }
}

module.exports = { DateShiftsPage };
