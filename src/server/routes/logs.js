const express = require('express');
const router = express.Router();
const fs = require('fs');
const path = require('path');

const logsDir = path.join(__dirname, '../../../data/logs');

// List all runs
router.get('/', (req, res) => {
  try {
    const files = fs.readdirSync(logsDir)
      .filter(f => f.endsWith('.json'))
      .sort()
      .reverse();
    const logs = files.map(f => {
      try {
        const data = JSON.parse(fs.readFileSync(path.join(logsDir, f), 'utf-8'));
        return { id: f.replace('.json', ''), ...data.summary };
      } catch { return { id: f.replace('.json', ''), error: 'Failed to parse' }; }
    });
    res.json(logs);
  } catch {
    res.json([]);
  }
});

// Get specific run details
router.get('/:runId', (req, res) => {
  const logFile = path.join(logsDir, `${req.params.runId}.json`);
  if (!fs.existsSync(logFile)) return res.status(404).json({ error: 'Run not found' });
  res.json(JSON.parse(fs.readFileSync(logFile, 'utf-8')));
});

module.exports = router;
