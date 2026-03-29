const express = require("express");
const router = express.Router();
const fs = require("fs");
const path = require("path");

const configPath = path.join(__dirname, "../../../data/config.json");

function readConfig() {
  return JSON.parse(fs.readFileSync(configPath, "utf-8"));
}
function writeConfig(config) {
  fs.writeFileSync(configPath, JSON.stringify(config, null, 2));
}

// Get all Q&A pairs
router.get("/", (req, res) => {
  const config = readConfig();
  const customQA = config.personalInfo?.applicationDefaults?.customQA || [];
  res.json(customQA);
});

// Add a Q&A pair
router.post("/", (req, res) => {
  const { question, answer } = req.body;
  if (!question || !answer)
    return res.status(400).json({ error: "Question and answer required" });
  const config = readConfig();
  if (!config.personalInfo.applicationDefaults.customQA) {
    config.personalInfo.applicationDefaults.customQA = [];
  }
  config.personalInfo.applicationDefaults.customQA.push({
    id: Date.now().toString(),
    question,
    answer,
    addedAt: new Date().toISOString(),
  });
  writeConfig(config);
  res.json({ success: true });
});

// Update a Q&A pair
router.put("/:id", (req, res) => {
  const config = readConfig();
  const qa = config.personalInfo.applicationDefaults.customQA || [];
  const item = qa.find((q) => q.id === req.params.id);
  if (!item) return res.status(404).json({ error: "Q&A not found" });
  if (req.body.question) item.question = req.body.question;
  if (req.body.answer) item.answer = req.body.answer;
  writeConfig(config);
  res.json({ success: true });
});

// Delete a Q&A pair
router.delete("/:id", (req, res) => {
  const config = readConfig();
  config.personalInfo.applicationDefaults.customQA = (
    config.personalInfo.applicationDefaults.customQA || []
  ).filter((q) => q.id !== req.params.id);
  writeConfig(config);
  res.json({ success: true });
});

// Get missing info reports
router.get("/missing", (req, res) => {
  const reportsDir = path.join(__dirname, "../../../data/reports");
  try {
    const files = fs
      .readdirSync(reportsDir)
      .filter((f) => f.startsWith("missing-info"))
      .sort()
      .reverse();
    const reports = files.map((f) =>
      JSON.parse(fs.readFileSync(path.join(reportsDir, f), "utf-8")),
    );
    // Flatten and group by question
    const questionMap = {};
    reports.forEach((report) => {
      (report.questions || []).forEach((q) => {
        const key = q.question.toLowerCase().trim();
        if (!questionMap[key]) {
          questionMap[key] = { question: q.question, count: 0, jobs: [] };
        }
        questionMap[key].count++;
        questionMap[key].jobs.push(q.jobTitle);
      });
    });
    const sorted = Object.values(questionMap).sort((a, b) => b.count - a.count);
    res.json(sorted);
  } catch {
    res.json([]);
  }
});

// Resolve a missing question (add to Q&A bank)
router.post("/missing/resolve", (req, res) => {
  const { question, answer } = req.body;
  if (!question || !answer)
    return res.status(400).json({ error: "Question and answer required" });
  const config = readConfig();
  if (!config.personalInfo.applicationDefaults.customQA) {
    config.personalInfo.applicationDefaults.customQA = [];
  }
  // Check if already exists
  const exists = config.personalInfo.applicationDefaults.customQA.find(
    (q) => q.question.toLowerCase().trim() === question.toLowerCase().trim(),
  );
  if (exists) {
    exists.answer = answer;
  } else {
    config.personalInfo.applicationDefaults.customQA.push({
      id: Date.now().toString(),
      question,
      answer,
      addedAt: new Date().toISOString(),
      source: "missing-info-report",
    });
  }
  writeConfig(config);
  res.json({ success: true });
});

module.exports = router;
