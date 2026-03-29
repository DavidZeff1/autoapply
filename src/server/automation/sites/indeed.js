/**
 * indeed.js — Indeed job application automation module.
 * Handles job search, Indeed Apply, and redirects to company sites.
 */

class IndeedModule {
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
    this.credentials = config.siteCredentials?.indeed || {};
  }

  async run(profile, maxApps = 25) {
    const results = { applied: 0, skipped: 0, failed: 0, details: [] };

    try {
      // Login
      const loggedIn = await this.login();
      if (!loggedIn) {
        results.details.push({
          type: "error",
          message: "Failed to log in to Indeed",
        });
        return results;
      }

      // Search
      const jobs = await this.searchJobs(profile);
      results.details.push({
        type: "info",
        message: `Found ${jobs.length} jobs on Indeed for "${profile.title}"`,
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
            this.tracker.record({ ...job, source: "indeed" });
            results.details.push({
              type: "success",
              message: `Applied: ${job.title} at ${job.company}`,
            });
          } else if (result.redirect) {
            results.details.push({
              type: "info",
              message: `Redirected to company site: ${job.title} at ${job.company}`,
            });
            results.skipped++;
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
        message: `Indeed module error: ${err.message}`,
      });
    }

    return results;
  }

  async login() {
    if (!this.credentials.email || !this.credentials.password) {
      console.warn("[INDEED] No credentials configured");
      return false;
    }

    try {
      await this.page.goto("https://secure.indeed.com/account/login", {
        waitUntil: "domcontentloaded",
      });
      await this.human.randomDelay(1000, 2000);
      await this.popups.dismissBlocking();

      // Check if already logged in
      const isLoggedIn = await this.page.$(
        '[data-gnav-element-name="AccountMenu"]',
      );
      if (isLoggedIn) {
        console.log("[INDEED] Already logged in");
        return true;
      }

      // Enter email
      const emailField = await this.page.$(
        'input[name="__email"], input[type="email"], input[id*="email"], #login-email-input',
      );
      if (emailField) {
        await this.human.humanType(
          this.page,
          'input[type="email"], input[name="__email"], input[id*="email"]',
          this.credentials.email,
        );

        // Some Indeed flows have a separate password page
        const continueBtn = await this.page.$('button[type="submit"]');
        if (continueBtn) {
          await this.human.humanClick(this.page, 'button[type="submit"]');
          await this.human.randomDelay(2000, 4000);
        }
      }

      // Enter password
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

      // Handle CAPTCHA
      const captchaDetected = await this.captcha.detect(this.page);
      if (captchaDetected.detected) {
        await this.captcha.solve(this.page, captchaDetected);
        await this.human.randomDelay(2000, 4000);
      }

      const success = await this.page.$(
        '[data-gnav-element-name="AccountMenu"], .gnav-AccountMenu',
      );
      console.log(`[INDEED] Login ${success ? "successful" : "failed"}`);
      return !!success;
    } catch (err) {
      console.error("[INDEED] Login error:", err.message);
      return false;
    }
  }

  async searchJobs(profile) {
    const keywords = encodeURIComponent(
      profile.keywords?.join(" ") || profile.title,
    );
    const location = encodeURIComponent(profile.location || "");

    let url = `https://www.indeed.com/jobs?q=${keywords}`;
    if (location) url += `&l=${location}`;
    if (profile.remoteOnly === "yes") url += "&sc=0kf%3Aattr(DSQF7)%3B"; // Indeed remote filter attribute
    url += "&sort=date"; // Sort by date

    await this.page.goto(url, { waitUntil: "domcontentloaded" });
    await this.human.randomDelay(2000, 4000);
    await this.popups.dismissBlocking();
    await this.human.readPage(this.page);

    const listings = await this.page.evaluate(() => {
      const cards = document.querySelectorAll(
        ".job_seen_beacon, .jobsearch-ResultsList .result, [data-jk]",
      );
      return Array.from(cards)
        .slice(0, 25)
        .map((card) => {
          const titleEl = card.querySelector(
            ".jobTitle a, h2.jobTitle a, [data-jk] a",
          );
          const companyEl = card.querySelector(
            '[data-testid="company-name"], .companyName, .company',
          );
          const locationEl = card.querySelector(
            '[data-testid="text-location"], .companyLocation, .location',
          );
          const linkEl = card.querySelector('a[href*="/viewjob"], a[data-jk]');
          const isEasyApply = !!card.querySelector(
            '.iaLabel, .indeedApply, [class*="easy-apply"]',
          );

          return {
            title: titleEl?.textContent?.trim() || "",
            company: companyEl?.textContent?.trim() || "",
            location: locationEl?.textContent?.trim() || "",
            url: linkEl?.href
              ? new URL(linkEl.href, "https://www.indeed.com").href
              : "",
            easyApply: isEasyApply,
            id: card.getAttribute("data-jk") || "",
          };
        })
        .filter((j) => j.title && j.url);
    });

    console.log(`[INDEED] Found ${listings.length} job listings`);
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
        console.log(`[INDEED] Cover letter generation failed: ${err.message}`);
      }

      await this.page.goto(job.url, { waitUntil: "domcontentloaded" });
      await this.human.randomDelay(2000, 4000);
      await this.popups.dismissBlocking();

      // Find Apply button
      const applyBtn = await this.page.$(
        '#indeedApplyButton, .indeedApplyWidget button, button[id*="apply"], [data-testid="indeedApplyButton"]',
      );

      if (!applyBtn) {
        // Check if it redirects to company site
        const externalApply = await this.page.$(
          'a[href*="apply"], button:has-text("Apply on company site"), [data-testid="applyButton-linkOut"]',
        );
        if (externalApply) {
          return {
            success: false,
            redirect: true,
            reason: "Redirects to company site",
          };
        }
        return { success: false, reason: "No apply button found" };
      }

      // Click apply
      await this.human.humanClick(
        this.page,
        "#indeedApplyButton, .indeedApplyWidget button",
      );
      await this.human.randomDelay(2000, 4000);

      // Handle Indeed Apply flow (iframe-based)
      const applyFrame = this.page
        .frames()
        .find((f) => f.url().includes("indeedapply"));

      if (applyFrame) {
        // Upload resume if file input exists
        if (this.resumePath) {
          try {
            const fileInput = await applyFrame.$('input[type="file"]');
            if (fileInput) {
              await fileInput.setInputFiles(this.resumePath);
              console.log("[INDEED] Uploaded resume");
              await this.human.randomDelay(1000, 2000);
            }
          } catch (err) {
            console.log(`[INDEED] Resume upload failed: ${err.message}`);
          }
        }

        // Fill form within iframe
        await this.formFiller.fillForm(applyFrame, this.human);

        // Handle multi-step
        let step = 0;
        while (step < 8) {
          step++;

          const continueBtn = await applyFrame.$(
            'button:has-text("Continue"), button[id*="continue"]',
          );
          const submitBtn = await applyFrame.$(
            'button:has-text("Submit"), button[id*="submit"]',
          );

          if (submitBtn) {
            await submitBtn.click();
            await this.human.randomDelay(2000, 4000);
            return { success: true };
          } else if (continueBtn) {
            await continueBtn.click();
            await this.human.randomDelay(1500, 3000);
            await this.formFiller.fillForm(applyFrame, this.human);
          } else {
            break;
          }
        }
      }

      // Check for success indicators
      const pageText = await this.page.textContent("body");
      if (
        /application.*sent|successfully.*applied|thank.*applying/i.test(
          pageText,
        )
      ) {
        return { success: true };
      }

      return {
        success: false,
        reason: "Could not confirm application submission",
      };
    } catch (err) {
      return { success: false, reason: err.message };
    }
  }
}

module.exports = IndeedModule;
