/**
 * formFiller.js — Smart form field detection and filling.
 * Analyzes form fields by label, name, id, placeholder, and type
 * to determine what data to fill from the user's config.
 */

const fs = require("fs");
const path = require("path");

const configPath = path.join(__dirname, "../../../data/config.json");

// Field mapping: patterns → config paths
const FIELD_MAPPINGS = [
  // Identity
  {
    patterns: ["first.?name", "fname", "given.?name", "prenom"],
    path: "identity.firstName",
  },
  {
    patterns: ["last.?name", "lname", "surname", "family.?name", "nom"],
    path: "identity.lastName",
  },
  { patterns: ["middle.?name", "mname"], path: "identity.middleName" },
  {
    patterns: ["preferred.?name", "display.?name", "nickname"],
    path: "identity.preferredName",
  },
  { patterns: ["email", "e-mail", "email.?address"], path: "identity.email" },
  {
    patterns: ["phone", "tel", "mobile", "cell", "phone.?number"],
    path: "identity.phone",
  },
  {
    patterns: ["street", "address.?line.?1", "address1", "addr1"],
    path: "identity.street",
  },
  {
    patterns: ["apt", "unit", "suite", "address.?line.?2", "address2"],
    path: "identity.apt",
  },
  { patterns: ["city", "town", "municipality"], path: "identity.city" },
  { patterns: ["state", "province", "region"], path: "identity.state" },
  {
    patterns: ["zip", "postal", "postcode", "zip.?code"],
    path: "identity.zip",
  },
  { patterns: ["country"], path: "identity.country" },

  // Online
  { patterns: ["linkedin", "linked.?in"], path: "onlinePresence.linkedin" },
  { patterns: ["github", "git.?hub"], path: "onlinePresence.github" },
  {
    patterns: ["portfolio", "website", "personal.?site", "web.?url"],
    path: "onlinePresence.portfolio",
  },
  { patterns: ["twitter", "x.com"], path: "onlinePresence.twitter" },

  // Professional
  {
    patterns: ["current.?title", "job.?title", "position.?title"],
    path: "professional.currentTitle",
  },
  {
    patterns: ["current.?company", "current.?employer", "company.?name"],
    path: "professional.currentCompany",
  },
  {
    patterns: ["years?.?(?:of)?.?experience", "total.?experience"],
    path: "professional.yearsExp",
  },
  {
    patterns: ["salary", "expected.?salary", "desired.?salary", "compensation"],
    path: "professional.salaryDesired",
  },
  {
    patterns: ["start.?date", "available", "earliest.?start", "availability"],
    path: "professional.startDate",
  },
  { patterns: ["notice.?period"], path: "professional.noticePeriod" },

  // Legal
  {
    patterns: [
      "work.?auth",
      "authorized.?to.?work",
      "legally.?authorized",
      "eligible.?to.?work",
    ],
    path: "legal.workAuthorization",
  },
  {
    patterns: ["sponsor", "visa.?sponsor", "require.?sponsor"],
    path: "legal.sponsorship",
  },
  { patterns: ["visa.?type", "visa.?status"], path: "legal.visaType" },

  // EEO
  { patterns: ["gender", "sex"], path: "eeo.gender" },
  { patterns: ["race", "ethnicity", "racial"], path: "eeo.race" },
  { patterns: ["veteran", "military"], path: "eeo.veteran" },
  { patterns: ["disability", "disabled"], path: "eeo.disability" },

  // Application defaults
  {
    patterns: ["hear.?about", "how.?did.?you", "referral.?source", "source"],
    path: "applicationDefaults.hearAbout",
  },
];

class FormFiller {
  constructor(personalInfo, qaBank = []) {
    this.personalInfo = personalInfo || {};
    this.qaBank = qaBank;
    this.filledFields = [];
    this.unknownFields = [];
    this.missingTracker = null;
    this.currentJob = null;
  }

  /**
   * Set the missing question tracker reference
   */
  setMissingTracker(tracker) {
    this.missingTracker = tracker;
  }

  /**
   * Reset per-job state to avoid accumulation across applications
   */
  resetForNewJob(job) {
    this.filledFields = [];
    this.unknownFields = [];
    this.currentJob = job || null;
  }

  /**
   * Analyze and fill all visible form fields on the page
   */
  async fillForm(page, humanBehavior) {
    const fields = await this._detectFields(page);
    console.log(`[FORM] Detected ${fields.length} form fields`);

    for (const field of fields) {
      try {
        const value = this._findValue(field);
        if (value !== null && value !== undefined && value !== "") {
          await this._fillField(page, field, value, humanBehavior);
          this.filledFields.push({ ...field, value });
        } else {
          // Try Q&A bank
          const qaValue = this._checkQABank(field);
          if (qaValue) {
            await this._fillField(page, field, qaValue, humanBehavior);
            this.filledFields.push({
              ...field,
              value: qaValue,
              source: "qa-bank",
            });
          } else {
            this.unknownFields.push(field);
            // Report to missing question tracker
            if (
              this.missingTracker &&
              (field.label || field.placeholder || field.name)
            ) {
              this.missingTracker.recordMissing(
                field.label || field.placeholder || field.name,
                {
                  jobTitle: this.currentJob?.title || "",
                  company: this.currentJob?.company || "",
                  fieldType: field.type,
                  selector: field.selector,
                },
              );
            }
          }
        }
      } catch (err) {
        console.log(
          `[FORM] Failed to fill field ${field.label || field.name}: ${err.message}`,
        );
      }
    }

    return {
      filled: this.filledFields.length,
      unknown: this.unknownFields.length,
      unknownFields: this.unknownFields,
    };
  }

  /**
   * Verify pre-filled fields against actual config data
   * (for when sites parse a resume and pre-fill incorrectly)
   */
  async verifyPrefilledFields(page, humanBehavior) {
    const fields = await this._detectFields(page);
    let corrections = 0;

    for (const field of fields) {
      if (!field.value) continue; // Only check fields that already have values

      const expectedValue = this._findValue(field);
      if (expectedValue && expectedValue !== field.value) {
        const similarity = this._stringSimilarity(field.value, expectedValue);
        if (similarity < 0.8) {
          console.log(
            `[FORM] Correcting ${field.label}: "${field.value}" → "${expectedValue}"`,
          );
          await this._fillField(page, field, expectedValue, humanBehavior);
          corrections++;
        }
      }
    }

    return corrections;
  }

  /**
   * Detect all form fields and extract metadata
   */
  async _detectFields(page) {
    return page.evaluate(() => {
      const fields = [];
      const inputs = document.querySelectorAll(
        'input:not([type="hidden"]):not([type="submit"]):not([type="button"]), select, textarea',
      );

      for (const input of inputs) {
        // Check visibility: offsetParent is null for hidden elements,
        // but also for position:fixed elements, so check computed visibility too
        const style = window.getComputedStyle(input);
        if (
          !input.offsetParent &&
          style.position !== "fixed" &&
          style.position !== "sticky"
        )
          continue;
        if (style.display === "none" || style.visibility === "hidden") continue;

        // Find associated label
        let label = "";
        const id = input.id;
        if (id) {
          const labelEl = document.querySelector(`label[for="${id}"]`);
          if (labelEl) label = labelEl.textContent.trim();
        }
        if (!label) {
          const parent = input.closest(
            'label, .form-group, .field, .form-field, [class*="field"]',
          );
          if (parent) {
            const labelEl = parent.querySelector(
              'label, .label, [class*="label"]',
            );
            if (labelEl) label = labelEl.textContent.trim();
          }
        }
        // Also check aria-label
        if (!label) label = input.getAttribute("aria-label") || "";

        fields.push({
          tagName: input.tagName.toLowerCase(),
          type: input.type || "text",
          name: input.name || "",
          id: input.id || "",
          placeholder: input.placeholder || "",
          label: label,
          value: input.value || "",
          required: input.required,
          ariaLabel: input.getAttribute("aria-label") || "",
          autocomplete: input.getAttribute("autocomplete") || "",
          selector: input.id
            ? `#${input.id}`
            : input.name
              ? `[name="${input.name}"]`
              : `${input.tagName.toLowerCase()}[placeholder="${input.placeholder}"]`,
          options:
            input.tagName === "SELECT"
              ? Array.from(input.options).map((o) => ({
                  value: o.value,
                  text: o.textContent.trim(),
                }))
              : null,
        });
      }
      return fields;
    });
  }

  /**
   * Find the right value for a field by matching against known patterns
   */
  _findValue(field) {
    const searchText = [
      field.label,
      field.name,
      field.id,
      field.placeholder,
      field.ariaLabel,
      field.autocomplete,
    ]
      .join(" ")
      .toLowerCase();

    for (const mapping of FIELD_MAPPINGS) {
      for (const pattern of mapping.patterns) {
        if (new RegExp(pattern, "i").test(searchText)) {
          const value = this._getNestedValue(this.personalInfo, mapping.path);
          if (value !== undefined && value !== null && value !== "") {
            return String(value);
          }
        }
      }
    }

    // Check autocomplete attribute for standard field types
    const autocompleteMap = {
      "given-name": "identity.firstName",
      "family-name": "identity.lastName",
      email: "identity.email",
      tel: "identity.phone",
      "street-address": "identity.street",
      "address-level2": "identity.city",
      "address-level1": "identity.state",
      "postal-code": "identity.zip",
      "country-name": "identity.country",
      url: "onlinePresence.portfolio",
    };

    if (field.autocomplete && autocompleteMap[field.autocomplete]) {
      return this._getNestedValue(
        this.personalInfo,
        autocompleteMap[field.autocomplete],
      );
    }

    return null;
  }

  /**
   * Check Q&A bank for matching answers
   */
  _checkQABank(field) {
    const searchText = (field.label || field.placeholder || field.name || "")
      .toLowerCase()
      .trim();
    if (!searchText) return null;

    for (const qa of this.qaBank) {
      const qText = qa.question.toLowerCase().trim();
      if (
        qText === searchText ||
        searchText.includes(qText) ||
        qText.includes(searchText) ||
        this._stringSimilarity(qText, searchText) > 0.7
      ) {
        return qa.answer;
      }
    }
    return null;
  }

  /**
   * Fill a specific field
   */
  async _fillField(page, field, value, humanBehavior) {
    if (field.tagName === "select") {
      await this._fillSelect(page, field, value, humanBehavior);
    } else if (field.type === "checkbox" || field.type === "radio") {
      await this._fillCheckbox(page, field, value);
    } else if (field.type === "file") {
      // File uploads handled separately
      return;
    } else {
      // Text input / textarea
      if (humanBehavior) {
        await humanBehavior.humanType(page, field.selector, value);
      } else {
        await page.fill(field.selector, value);
      }
    }
  }

  /**
   * Smart dropdown selection — matches value against option text/value
   */
  async _fillSelect(page, field, value, humanBehavior) {
    if (!field.options || field.options.length === 0) return;

    const valueLower = value.toLowerCase().trim();

    // Try exact match first
    let matched = field.options.find(
      (o) =>
        o.value.toLowerCase() === valueLower ||
        o.text.toLowerCase() === valueLower,
    );

    // Try includes match
    if (!matched) {
      matched = field.options.find(
        (o) =>
          o.text.toLowerCase().includes(valueLower) ||
          valueLower.includes(o.text.toLowerCase()),
      );
    }

    // Try fuzzy match
    if (!matched) {
      let bestScore = 0;
      for (const opt of field.options) {
        if (!opt.value) continue; // Skip empty options
        const score = Math.max(
          this._stringSimilarity(opt.text.toLowerCase(), valueLower),
          this._stringSimilarity(opt.value.toLowerCase(), valueLower),
        );
        if (score > bestScore && score > 0.5) {
          bestScore = score;
          matched = opt;
        }
      }
    }

    if (matched) {
      if (humanBehavior) {
        await humanBehavior.humanSelect(page, field.selector, matched.value);
      } else {
        await page.selectOption(field.selector, matched.value);
      }
    }
  }

  async _fillCheckbox(page, field, value) {
    const shouldCheck = ["yes", "true", "1", "on"].includes(
      value.toLowerCase(),
    );
    const isChecked = await page.isChecked(field.selector);
    if (shouldCheck !== isChecked) {
      await page.click(field.selector);
    }
  }

  _getNestedValue(obj, path) {
    return path.split(".").reduce((o, k) => o?.[k], obj);
  }

  _stringSimilarity(str1, str2) {
    if (!str1 || !str2) return 0;
    const s1 = str1.toLowerCase();
    const s2 = str2.toLowerCase();
    if (s1 === s2) return 1;
    const longer = s1.length > s2.length ? s1 : s2;
    const shorter = s1.length > s2.length ? s2 : s1;
    if (longer.length === 0) return 1;
    const editDist = this._levenshtein(longer, shorter);
    return (longer.length - editDist) / longer.length;
  }

  _levenshtein(a, b) {
    const matrix = Array.from({ length: b.length + 1 }, (_, i) => [i]);
    for (let j = 0; j <= a.length; j++) matrix[0][j] = j;
    for (let i = 1; i <= b.length; i++) {
      for (let j = 1; j <= a.length; j++) {
        const cost = a[j - 1] === b[i - 1] ? 0 : 1;
        matrix[i][j] = Math.min(
          matrix[i - 1][j] + 1,
          matrix[i][j - 1] + 1,
          matrix[i - 1][j - 1] + cost,
        );
      }
    }
    return matrix[b.length][a.length];
  }

  getReport() {
    return {
      totalFilled: this.filledFields.length,
      totalUnknown: this.unknownFields.length,
      unknownFields: this.unknownFields.map((f) => ({
        label: f.label,
        name: f.name,
        placeholder: f.placeholder,
        type: f.type,
      })),
    };
  }
}

module.exports = FormFiller;
