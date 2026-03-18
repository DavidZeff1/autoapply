const express = require('express');
const router = express.Router();
const fs = require('fs');
const path = require('path');

const playbooksDir = path.join(__dirname, '../../../data/playbooks');

// List all playbooks
router.get('/', (req, res) => {
  try {
    const files = fs.readdirSync(playbooksDir).filter(f => f.endsWith('.json'));
    const playbooks = files.map(f => {
      const data = JSON.parse(fs.readFileSync(path.join(playbooksDir, f), 'utf-8'));
      return { domain: f.replace('.json', ''), ...data.meta };
    });
    res.json(playbooks);
  } catch {
    res.json([]);
  }
});

// Get specific playbook
router.get('/:domain', (req, res) => {
  const file = path.join(playbooksDir, `${req.params.domain}.json`);
  if (!fs.existsSync(file)) return res.status(404).json({ error: 'Playbook not found' });
  res.json(JSON.parse(fs.readFileSync(file, 'utf-8')));
});

// Delete playbook (force re-learn)
router.delete('/:domain', (req, res) => {
  const file = path.join(playbooksDir, `${req.params.domain}.json`);
  if (fs.existsSync(file)) fs.unlinkSync(file);
  res.json({ success: true });
});

module.exports = router;
