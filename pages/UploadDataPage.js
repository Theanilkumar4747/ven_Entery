const fs = require('fs');
const path = require('path');
const { expect } = require('@playwright/test');
const { BasePage, escapeRe } = require('./BasePage');

/**
 * Exam Management > Upload Data: /admin/exam-management/uploadData
 *  1. Import for: Client, Exam, Business date
 *  2. Candidate photos (optional, ZIP or images)
 *  3. Candidate file (CSV/TSV/XLS/XLSX) -> column mapping -> "Continue to review"
 *  4. Review -> "Import Valid Only (N)" (or "Import All" when every row is valid)
 */
/**
 * Text for tolerant matching: lower case, every run of non letters/digits -> one space.
 * "VTL_TEAM · venTeam", "VTL_TEAM - venTeam" and "vtl team venteam" all become "vtl team venteam",
 * and a character that got garbled in the CSV ("VTL_TEAM \uFFFD venTeam") still matches.
 */
const loose = (t) =>
  String(t || '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();

/**
 * Best option for any of the wanted values. Tiers (first tier with a hit wins):
 *   1. option contains the value exactly (case-sensitive)  2. loose-equal  3. loose-contains
 * Within a tier the first option is taken unless lastWins (newest exam at the end).
 */
function pickOption(texts, wanted, { lastWins = false } = {}) {
  const list = texts
    .map((raw) => ({ raw: raw.replace(/\s+/g, ' ').trim() }))
    .map((o) => ({ ...o, l: loose(o.raw) }))
    .filter((o) => o.l && !/^select\b/.test(o.l));
  const pick = (arr) => (arr.length ? arr[lastWins ? arr.length - 1 : 0].raw : null);
  for (const w of wanted.filter(Boolean).map(String)) {
    const lw = loose(w);
    const hit =
      pick(list.filter((o) => o.raw.includes(w.trim()))) ||
      (lw && pick(list.filter((o) => o.l === lw))) ||
      (lw && pick(list.filter((o) => o.l.includes(lw))));
    if (hit) return hit;
  }
  return null;
}

class UploadDataPage extends BasePage {
  static PATH = '/admin/exam-management/uploadData';

  /** @param {import('@playwright/test').Page} page */
  constructor(page) {
    super(page);
    this.heading = page.getByText(/^\s*Upload candidate file\s*$/i).first();
    // Client / Exam are <select>s with "— Select client —" / "— Select exam —" placeholders: find them by that
    // option (most reliable), then by accessible name, then by the label text.
    this.client = this.selectWithPlaceholder(/select\s+client/i, /^\s*Client\b/i, 'Client');
    this.exam = this.selectWithPlaceholder(/select\s+exam/i, /^\s*Exam\b/i, 'Exam');
    this.businessDate = page
      .getByLabel(/Business date/i)
      .or(this.field('Business date'))
      .or(page.locator('input[type="date"]'))
      .filter({ visible: true })
      .first();

    this.photosSection = page
      .getByText(/^\s*Candidate photos/i)
      .first()
      .locator('xpath=ancestor::*[.//input[@type="file"] or .//*[contains(normalize-space(),"browse")]][1]');
    this.candidateSection = page
      .getByText(/Drop a candidate file/i)
      .first()
      .locator('xpath=ancestor::*[.//input[@type="file"] or .//*[contains(normalize-space(),"browse")]][1]');

    this.continueToReviewButton = page.getByRole('button', { name: /Continue to review/i });
    this.importButton = page.getByRole('button', { name: /Import\s+(Valid\s+Only|All)/i });
    this.invalidRowsCsvButton = page.getByRole('button', { name: /Invalid rows\s*\(CSV\)/i });
    this.uploadHistory = page.getByText(/^\s*Upload history\s*$/i).first().locator('xpath=ancestor::*[.//table or .//*[@role="table"]][1]');
    this.refreshHistoryButton = page.getByRole('button', { name: /^\s*Refresh\s*$/i });
  }

  /** Visible <select> that has a placeholder option like "— Select client —" (falls back to label lookups). */
  selectWithPlaceholder(placeholder, accessibleName, label) {
    const byOption = this.page.locator('select').filter({ has: this.page.locator('option', { hasText: placeholder }) });
    const byName = this.page.getByRole('combobox', { name: accessibleName });
    return byOption.or(byName).or(this.dropdown(label)).filter({ visible: true }).first();
  }

  async open() {
    await this.navigate(UploadDataPage.PATH);
    await expect(this.heading).toBeVisible();
  }

  /**
   * Picks the first option whose text contains any of the candidates (case-insensitive).
   * Options can load late (Exam list loads after Client), so it polls.
   */
  async chooseOptionContaining(control, candidates, what, timeout = 30_000) {
    const wanted = candidates.filter(Boolean).map(String);
    if (!wanted.length) throw new Error(`No value to pick for ${what}`);
    await control.waitFor({ state: 'visible', timeout: 20_000 }).catch(async () => {
      const selects = await this.page.locator('select').evaluateAll((els) =>
        els.map((e) => `[${[...e.options].slice(0, 3).map((o) => o.text.trim()).join(' / ')}]`),
      );
      throw new Error(`${what} dropdown not found on ${this.page.url()}. Dropdowns on the page: ${selects.join(' ') || 'none'}`);
    });
    const tag = await control.evaluate((el) => el.tagName.toLowerCase());

    if (tag === 'select') {
      let label = null;
      await expect
        .poll(async () => (label = pickOption(await control.locator('option').allInnerTexts(), wanted)), {
          message: `${what} option matching [${wanted.join(' | ')}]`,
          timeout,
        })
        .not.toBeNull()
        .catch(async () => {
          const texts = (await control.locator('option').allInnerTexts()).map((t) => t.trim());
          throw new Error(`${what}: no option matches [${wanted.join(' | ')}]. Options: [${texts.join(' | ')}]`);
        });
      await control.selectOption({ label });
      return label;
    }

    // custom dropdown: reuse chooseOption with each candidate until one matches
    let lastErr;
    for (const v of wanted) {
      try {
        return await this.chooseOption(control, v);
      } catch (e) {
        lastErr = e;
        await this.page.keyboard.press('Escape').catch(() => {});
      }
    }
    throw new Error(`${what}: ${lastErr?.message}`);
  }

  /** Text of the selected option of a <select> (or the control's text for custom dropdowns). */
  async selectedText(control) {
    return control
      .evaluate((el) => (el.tagName === 'SELECT' ? el.options[el.selectedIndex]?.text : el.innerText || el.value) || '')
      .then((t) => t.replace(/\s+/g, ' ').trim());
  }

  /**
   * Best Exam option for the new exam (option texts normalised):
   *   1. contains the exam code (unique per run)   2. equals the exam name   3. contains the exam name
   * If several match (same name from older runs), the LAST one is taken - lists usually add new exams at the end.
   */
  static pickExamOption(texts, name, code) {
    return pickOption(texts, [code, name], { lastWins: true });
  }

  /** Current Exam option texts ([] for a custom dropdown). */
  async examOptions() {
    return this.exam.evaluate((el) => (el.tagName === 'SELECT' ? [...el.options].map((o) => o.text) : [])).catch(() => []);
  }

  /** Polls the Exam list for the new exam; returns the option text or null. */
  async findExamOption(name, code, timeout) {
    let found = null;
    await expect
      .poll(async () => (found = UploadDataPage.pickExamOption(await this.examOptions(), name, code)), { timeout, intervals: [500, 1_000] })
      .not.toBeNull()
      .catch(() => {});
    return found;
  }

  /**
   * Selects the exam just created, searching the Exam list by its name/code.
   * Retries the usual reasons a new exam is missing from the list:
   *   - list loads after the Client is picked  -> wait
   *   - list is cached from page load           -> reload page, pick Client again
   *   - list only shows exams for Business date -> set Business date to the exam's start date
   * @returns {Promise<string>} the selected option text
   */
  async selectExam(opts) {
    const { examName: name, examCode: code } = opts;
    const tag = await this.exam.evaluate((el) => el.tagName.toLowerCase()).catch(() => 'select');

    if (tag !== 'select') {
      // custom / searchable dropdown: type the name to search, pick the match
      return this.chooseOptionContaining(this.exam, [code, name], 'Exam', 60_000);
    }

    const attempts = [
      { why: 'after picking Client', run: async () => {} },
      {
        why: 'after reloading the page',
        run: async () => {
          await this.open();
          if (opts.businessDate) await this.fillDate(this.businessDate, opts.businessDate);
          await this.chooseOptionContaining(this.client, opts.clientCandidates, 'Client');
        },
      },
    ];
    if (!opts.businessDate && opts.examStartDate) {
      attempts.push({
        why: `with Business date = exam start date`,
        run: async () => {
          await this.fillDate(this.businessDate, opts.examStartDate);
          await this.chooseOptionContaining(this.client, opts.clientCandidates, 'Client');
        },
      });
    }

    for (const attempt of attempts) {
      await attempt.run();
      const option = await this.findExamOption(name, code, 20_000);
      if (option) {
        await this.exam.selectOption({ label: option });
        await expect.poll(() => this.selectedText(this.exam), { message: 'Exam selected' }).toBe(option.replace(/\s+/g, ' ').trim());
        return option;
      }
      console.log(`[upload] exam "${name}" (${code}) not in the Exam list ${attempt.why} - retrying`);
    }

    const shown = (await this.examOptions()).map((t) => t.trim()).filter(Boolean);
    throw new Error(
      `Exam "${name}" / code "${code}" not found in the Exam list for client "${await this.selectedText(this.client)}".\n` +
        `Options: [${shown.join(' | ')}]\n` +
        'Check the client is the one the exam was created under (set UploadClient in Exam_data.csv if not).',
    );
  }

  /** Puts a file into a dropzone: uses its <input type=file> or, if none, the "browse" file chooser. */
  async setFile(section, filePath) {
    if (!fs.existsSync(filePath)) throw new Error(`Test file not found: ${filePath}`);
    const input = section.locator('input[type="file"]');
    if (await input.count()) {
      await input.first().setInputFiles(filePath);
      return;
    }
    const chooser = this.page.waitForEvent('filechooser');
    await section.getByText(/^\s*browse\s*$/i).first().click();
    await (await chooser).setFiles(filePath);
  }

  /**
   * Full upload: select client + exam (+ business date), add photos, add candidate file,
   * Continue to review, Import Valid Only. Returns counts for the report.
   * @param {{clientCandidates: string[], examName: string, examCode: string, examStartDate?: Date, businessDate?: Date,
   *          photoFile?: string, candidateFile: string, invalidRowsDir?: string}} opts
   */
  async uploadCandidates(opts, step = async (_t, fn) => fn()) {
    const result = {};

    await step('Select Client and Exam', async () => {
      if (opts.businessDate) await this.fillDate(this.businessDate, opts.businessDate);
      result.client = await this.chooseOptionContaining(this.client, opts.clientCandidates, 'Client');
      result.exam = await this.selectExam(opts);
      result.client = await this.selectedText(this.client);
    });

    if (opts.photoFile) {
      await step(`Add candidate photos: ${path.basename(opts.photoFile)}`, async () => {
        await this.setFile(this.photosSection, opts.photoFile);
        // The page may show the file name or a count ("240 photos") - check softly, don't block the upload.
        const shown = this.page.getByText(new RegExp(`${escapeRe(path.basename(opts.photoFile))}|\\d+\\s+(photos?|images?|files?)`, 'i')).first();
        await expect.soft(shown, 'photo file accepted (name or count shown)').toBeVisible({ timeout: 120_000 });
      });
    }

    await step(`Add candidate file: ${path.basename(opts.candidateFile)}`, async () => {
      await this.setFile(this.candidateSection, opts.candidateFile);
      await expect(this.continueToReviewButton, 'column mapping shown').toBeVisible({ timeout: 120_000 });
    });

    await step('Continue to review', async () => {
      await expect(this.continueToReviewButton).toBeEnabled();
      await this.continueToReviewButton.click();
      await expect(this.importButton, 'review shows the Import button').toBeVisible({ timeout: 120_000 });
    });

    const label = (await this.importButton.innerText()).replace(/\s+/g, ' ').trim();
    result.validRows = Number((label.match(/\((\d[\d,]*)\)/) || [])[1]?.replace(/,/g, '') ?? NaN);
    const summary = await this.page.getByText(/Showing\s+\d+\s+of\s+\d+\s+rows/i).first().innerText().catch(() => '');
    result.totalRows = Number((summary.match(/of\s+(\d+)/i) || [])[1] ?? NaN);

    // Keep the invalid rows (with reasons) as evidence before importing.
    if (opts.invalidRowsDir && (await this.invalidRowsCsvButton.isVisible().catch(() => false))) {
      const dl = this.page.waitForEvent('download', { timeout: 30_000 });
      await this.invalidRowsCsvButton.click();
      const download = await dl.catch(() => null);
      if (download) {
        fs.mkdirSync(opts.invalidRowsDir, { recursive: true });
        result.invalidRowsFile = path.join(opts.invalidRowsDir, download.suggestedFilename() || 'invalid_rows.csv');
        await download.saveAs(result.invalidRowsFile);
      }
    }

    await step(`Click "${label}"`, async () => {
      expect(result.validRows, `valid rows to import (button: "${label}")`).toBeGreaterThan(0);
      await expect(this.importButton).toBeEnabled();
      await this.importButton.click();
      const confirm = this.page.getByRole('dialog').getByRole('button', { name: /^(Yes|Confirm|OK|Import)\b/i });
      if (await confirm.first().isVisible({ timeout: 2_000 }).catch(() => false)) await confirm.first().click();
    });

    await step('Upload history shows the import', async () => {
      const file = path.basename(opts.candidateFile);
      const row = this.page.getByRole('row').filter({ hasText: file }).first();
      await expect
        .poll(
          async () => {
            if (await row.isVisible().catch(() => false)) return true;
            if (await this.refreshHistoryButton.isVisible().catch(() => false)) await this.refreshHistoryButton.click().catch(() => {});
            return false;
          },
          { message: `"${file}" in Upload history`, timeout: 180_000, intervals: [3_000] },
        )
        .toBe(true);
      result.historyRow = (await row.innerText()).replace(/\s+/g, ' ').trim();
      if (Number.isFinite(result.validRows)) {
        await expect.soft(row, `Upload history shows ${result.validRows} inserted`).toContainText(String(result.validRows));
      }
    });

    return result;
  }
}

module.exports = { UploadDataPage, pickOption, loose };