/**
 * glassdoor.js — Glassdoor job application automation module.
 */

class GlassdoorModule {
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
    this.credentials = config.siteCredentials?.glassdoor || {};
  }

  async run(profile, maxApps = 25) {
    const results = { applied: 0, skipped: 0, failed: 0, details: [] };

    try {
      const loggedIn = await this.login();
      if (!loggedIn) {
        results.details.push({
          type: "error",
          message: "Failed to log in to Glassdoor",
        });
        return results;
      }

      const jobs = await this.searchJobs(profile);
      results.details.push({
        type: "info",
        message: `Found ${jobs.length} jobs on Glassdoor for "${profile.title}"`,
      });

      for (const job of jobs) {
        if (results.applied >= maxApps) break;

        const dup = this.tracker.check(job);
        if (dup.isDuplicate) {
          results.skipped++;
          continue;
        }

        try {
          const result = await this.applyToJob(job);
          if (result.success) {
            results.applied++;
            this.tracker.record({ ...job, source: "glassdoor" });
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

        await this.human.takeBreak();
        this.human.adjustForFatigue();
      }
    } catch (err) {
      results.details.push({
        type: "error",
        message: `Glassdoor module error: ${err.message}`,
      });
    }

    return results;
  }

  async login() {
    if (!this.credentials.email || !this.credentials.password) {
      console.warn("[GLASSDOOR] No credentials configured");
      return false;
    }

    try {
      await this.page.goto(
        "https://www.glassdoor.com/profile/login_input.htm",
        { waitUntil: "domcontentloaded" },
      );
      await this.human.randomDelay(1000, 2000);
      await this.popups.dismissBlocking();

      // Check if already logged in
      const isLoggedIn = await this.page.$('[data-test="header-nav-account"]');
      if (isLoggedIn) {
        console.log("[GLASSDOOR] Already logged in");
        return true;
      }

      // Fill login
      const emailField = await this.page.$(
        '#inlineUserEmail, input[name="username"], input[type="email"]',
      );
      if (emailField) {
        await this.human.humanType(
          this.page,
          'input[type="email"], input[name="username"]',
          this.credentials.email,
        );
      }

      // Glassdoor sometimes has email-then-password flow
      const continueBtn = await this.page.$(
        'button[type="submit"]:has-text("Continue"), button:has-text("Sign In")',
      );
      if (continueBtn) {
        await this.human.humanClick(this.page, 'button[type="submit"]');
        await this.human.randomDelay(1500, 3000);
      }

      const passwordField = await this.page.$('input[type="password"]');
      if (passwordField) {
        await this.human.humanType(
          this.page,
          'input[type="password"]',
          this.credentials.password,
        );
        await this.human.humanClick(this.page, 'button[type="submit"]');
        await this.page.waitForLoadState("domcontentloaded", {
          timeout: 15000,
        });
        await this.human.randomDelay(2000, 4000);
      }

      const captchaDetected = await this.captcha.detect(this.page);
      if (captchaDetected.detected) {
        await this.captcha.solve(this.page, captchaDetected);
        await this.human.randomDelay(2000, 4000);
      }

      const success = await this.page.$(
        '[data-test="header-nav-account"], .accountContainer',
      );
      console.log(`[GLASSDOOR] Login ${success ? "successful" : "failed"}`);
      return !!success;
    } catch (err) {
      console.error("[GLASSDOOR] Login error:", err.message);
      return false;
    }
  }

  async searchJobs(profile) {
    const keywords = encodeURIComponent(
      profile.keywords?.join(" ") || profile.title,
    );
    const location = encodeURIComponent(profile.location || "");

    let url = `https://www.glassdoor.com/Job/jobs.htm?sc.keyword=${keywords}`;
    if (location) url += `&locT=C&locKeyword=${location}`;
    url += "&sortBy=date_desc";

    await this.page.goto(url, { waitUntil: "domcontentloaded" });
    await this.human.randomDelay(2000, 4000);
    await this.popups.dismissBlocking();

    // Handle the "Sign in to see results" modal that Glassdoor sometimes shows
    const signInModal = await this.page.$(
      '[data-test="ContentWallModal"] button:has-text("Close"), .modal-close, [aria-label="Close"]',
    );
    if (signInModal) await signInModal.click();

    await this.human.readPage(this.page);

    const listings = await this.page.evaluate(() => {
      const cards = document.querySelectorAll(
        '[data-test="jobListing"], .react-job-listing, li[data-id]',
      );
      return Array.from(cards)
        .slice(0, 25)
        .map((card) => {
          const titleEl = card.querySelector(
            '[data-test="job-title"], .job-title, a[data-test="job-link"]',
          );
          const companyEl = card.querySelector(
            '[data-test="emp-name"], .employer-name, [class*="EmployerName"], a[data-test="employer-short-name"]',
          );
          const locationEl = card.querySelector(
            '[data-test="emp-location"], .location, [class*="JobLocation"], [data-test="job-location"]',
          );
          const linkEl = card.querySelector(
            'a[href*="/job-listing/"], a[data-test="job-link"]',
          );

          return {
            title: titleEl?.textContent?.trim() || "",
            company: companyEl?.textContent?.trim() || "",
            location: locationEl?.textContent?.trim() || "",
            url: linkEl?.href
              ? new URL(linkEl.href, "https://www.glassdoor.com").href
              : "",
            id: card.getAttribute("data-id") || "",
          };
        })
        .filter((j) => j.title && j.url);
    });

    console.log(`[GLASSDOOR] Found ${listings.length} job listings`);
    return listings;
  }

  async applyToJob(job) {
    try {
      // Reset form filler state for this job
      this.formFiller.resetForNewJob(job);

      // Generate cover letter for this job
      try {
        await this.coverLetter.generate(job);
      } catch (err) {
        console.log(
          `[GLASSDOOR] Cover letter generation failed: ${err.message}`,
        );
      }

      await this.page.goto(job.url, { waitUntil: "domcontentloaded" });
      await this.human.randomDelay(2000, 4000);
      await this.popups.dismissBlocking();

      // Find Easy Apply or Apply button
      const easyApplyBtn = await this.page.$(
        '[data-test="applyButton"]:has-text("Easy Apply"), button:has-text("Easy Apply")',
      );
      const applyBtn = await this.page.$(
        '[data-test="applyButton"], button:has-text("Apply")',
      );

      if (easyApplyBtn) {
        await this.human.humanClick(this.page, '[data-test="applyButton"]');
        await this.human.randomDelay(2000, 4000);

        // Handle Easy Apply form
        // Upload resume if file input exists
        if (this.resumePath) {
          try {
            const fileInput = await this.page.$('input[type="file"]');
            if (fileInput) {
              await fileInput.setInputFiles(this.resumePath);
              console.log("[GLASSDOOR] Uploaded resume");
              await this.human.randomDelay(1000, 2000);
            }
          } catch (err) {
            console.log(`[GLASSDOOR] Resume upload failed: ${err.message}`);
          }
        }

        await this.formFiller.fillForm(this.page, this.human);

        // Multi-step handling
        let step = 0;
        while (step < 8) {
          step++;
          const submitBtn = await this.page.$(
            'button:has-text("Submit"), button:has-text("Apply")',
          );
          const nextBtn = await this.page.$(
            'button:has-text("Continue"), button:has-text("Next")',
          );

          if (submitBtn) {
            await this.human.humanClick(
              this.page,
              'button:has-text("Submit"), button:has-text("Apply")',
            );
            await this.human.randomDelay(2000, 4000);
            return { success: true };
          } else if (nextBtn) {
            await this.human.humanClick(
              this.page,
              'button:has-text("Continue"), button:has-text("Next")',
            );
            await this.human.randomDelay(1500, 3000);
            await this.formFiller.fillForm(this.page, this.human);
          } else {
            break;
          }
        }

        const pageText = await this.page.textContent("body");
        if (/submitted|success|thank/i.test(pageText)) return { success: true };
        return { success: false, reason: "Could not confirm submission" };
      } else if (applyBtn) {
        // External apply — redirect to company site
        return {
          success: false,
          redirect: true,
          reason: "External apply redirect",
        };
      }

      return { success: false, reason: "No apply button found" };
    } catch (err) {
      return { success: false, reason: err.message };
    }
  }
}

module.exports = GlassdoorModule;
