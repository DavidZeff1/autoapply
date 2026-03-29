const express = require("express");
const router = express.Router();
const { runAutomation, getRunStatus } = require("../automation/engine");

let currentRun = null;

// Trigger manual run
router.post("/", async (req, res) => {
  if (currentRun && currentRun.status === "running") {
    return res.status(409).json({ error: "A run is already in progress" });
  }
  currentRun = { status: "running", startedAt: new Date().toISOString() };
  res.json({ success: true, message: "Run started" });

  try {
    await runAutomation();
    currentRun = {
      status: "completed",
      startedAt: currentRun.startedAt,
      completedAt: new Date().toISOString(),
    };
  } catch (err) {
    currentRun = {
      status: "failed",
      startedAt: currentRun.startedAt,
      error: err.message,
      completedAt: new Date().toISOString(),
    };
  }
});

// Check run status
router.get("/status", (req, res) => {
  const engineStatus = getRunStatus();
  // Merge engine's detailed status with runner's status
  if (engineStatus && engineStatus.status !== "idle") {
    res.json(engineStatus);
  } else {
    res.json(currentRun || { status: "idle" });
  }
});

module.exports = router;
