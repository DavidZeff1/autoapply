const express = require('express');
const router = express.Router();
const fs = require('fs');
const path = require('path');

const appliedPath = path.join(__dirname, '../../../data/applied.json');

function readApplied() {
  try {
    return JSON.parse(fs.readFileSync(appliedPath, 'utf-8'));
  } catch {
    return [];
  }
}

function writeApplied(data) {
  fs.writeFileSync(appliedPath, JSON.stringify(data, null, 2));
}

// List all applied jobs
router.get('/', (req, res) => {
  res.json(readApplied());
});

// Update status of an applied job
router.patch('/:id', (req, res) => {
  const applied = readApplied();
  const job = applied.find(j => j.id === req.params.id);
  if (!job) return res.status(404).json({ error: 'Job not found' });
  Object.assign(job, req.body);
  writeApplied(applied);
  res.json({ success: true });
});

// Delete an applied job record
router.delete('/:id', (req, res) => {
  let applied = readApplied();
  applied = applied.filter(j => j.id !== req.params.id);
  writeApplied(applied);
  res.json({ success: true });
});

module.exports = router;
