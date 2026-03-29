/**
 * engine.js — Main automation orchestrator.
 * Wires together all modules and executes the full application pipeline.
 */

const fs = require("fs");
const path = require("path");
const { chromium } = require("playwright");

// Core modules
const HumanBehavior = require("./humanBehavior");
const PopupDismisser = require("./popupDismisser");
const DuplicateTracker = require("./duplicateTracker");
const FormFiller = require("./formFiller");
const CoverLetterGenerator = require("./coverLetterGen");
const PlaybookManager = require("./playbookManager");
const PlaybookExecutor = require("./playbookExecutor");
const MissingQuestionTracker = require("./missingQuestionTracker");
const CaptchaSolver = require("./captchaSolver");
const EmailVerifier = require("./emailVerifier");
const AccountCreator = require("./accountCreator");
const ResumeConverter = require("./resumeConverter");

// Site modules
const LinkedInModule = require("./sites/linkedin");
const IndeedModule = require("./sites/indeed");
const GlassdoorModule = require("./sites/glassdoor");

// Paths
const dataRoot = path.join(__dirname, "../../../data");
const configPath = path.join(dataRoot, "config.json");
const appliedPath = path.join(dataRoot, "applied.json");
const logsDir = path.join(dataRoot, "logs");
const browserDataDir = path.join(dataRoot, "browser-data");
const resumeDir = path.join(dataRoot, "resumes");

function readConfig() {
  return JSON.parse(fs.readFileSync(configPath, "utf-8"));
}

let runStatus = { status: "idle" };

function getRunStatus() {
  return runStatus;
}

/**
 * Main automation run
 */
async function runAutomation() {
  const runId = `run-${Date.now()}`;
  const startTime = new Date().toISOString();
  runStatus = {
    status: "running",
    runId,
    startedAt: startTime,
    applied: 0,
    skipped: 0,
    failed: 0,
  };

  const config = readConfig();
  const personalInfo = config.personalInfo || {};
  const settings = config.settings || {};
  const qaBank = personalInfo.applicationDefaults?.customQA || [];

  const log = {
    summary: {
      runId,
      startedAt: startTime,
      completedAt: null,
      status: "running",
      totalApplied: 0,
      totalSkipped: 0,
      totalFailed: 0,
      totalJobs: 0,
    },
    details: [],
  };

  const addLog = (type, message) => {
    log.details.push({ type, message, timestamp: new Date().toISOString() });
    console.log(`[ENGINE] [${type.toUpperCase()}] ${message}`);
  };

  // ── Validate config ──
  if (!personalInfo.identity?.firstName) {
    addLog(
      "error",
      "No personal info configured. Please fill out the Identity section.",
    );
    log.summary.status = "failed";
    log.summary.completedAt = new Date().toISOString();
    saveLog(runId, log);
    runStatus = {
      status: "failed",
      runId,
      error: "No personal info configured",
    };
    return;
  }

  const profiles = config.jobProfiles || [];
  if (profiles.length === 0) {
    addLog("warning", "No job profiles configured. Nothing to search for.");
    log.summary.status = "completed";
    log.summary.completedAt = new Date().toISOString();
    saveLog(runId, log);
    runStatus = {
      status: "completed",
      runId,
      applied: 0,
      skipped: 0,
      failed: 0,
    };
    return;
  }

  // ── Initialize modules ──
  const humanConfig = settings.humanBehavior || {};
  const human = new HumanBehavior(humanConfig);
  const duplicateTracker = new DuplicateTracker();
  const captchaSolver = new CaptchaSolver(settings);
  const emailVerifier = new EmailVerifier(settings);
  const playbookManager = new PlaybookManager();
  const resumeConverter = new ResumeConverter();
  const missingTracker = new MissingQuestionTracker();
  missingTracker.startRun(runId);

  const formFiller = new FormFiller(personalInfo, qaBank);
  formFiller.setMissingTracker(missingTracker);
  const coverLetterGen = new CoverLetterGenerator(personalInfo);

  // Find best resume file to upload
  const resumePath = _findResumePath();
  if (resumePath) {
    addLog("info", `Resume found: ${path.basename(resumePath)}`);
  } else {
    addLog("warning", "No resume file found in data/resumes/");
  }

  addLog(
    "info",
    `Starting run with ${profiles.length} profile(s). Max apps per run: ${settings.maxAppsPerRun || 25}`,
  );
  addLog("info", `CAPTCHA provider: ${settings.captchaProvider || "none"}`);

  // ── Launch browser ──
  let browser, context, page;
  try {
    browser = await chromium.launch({
      headless: false, // Headed mode for monitoring
      args: ["--disable-blink-features=AutomationControlled"],
      slowMo: 50,
    });

    // Use persistent context for session cookies
    context = await browser.newContext({
      userAgent:
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
      viewport: { width: 1440, height: 900 },
      locale: "en-US",
      timezoneId: "America/New_York",
      storageState: getStorageStatePath(),
    });

    // Set extra headers to appear more human
    await context.setExtraHTTPHeaders({
      "Accept-Language": "en-US,en;q=0.9",
    });

    page = await context.newPage();
    addLog("info", "Browser launched successfully");
  } catch (err) {
    addLog("error", `Failed to launch browser: ${err.message}`);
    log.summary.status = "failed";
    log.summary.completedAt = new Date().toISOString();
    saveLog(runId, log);
    runStatus = {
      status: "failed",
      runId,
      error: `Browser launch failed: ${err.message}`,
    };
    return;
  }

  // ── Process each profile ──
  const maxAppsTotal = settings.maxAppsPerRun || 25;
  let totalApplied = 0;
  let totalSkipped = 0;
  let totalFailed = 0;

  try {
    for (const profile of profiles) {
      if (totalApplied >= maxAppsTotal) {
        addLog("info", `Reached max applications limit (${maxAppsTotal})`);
        break;
      }

      const remainingApps = maxAppsTotal - totalApplied;
      const sites = profile.sites || ["linkedin"];
      addLog(
        "info",
        `Processing profile: "${profile.title}" — sites: ${sites.join(", ")}`,
      );

      for (const site of sites) {
        if (totalApplied >= maxAppsTotal) break;

        // Recalculate remaining apps each iteration
        const remainingApps = maxAppsTotal - totalApplied;

        // Create fresh popup dismisser for each site (in case page was recovered)
        const popupDismisser = new PopupDismisser(page);
        const moduleConfig = {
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
        };

        let siteModule;
        switch (site) {
          case "linkedin":
            siteModule = new LinkedInModule(moduleConfig);
            break;
          case "indeed":
            siteModule = new IndeedModule(moduleConfig);
            break;
          case "glassdoor":
            siteModule = new GlassdoorModule(moduleConfig);
            break;
          default:
            addLog("warning", `Unknown site: ${site} — skipping`);
            continue;
        }

        addLog("info", `Running ${site} module for "${profile.title}"`);

        try {
          const results = await siteModule.run(profile, remainingApps);

          totalApplied += results.applied;
          totalSkipped += results.skipped;
          totalFailed += results.failed;

          // Merge detail logs
          for (const detail of results.details) {
            addLog(
              detail.type === "success" ? "info" : detail.type,
              `[${site}] ${detail.message}`,
            );
          }

          addLog(
            "info",
            `${site} results: ${results.applied} applied, ${results.skipped} skipped, ${results.failed} failed`,
          );
        } catch (err) {
          addLog("error", `${site} module crashed: ${err.message}`);
          totalFailed++;

          // Try to recover by creating a new page
          try {
            await page.close();
            page = await context.newPage();
            moduleConfig.page = page;
            addLog("info", "Browser recovered — continuing with next site");
          } catch {
            addLog("error", "Browser recovery failed — ending run");
            break;
          }
        }
      }
    }
  } catch (err) {
    addLog("error", `Engine error: ${err.message}`);
  }

  // ── Save browser state for next session ──
  try {
    await context.storageState({ path: getStorageStatePath() });
    addLog("info", "Browser session saved for next run");
  } catch {
    /* ignore */
  }

  // ── Generate missing questions report ──
  const missingReport = missingTracker.generateReport();
  if (missingReport) {
    addLog(
      "info",
      `Missing questions report: ${missingReport.totalQuestions} unanswered questions`,
    );
  }

  // ── Cleanup ──
  try {
    await browser.close();
  } catch {
    /* ignore */
  }

  // ── Finalize log ──
  const endTime = new Date().toISOString();
  log.summary.completedAt = endTime;
  log.summary.status =
    totalFailed > 0 && totalApplied === 0 ? "failed" : "completed";
  log.summary.totalApplied = totalApplied;
  log.summary.totalSkipped = totalSkipped;
  log.summary.totalFailed = totalFailed;
  log.summary.totalJobs = totalApplied + totalSkipped + totalFailed;

  saveLog(runId, log);

  addLog(
    "info",
    `Run complete — Applied: ${totalApplied}, Skipped: ${totalSkipped}, Failed: ${totalFailed}`,
  );

  runStatus = {
    status: log.summary.status,
    runId,
    startedAt: startTime,
    completedAt: endTime,
    applied: totalApplied,
    skipped: totalSkipped,
    failed: totalFailed,
  };
}

function saveLog(runId, log) {
  if (!fs.existsSync(logsDir)) fs.mkdirSync(logsDir, { recursive: true });
  fs.writeFileSync(
    path.join(logsDir, `${runId}.json`),
    JSON.stringify(log, null, 2),
  );
}

function getStorageStatePath() {
  const statePath = path.join(browserDataDir, "storage-state.json");
  if (!fs.existsSync(browserDataDir))
    fs.mkdirSync(browserDataDir, { recursive: true });
  if (!fs.existsSync(statePath)) return undefined; // No saved state yet
  return statePath;
}

function _findResumePath() {
  try {
    if (!fs.existsSync(resumeDir)) return null;
    const files = fs.readdirSync(resumeDir).filter((f) => !f.startsWith("."));
    if (files.length === 0) return null;
    // Prefer PDF, then DOCX
    const pdf = files.find((f) => f.toLowerCase().endsWith(".pdf"));
    if (pdf) return path.join(resumeDir, pdf);
    const docx = files.find((f) => f.toLowerCase().endsWith(".docx"));
    if (docx) return path.join(resumeDir, docx);
    return path.join(resumeDir, files[0]);
  } catch {
    return null;
  }
}

module.exports = { runAutomation, getRunStatus };
