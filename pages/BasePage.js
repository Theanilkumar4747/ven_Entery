const { toDDMMYYYY, toISODate, parseTime, resolveDate } = require('../utils/dateHelper');

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Any control that can follow a label: input, select, textarea or a custom combobox. */
const CONTROL_XPATH =
  'xpath=following::*[self::input[not(@type="hidden")] or self::select or self::textarea or @role="combobox"][1]';

/**
 * Dropdown trigger that follows a label. Unlike CONTROL_XPATH it also accepts a plain <button> or a div
 * with aria-haspopup/role=button, so a custom "Select Exam Body" button isn't skipped in favour of
 * the next input on the form.
 */
const DROPDOWN_XPATH =
  'xpath=following::*[self::select or self::button or @role="combobox" or @role="button" or @aria-haspopup' +
  ' or self::input[not(@type="hidden")]][1]';

/** Everything that commonly renders as a dropdown option (Radix/shadcn, MUI, Headless UI, react-select, Ant, cmdk, plain lists). */
const OPTION_CSS = [
  '[role="option"]',
  '[role="menuitem"]',
  '[role="menuitemradio"]',
  '[role="listbox"] li',
  'li[data-value]',
  '[data-radix-collection-item]',
  '[cmdk-item]',
  '[id*="-option-"]',
  '.ant-select-item-option',
  '[class*="option" i]:not(option):not(select):not(:has([class*="option" i]))',
].join(', ');

class BasePage {
  /** @param {import('@playwright/test').Page} page */
  constructor(page) {
    this.page = page;
  }

  /** Navigates to a path relative to baseURL and returns the main response. */
  async navigate(path = '/adminlogin') {
    const response = await this.page.goto(path, { waitUntil: 'domcontentloaded' });
    await this.page.waitForLoadState('networkidle').catch(() => {});
    return response;
  }

  async title() {
    return this.page.title();
  }

  /**
   * Control that sits under a form label, e.g. field('Exam Body').
   * Works whether or not the <label> is linked with for=/id: it finds the label text
   * (case-insensitive, so CSS-uppercased "EXAM BODY *" still matches) and takes the next control.
   * @param {string} label
   * @param {number} nth which occurrence (for repeated rows such as shifts)
   * @param {import('@playwright/test').Locator} [scope]
   */
  field(label, nth = 0, scope = this.page) {
    const text = scope.getByText(new RegExp(`^\\s*${escapeRe(label)}\\s*\\*?\\s*$`, 'i'));
    return text.nth(nth).locator(CONTROL_XPATH);
  }

  /** Fills a text box, replacing any existing value. */
  async fillText(control, value) {
    await control.click();
    await control.fill(String(value));
  }

  /** Dropdown trigger under a form label, e.g. dropdown('Exam Body'). */
  dropdown(label, nth = 0, scope = this.page) {
    const text = scope.getByText(new RegExp(`^\\s*${escapeRe(label)}\\s*\\*?\\s*$`, 'i'));
    return text.nth(nth).locator(DROPDOWN_XPATH);
  }

  /** Short HTML of a control, for error messages. */
  async describe(control) {
    return control
      .evaluate((el) => el.outerHTML.replace(/\s+/g, ' ').slice(0, 300))
      .catch(() => '(control not found)');
  }

  /**
   * Picks an option in a native <select> or a custom dropdown.
   * Empty value = pick the first real option (useful when test data doesn't care which).
   * @returns {Promise<string>} the option text that was picked
   */
  async chooseOption(control, value) {
    await control.waitFor({ state: 'visible' });
    const tag = await control.evaluate((el) => el.tagName.toLowerCase());
    if (tag === 'select') {
      if (value) {
        await control.selectOption({ label: value }).catch(() => control.selectOption(value));
        return value;
      }
      const first = control.locator('option:not([disabled])').filter({ hasNotText: /^\s*select\b/i }).first();
      const label = (await first.innerText()).trim();
      await control.selectOption({ label });
      return label;
    }

    // Custom dropdown: click once, then wait for known option markup OR new text items that appeared.
    const known = this.page.locator(OPTION_CSS).filter({ visible: true });
    const revealed = this.page.locator('[data-pw-new-opt]').filter({ visible: true });
    const isPlaceholder = /^\s*(select\b|--|choose\b)/i;

    const waitForOptions = async () => {
      const end = Date.now() + 6_000;
      while (Date.now() < end) {
        if (await known.count()) return known;
        if (await this.markNewTextItems(0)) return revealed;
        await this.page.waitForTimeout(250);
      }
      return null;
    };

    await this.markVisibleElements();
    await control.click();
    let opts = await waitForOptions();

    // Searchable inputs (react-select, Autocomplete) may only open on typing / arrow key.
    if (!opts && tag === 'input') {
      await this.markVisibleElements();
      if (value) await control.pressSequentially(value, { delay: 30 });
      else await control.press('ArrowDown');
      opts = await waitForOptions();
    }
    if (!opts) {
      throw new Error(
        `Dropdown did not show any options after clicking.\nClicked control: ${await this.describe(control)}\n` +
          'Check error-context.md for the dropdown markup and add its option selector to OPTION_CSS in pages/BasePage.js.',
      );
    }

    const target = value
      ? opts.filter({ hasText: new RegExp(`^\\s*${escapeRe(value)}\\s*$`, 'i') }).first()
      : opts.filter({ hasNotText: isPlaceholder }).first();
    if (value && !(await target.count())) {
      const seen = (await opts.allInnerTexts()).map((t) => t.trim()).slice(0, 15);
      throw new Error(`Option "${value}" not found. Options shown: [${seen.join(' | ')}]`);
    }
    const label = (await target.innerText()).trim();
    await target.click();
    return label;
  }

  /** Tags every element visible right now, so markNewTextItems() can find what a click revealed. */
  async markVisibleElements() {
    await this.page.evaluate(() => {
      document.querySelectorAll('[data-pw-new-opt]').forEach((e) => e.removeAttribute('data-pw-new-opt'));
      document.querySelectorAll('body *').forEach((e) => {
        if (e.getClientRects().length) e.setAttribute('data-pw-seen', '');
        else e.removeAttribute('data-pw-seen');
      });
    });
  }

  /** Marks newly visible leaf elements with text as data-pw-new-opt. Polls up to 5 s. Returns how many. */
  async markNewTextItems(timeout = 5_000) {
    const end = Date.now() + timeout;
    do {
      const n = await this.page.evaluate(() => {
        const hasText = (e) => (e.innerText || '').trim().length > 0;
        let count = 0;
        document.querySelectorAll('body *:not([data-pw-seen])').forEach((e) => {
          if (['SCRIPT', 'STYLE', 'SVG', 'PATH'].includes(e.tagName.toUpperCase())) return;
          if (!e.getClientRects().length || !hasText(e)) return;
          if ([...e.children].some(hasText)) return; // keep leaves only
          e.setAttribute('data-pw-new-opt', '');
          count++;
        });
        return count;
      });
      if (n > 0) return n;
      if (Date.now() < end) await this.page.waitForTimeout(250);
    } while (Date.now() < end);
    return 0;
  }

  /** Value of a date box as DD/MM/YYYY ('' if empty or unreadable). */
  async dateValue(control) {
    const raw = (await control.inputValue().catch(() => '')).trim();
    if (!raw) return '';
    try {
      return toDDMMYYYY(resolveDate(raw));
    } catch {
      return raw;
    }
  }

  /**
   * Fills a date field (native type=date or a DD/MM/YYYY text/picker input) and checks the result.
   * Enter is NOT pressed: many pickers select their highlighted day on Enter (for End Date that is
   * usually the Start Date), which overwrote the typed date. Tab commits the typed value instead.
   * If the box still doesn't show the date, it retries with digits only (masked inputs) and
   * finally sets the value directly.
   */
  async fillDate(control, date) {
    const want = toDDMMYYYY(date);
    const type = (await control.getAttribute('type')) || 'text';

    const attempts =
      type === 'date'
        ? [async () => control.fill(toISODate(date))]
        : [
            async () => {
              await control.click();
              await control.selectText().catch(() => {});
              await control.press('Backspace');
              await control.pressSequentially(want, { delay: 30 });
            },
            async () => {
              await control.click();
              await control.selectText().catch(() => {});
              await control.press('Backspace');
              await control.pressSequentially(want.replace(/\D/g, ''), { delay: 30 }); // masked input
            },
            async () => {
              // last resort: React/Vue-safe direct value set + events
              await control.evaluate((el, v) => {
                const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
                setter.call(el, v);
                el.dispatchEvent(new Event('input', { bubbles: true }));
                el.dispatchEvent(new Event('change', { bubbles: true }));
                el.dispatchEvent(new Event('blur', { bubbles: true }));
              }, want);
            },
          ];

    let got = '';
    for (const attempt of attempts) {
      await attempt();
      await control.press('Tab').catch(() => {}); // commit without letting the picker choose a day
      await this.page.keyboard.press('Escape').catch(() => {}); // close any calendar that opened
      await this.page.waitForTimeout(300);
      got = await this.dateValue(control);
      if (got === want) return;
    }
    throw new Error(`Date field shows "${got}" but should be ${want}. Field: ${await this.describe(control)}`);
  }

  /**
   * Fills a time field. Native type=time takes 24h "HH:mm".
   * Text/picker inputs get 24h too, unless their placeholder or current value shows AM/PM.
   */
  async fillTime(control, value) {
    const { h24, h12 } = parseTime(value);
    const type = (await control.getAttribute('type')) || 'text';
    if (type === 'time') {
      await control.fill(h24);
      return;
    }
    const hint = `${(await control.getAttribute('placeholder')) || ''} ${await control.inputValue().catch(() => '')}`;
    const text = /\b(am|pm)\b|hh:mm\s*a/i.test(hint) ? h12 : h24;
    await control.click();
    await control.fill('');
    await control.pressSequentially(text, { delay: 20 });
    await this.page.keyboard.press('Escape').catch(() => {});
  }
}

module.exports = { BasePage, escapeRe };
