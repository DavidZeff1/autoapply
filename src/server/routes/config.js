const express = require('express');
const router = express.Router();
const fs = require('fs');
const path = require('path');

const configPath = path.join(__dirname, '../../../data/config.json');

function readConfig() {
  try {
    return JSON.parse(fs.readFileSync(configPath, 'utf-8'));
  } catch {
    return {};
  }
}

function writeConfig(config) {
  fs.writeFileSync(configPath, JSON.stringify(config, null, 2));
}

// GET full config
router.get('/', (req, res) => {
  res.json(readConfig());
});

// PUT update config (deep merge)
router.put('/', (req, res) => {
  try {
    const current = readConfig();
    const updated = deepMerge(current, req.body);
    writeConfig(updated);
    res.json({ success: true, config: updated });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// PATCH update a specific section
router.patch('/:section', (req, res) => {
  try {
    const config = readConfig();
    if (req.params.section === 'personalInfo') {
      config.personalInfo = deepMerge(config.personalInfo || {}, req.body);
    } else if (req.params.section === 'jobProfiles') {
      config.jobProfiles = req.body;
    } else if (req.params.section === 'siteCredentials') {
      config.siteCredentials = deepMerge(config.siteCredentials || {}, req.body);
    } else if (req.params.section === 'settings') {
      config.settings = deepMerge(config.settings || {}, req.body);
    } else {
      return res.status(400).json({ error: `Unknown section: ${req.params.section}` });
    }
    writeConfig(config);
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

function deepMerge(target, source) {
  const result = { ...target };
  for (const key of Object.keys(source)) {
    if (source[key] && typeof source[key] === 'object' && !Array.isArray(source[key])) {
      result[key] = deepMerge(result[key] || {}, source[key]);
    } else {
      result[key] = source[key];
    }
  }
  return result;
}

module.exports = router;
