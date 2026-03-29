const express = require("express");
const cors = require("cors");
const path = require("path");
const fs = require("fs");
const cron = require("node-cron");

const app = express();
const PORT = process.env.PORT || 3000;

// --------------- Middleware ---------------
app.use(cors());
app.use(express.json({ limit: "10mb" }));
app.use(express.urlencoded({ extended: true }));

// --------------- Ensure data directories exist ---------------
const dataRoot = path.join(__dirname, "../../data");
const dirs = [
  "resumes",
  "playbooks",
  "logs",
  "cover-letters",
  "browser-data",
  "reports",
];
dirs.forEach((d) => {
  const dirPath = path.join(dataRoot, d);
  if (!fs.existsSync(dirPath)) fs.mkdirSync(dirPath, { recursive: true });
});
// Ensure config.json exists
const configPath = path.join(dataRoot, "config.json");
if (!fs.existsSync(configPath)) {
  fs.writeFileSync(
    configPath,
    JSON.stringify(
      {
        personalInfo: {
          identity: {},
          onlinePresence: {},
          professional: {},
          workHistory: [],
          education: [],
          skills: {},
          certifications: [],
          languages: [],
          legal: {},
          eeo: {},
          background: {},
          transportation: {},
          management: {},
          volunteer: {},
          references: [],
          emergencyContact: {},
          applicationDefaults: { customQA: [] },
        },
        jobProfiles: [],
        siteCredentials: {},
        settings: {
          schedule: "0 8 * * 1-5",
          maxAppsPerRun: 25,
          minRelevanceScore: 60,
          humanBehavior: {
            minDelay: 2000,
            maxDelay: 7000,
            breakBetweenApps: 60000,
          },
          captchaProvider: "",
          captchaApiKey: "",
          emailImap: { host: "", port: 993, user: "", password: "", tls: true },
          notifications: { email: "", sendSummary: true },
        },
      },
      null,
      2,
    ),
  );
}
// Ensure applied.json exists
const appliedPath = path.join(dataRoot, "applied.json");
if (!fs.existsSync(appliedPath)) fs.writeFileSync(appliedPath, "[]");
// Ensure accounts.json exists
const accountsPath = path.join(dataRoot, "accounts.json");
if (!fs.existsSync(accountsPath)) fs.writeFileSync(accountsPath, "{}");

// --------------- API Routes ---------------
app.use("/api/config", require("./routes/config"));
app.use("/api/resumes", require("./routes/resumes"));
app.use("/api/logs", require("./routes/logs"));
app.use("/api/runner", require("./routes/runner"));
app.use("/api/playbooks", require("./routes/playbooks"));
app.use("/api/applied", require("./routes/applied"));
app.use("/api/qa", require("./routes/qa"));

// --------------- Serve Frontend ---------------
app.use(express.static(path.join(__dirname, "../client")));
app.get("*", (req, res) => {
  // Only serve index.html for non-API routes
  if (!req.path.startsWith("/api")) {
    res.sendFile(path.join(__dirname, "../client/index.html"));
  }
});

// --------------- Scheduled Automation Run ---------------
const { runAutomation } = require("./automation/engine");

function setupCron() {
  try {
    const config = JSON.parse(fs.readFileSync(configPath, "utf-8"));
    const schedule = config.settings?.schedule || "0 8 * * 1-5";
    if (cron.validate(schedule)) {
      cron.schedule(schedule, async () => {
        console.log(
          `[CRON] Scheduled run starting at ${new Date().toISOString()}`,
        );
        try {
          await runAutomation();
          console.log(`[CRON] Run completed at ${new Date().toISOString()}`);
        } catch (err) {
          console.error(`[CRON] Run failed:`, err.message);
        }
      });
      console.log(`[CRON] Scheduled with pattern: ${schedule}`);
    }
  } catch (err) {
    console.warn("[CRON] Could not set up schedule:", err.message);
  }
}

// --------------- Error handling ---------------
app.use((err, req, res, next) => {
  console.error("[ERROR]", err.stack);
  res
    .status(500)
    .json({ error: "Internal server error", message: err.message });
});

// --------------- Start ---------------
const server = app.listen(PORT, () => {
  console.log(`\n  ╔══════════════════════════════════════════╗`);
  console.log(`  ║   AutoApply — Job Auto-Applier Engine    ║`);
  console.log(`  ║   Dashboard: http://localhost:${PORT}        ║`);
  console.log(`  ╚══════════════════════════════════════════╝\n`);
  setupCron();
});

// --------------- Graceful Shutdown ---------------
function shutdown(signal) {
  console.log(`\n[SHUTDOWN] Received ${signal}, shutting down gracefully...`);
  server.close(() => {
    console.log("[SHUTDOWN] HTTP server closed");
    process.exit(0);
  });
  // Force exit after 10s if server doesn't close
  setTimeout(() => {
    console.error("[SHUTDOWN] Forced exit after timeout");
    process.exit(1);
  }, 10000);
}

process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("uncaughtException", (err) => {
  console.error("[FATAL] Uncaught exception:", err);
  shutdown("uncaughtException");
});
process.on("unhandledRejection", (reason) => {
  console.error("[FATAL] Unhandled rejection:", reason);
});
