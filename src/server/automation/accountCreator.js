/**
 * accountCreator.js — Handles sign-up/account creation on career sites.
 * Detects sign-up forms, creates accounts with user's info,
 * stores credentials per domain for future logins.
 */

const fs = require('fs');
const path = require('path');
const { v4: uuidv4 } = require('uuid');

const accountsPath = path.join(__dirname, '../../../data/accounts.json');

class AccountCreator {
  constructor(personalInfo, humanBehavior, emailVerifier) {
    this.personalInfo = personalInfo || {};
    this.human = humanBehavior;
    this.emailVerifier = emailVerifier;
    this.accounts = this._loadAccounts();
  }

  _loadAccounts() {
    try {
      return JSON.parse(fs.readFileSync(accountsPath, 'utf-8'));
    } catch {
      return {};
    }
  }

  _saveAccounts() {
    fs.writeFileSync(accountsPath, JSON.stringify(this.accounts, null, 2));
  }

  /**
   * Check if we already have an account for this domain
   */
  hasAccount(domain) {
    const normalized = this._normalizeDomain(domain);
    return !!this.accounts[normalized];
  }

  /**
   * Get saved credentials for a domain
   */
  getAccount(domain) {
    return this.accounts[this._normalizeDomain(domain)] || null;
  }

  /**
   * Create a new account on a career site
   */
  async createAccount(page, domain) {
    const normalized = this._normalizeDomain(domain);
    console.log(`[ACCOUNT] Creating account on ${normalized}`);

    const identity = this.personalInfo.identity || {};
    const email = identity.email;
    const password = this._generatePassword();

    try {
      // Detect signup form fields
      const fields = await page.evaluate(() => {
        const inputs = document.querySelectorAll('input:not([type="hidden"]):not([type="submit"])');
        return Array.from(inputs).map(i => ({
          type: i.type || 'text',
          name: i.name || '',
          id: i.id || '',
          placeholder: (i.placeholder || '').toLowerCase(),
          label: (() => {
            if (i.id) {
              const lbl = document.querySelector(`label[for="${i.id}"]`);
              if (lbl) return lbl.textContent.trim().toLowerCase();
            }
            const parent = i.closest('.form-group, .field, label');
            if (parent) {
              const lbl = parent.querySelector('label, .label');
              if (lbl) return lbl.textContent.trim().toLowerCase();
            }
            return '';
          })(),
          selector: i.id ? `#${i.id}` : i.name ? `[name="${i.name}"]` : `input[placeholder="${i.placeholder}"]`
        }));
      });

      // Fill signup form
      for (const field of fields) {
        const hint = `${field.label} ${field.name} ${field.id} ${field.placeholder}`.toLowerCase();

        if (/first.?name|fname|given/.test(hint)) {
          await this.human.humanType(page, field.selector, identity.firstName || '');
        } else if (/last.?name|lname|surname|family/.test(hint)) {
          await this.human.humanType(page, field.selector, identity.lastName || '');
        } else if (/email|e-mail/.test(hint) && field.type !== 'password') {
          await this.human.humanType(page, field.selector, email || '');
        } else if (/password/.test(hint) || field.type === 'password') {
          await this.human.humanType(page, field.selector, password);
        } else if (/confirm.?password|re.?enter|repeat/.test(hint)) {
          await this.human.humanType(page, field.selector, password);
        } else if (/phone|tel|mobile/.test(hint)) {
          await this.human.humanType(page, field.selector, identity.phone || '');
        }
      }

      // Accept terms if there's a checkbox
      const termsCheckbox = await page.$('input[type="checkbox"][name*="terms"], input[type="checkbox"][name*="agree"], input[type="checkbox"][id*="terms"]');
      if (termsCheckbox) {
        const isChecked = await termsCheckbox.isChecked();
        if (!isChecked) await termsCheckbox.click();
      }

      // Find and click submit button
      const submitBtn = await page.$('button[type="submit"], input[type="submit"], button:has-text("Sign Up"), button:has-text("Create Account"), button:has-text("Register")');
      if (submitBtn) {
        await this.human.humanClick(page, 'button[type="submit"], input[type="submit"]');
        await page.waitForLoadState('domcontentloaded', { timeout: 15000 }).catch(() => {});
        await this.human.randomDelay(2000, 5000);
      }

      // Check if email verification is needed
      const pageText = await page.textContent('body');
      const needsVerification = /verify.?your.?email|check.?your.?inbox|confirmation.?email|we.?sent/i.test(pageText);

      if (needsVerification && this.emailVerifier?.isConfigured()) {
        console.log('[ACCOUNT] Email verification required — watching inbox...');
        const verifyLink = await this.emailVerifier.watchForVerification({
          timeout: 120000,
          fromPattern: new RegExp(normalized.split('.')[0], 'i')
        });
        if (verifyLink) {
          await this.emailVerifier.clickVerificationLink(page, verifyLink);
        }
      }

      // Save account
      this.accounts[normalized] = {
        email,
        password,
        createdAt: new Date().toISOString(),
        domain: normalized,
        verified: !needsVerification
      };
      this._saveAccounts();
      console.log(`[ACCOUNT] Account created and saved for ${normalized}`);

      return { success: true, email, domain: normalized };
    } catch (err) {
      console.error(`[ACCOUNT] Failed to create account on ${normalized}:`, err.message);
      return { success: false, error: err.message };
    }
  }

  /**
   * Attempt to log in with saved credentials
   */
  async login(page, domain) {
    const account = this.getAccount(domain);
    if (!account) return { success: false, reason: 'No saved account' };

    try {
      // Find email/username field
      const emailField = await page.$('input[type="email"], input[name*="email"], input[name*="user"], input[id*="email"], input[id*="user"]');
      if (emailField) {
        await this.human.humanType(page, 'input[type="email"], input[name*="email"], input[name*="user"]', account.email);
      }

      // Find password field
      const passwordField = await page.$('input[type="password"]');
      if (passwordField) {
        await this.human.humanType(page, 'input[type="password"]', account.password);
      }

      // Click login button
      const loginBtn = await page.$('button[type="submit"], input[type="submit"], button:has-text("Sign In"), button:has-text("Log In"), button:has-text("Login")');
      if (loginBtn) {
        await loginBtn.click();
        await page.waitForLoadState('domcontentloaded', { timeout: 15000 }).catch(() => {});
        await this.human.randomDelay(2000, 5000);
      }

      // Check if login was successful
      const pageText = await page.textContent('body');
      const failed = /invalid|incorrect|wrong|error|failed|try.?again/i.test(pageText);

      return { success: !failed, domain: this._normalizeDomain(domain) };
    } catch (err) {
      return { success: false, error: err.message };
    }
  }

  _generatePassword() {
    const chars = 'abcdefghijklmnopqrstuvwxyz';
    const upper = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
    const nums = '0123456789';
    const special = '!@#$%^&*';
    let pwd = '';
    // At least: 2 uppercase, 2 nums, 1 special, 9 lowercase
    for (let i = 0; i < 2; i++) pwd += upper[Math.floor(Math.random() * upper.length)];
    for (let i = 0; i < 2; i++) pwd += nums[Math.floor(Math.random() * nums.length)];
    pwd += special[Math.floor(Math.random() * special.length)];
    for (let i = 0; i < 9; i++) pwd += chars[Math.floor(Math.random() * chars.length)];
    // Shuffle
    return pwd.split('').sort(() => Math.random() - 0.5).join('');
  }

  _normalizeDomain(domain) {
    return domain.replace(/^(https?:\/\/)?(www\.)?/, '').split('/')[0].toLowerCase();
  }
}

module.exports = AccountCreator;
