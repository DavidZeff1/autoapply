/**
 * linkedin.js — LinkedIn Easy Apply automation module.
 * Handles job search, Easy Apply flow, multi-step forms,
 * and "Apply with LinkedIn" buttons on external sites.
 */

class LinkedInModule {
  constructor({
    page,
    human,
    formFiller,
    duplicateTracker,
    captchaSolver,
    popupDismisser,
    coverLetterGen,
    missingTracker,
    playbookManager,
    resumePath,
    config,
  }) {
    this.page = page;
    this.human = human;
    this.formFiller = formFiller;
    this.tracker = duplicateTracker;
    this.captcha = captchaSolver;
    this.popups = popupDismisser;
    this.coverLetter = coverLetterGen;
    this.missing = missingTracker;
    this.playbooks = playbookManager;
    this.resumePath = resumePath || null;
    this.config = config;
    this.credentials = config.siteCredentials?.linkedin || {};
  }

  /**
   * Run full LinkedIn job application flow
   */
  async run(profile, maxApps = 25) {
    const results = { applied: 0, skipped: 0, failed: 0, details: [] };

    try {
      // 1. Login
      const loggedIn = await this.login();
      if (!loggedIn) {
        results.details.push({
          type: "error",
          message: "Failed to log in to LinkedIn",
        });
        return results;
      }

      // 2. Search for jobs
      const jobs = await this.searchJobs(profile);
      results.details.push({
        type: "info",
        message: `Found ${jobs.length} jobs matching "${profile.title}"`,
      });

      // 3. Apply to each job
      for (const job of jobs) {
        if (results.applied >= maxApps) {
          results.details.push({
            type: "info",
            message: `Reached max applications (${maxApps})`,
          });
          break;
        }

        // Check duplicate
        const dup = this.tracker.check(job);
        if (dup.isDuplicate) {
          results.skipped++;
          results.details.push({
            type: "info",
            message: `Skipped (duplicate): ${job.title} at ${job.company}`,
          });
          continue;
        }

        try {
          const result = await this.applyToJob(job);
          if (result.success) {
            results.applied++;
            this.tracker.record({ ...job, source: "linkedin" });
            results.details.push({
              type: "success",
              message: `Applied: ${job.title} at ${job.company}`,
            });
          } else {
            results.failed++;
            results.details.push({
              type: "error",
              message: `Failed: ${job.title} — ${result.reason}`,
            });
          }
        } catch (err) {
          results.failed++;
          results.details.push({
            type: "error",
            message: `Error: ${job.title} — ${err.message}`,
          });
        }

        // Take a human-like break between applications
        await this.human.takeBreak();
        this.human.adjustForFatigue();
      }
    } catch (err) {
      results.details.push({
        type: "error",
        message: `LinkedIn module error: ${err.message}`,
      });
    }

    return results;
  }

  /**
   * Login to LinkedIn
   */
  async login() {
    if (!this.credentials.email || !this.credentials.password) {
      console.warn("[LINKEDIN] No credentials configured");
      return false;
    }

    try {
      await this.page.goto("https://www.linkedin.com/login", {
        waitUntil: "domcontentloaded",
      });
      await this.human.randomDelay(1000, 2000);
      await this.popups.dismissBlocking();

      // Check if already logged in
      const isLoggedIn = await this.page.$("#global-nav, .global-nav__me");
      if (isLoggedIn) {
        console.log("[LINKEDIN] Already logged in");
        return true;
      }

      // Fill login form
      await this.human.humanType(
        this.page,
        "#username",
        this.credentials.email,
      );
      await this.human.humanType(
        this.page,
        "#password",
        this.credentials.password,
      );
      await this.human.humanClick(this.page, 'button[type="submit"]');

      await this.page.waitForLoadState("domcontentloaded", { timeout: 15000 });
      await this.human.randomDelay(2000, 4000);

      // Check for CAPTCHA
      const captchaDetected = await this.captcha.detect(this.page);
      if (captchaDetected.detected) {
        const solved = await this.captcha.solve(this.page, captchaDetected);
        if (!solved.solved) {
          console.error("[LINKEDIN] CAPTCHA not solved — login failed");
          return false;
        }
        await this.human.randomDelay(2000, 4000);
      }

      // Check for 2FA
      const has2FA = await this.page.$(
        'input[name="pin"], #input__email_verification_pin',
      );
      if (has2FA) {
        console.warn(
          "[LINKEDIN] 2FA required — waiting for manual input (60s timeout)",
        );
        await this.page.waitForNavigation({ timeout: 60000 }).catch(() => {});
      }

      // Verify login
      const success = await this.page.$("#global-nav, .global-nav__me");
      console.log(`[LINKEDIN] Login ${success ? "successful" : "failed"}`);
      return !!success;
    } catch (err) {
      console.error("[LINKEDIN] Login error:", err.message);
      return false;
    }
  }

  /**
   * Search for jobs based on profile
   */
  async searchJobs(profile) {
    const jobs = [];
    const keywords = encodeURIComponent(
      profile.keywords?.join(" ") || profile.title,
    );
    const location = encodeURIComponent(profile.location || "");

    // Build search URL
    let url = `https://www.linkedin.com/jobs/search/?keywords=${keywords}`;
    if (location) url += `&location=${location}`;
    if (profile.remoteOnly === "yes") url += "&f_WRA=true"; // Remote filter
    url += "&f_AL=true"; // Easy Apply filter
    url += "&sortBy=DD"; // Sort by date

    await this.page.goto(url, { waitUntil: "domcontentloaded" });
    await this.human.randomDelay(2000, 4000);
    await this.popups.dismissBlocking();
    await this.human.readPage(this.page);

    // Extract job listings
    const listings = await this.page.evaluate(() => {
      const cards = document.querySelectorAll(
        ".job-card-container, .jobs-search-results__list-item, [data-occludable-job-id]",
      );
      return Array.from(cards)
        .slice(0, 30)
        .map((card) => {
          const titleEl = card.querySelector(
            ".job-card-list__title, .job-card-container__link",
          );
          const companyEl = card.querySelector(
            ".job-card-container__primary-description, .job-card-container__company-name",
          );
          const locationEl = card.querySelector(
            ".job-card-container__metadata-wrapper, .artdeco-entity-lockup__caption",
          );
          const linkEl = card.querySelector('a[href*="/jobs/view/"]');

          return {
            title: titleEl?.textContent?.trim() || "",
            company: companyEl?.textContent?.trim() || "",
            location: locationEl?.textContent?.trim() || "",
            url: linkEl?.href || "",
            id: card.getAttribute("data-occludable-job-id") || "",
          };
        })
        .filter((j) => j.title && j.url);
    });

    console.log(`[LINKEDIN] Found ${listings.length} job listings`);
    return listings;
  }

  /**
   * Apply to a specific job using Easy Apply
   */
  async applyToJob(job) {
    try {
      // Reset form filler state for this job
      this.formFiller.resetForNewJob(job);

      // Generate cover letter for this job
      try {
        await this.coverLetter.generate(job);
      } catch (err) {
        console.log(
          `[LINKEDIN] Cover letter generation failed: ${err.message}`,
        );
      }

      // Navigate to job page
      await this.page.goto(job.url, { waitUntil: "domcontentloaded" });
      await this.human.randomDelay(2000, 4000);
      await this.popups.dismissBlocking();

      // Find Easy Apply button
      const easyApplyBtn = await this.page.$(
        '.jobs-apply-button, button[aria-label*="Easy Apply"]',
      );
      if (!easyApplyBtn) {
        return { success: false, reason: "No Easy Apply button found" };
      }

      // Click Easy Apply
      await this.human.humanClick(
        this.page,
        '.jobs-apply-button, button[aria-label*="Easy Apply"]',
      );
      await this.human.randomDelay(1500, 3000);

      // Handle multi-step Easy Apply form
      let step = 0;
      const maxSteps = 10;

      while (step < maxSteps) {
        step++;
        await this.popups.dismissBlocking();

        // Fill form fields on current step
        await this.formFiller.fillForm(this.page, this.human);

        // Handle resume upload if needed
        const fileInput = await this.page.$('input[type="file"]');
        if (fileInput && this.resumePath) {
          try {
            await fileInput.setInputFiles(this.resumePath);
            console.log(`[LINKEDIN] Uploaded resume on step ${step}`);
            await this.human.randomDelay(1000, 2000);
          } catch (err) {
            console.log(
              `[LINKEDIN] Resume upload failed on step ${step}: ${err.message}`,
            );
          }
        }

        // Look for Next, Review, or Submit button
        const submitBtn = await this.page.$(
          'button[aria-label*="Submit"], button:has-text("Submit application")',
        );
        const reviewBtn = await this.page.$(
          'button[aria-label*="Review"], button:has-text("Review")',
        );
        const nextBtn = await this.page.$(
          'button[aria-label*="Continue"], button:has-text("Next")',
        );

        if (submitBtn) {
          // Final submit
          await this.human.humanClick(
            this.page,
            'button[aria-label*="Submit"], button:has-text("Submit application")',
          );
          await this.human.randomDelay(2000, 4000);

          // Check for success
          const dismissBtn = await this.page.$(
            'button[aria-label*="Dismiss"], button:has-text("Done")',
          );
          if (dismissBtn) {
            await dismissBtn.click();
          }
          return { success: true };
        } else if (reviewBtn) {
          await this.human.humanClick(
            this.page,
            'button[aria-label*="Review"], button:has-text("Review")',
          );
          await this.human.randomDelay(1000, 2000);
        } else if (nextBtn) {
          await this.human.humanClick(
            this.page,
            'button[aria-label*="Continue"], button:has-text("Next")',
          );
          await this.human.randomDelay(1000, 2000);
        } else {
          return {
            success: false,
            reason: `Stuck at step ${step} — no next button found`,
          };
        }
      }

      return { success: false, reason: "Exceeded maximum steps" };
    } catch (err) {
      return { success: false, reason: err.message };
    }
  }
}

module.exports = LinkedInModule;
