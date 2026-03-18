const express = require('express');
const router = express.Router();
const multer = require('multer');
const path = require('path');
const fs = require('fs');

const resumeDir = path.join(__dirname, '../../../data/resumes');

const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, resumeDir),
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname);
    cb(null, `${req.params.profileId}${ext}`);
  }
});

const upload = multer({
  storage,
  fileFilter: (req, file, cb) => {
    const allowed = ['.pdf', '.docx', '.doc'];
    const ext = path.extname(file.originalname).toLowerCase();
    cb(null, allowed.includes(ext));
  },
  limits: { fileSize: 10 * 1024 * 1024 } // 10MB
});

// Upload resume for a job profile
router.post('/:profileId', upload.single('resume'), (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'No valid file uploaded' });
  res.json({ success: true, filename: req.file.filename, path: req.file.path });
});

// Download resume
router.get('/:profileId', (req, res) => {
  const files = fs.readdirSync(resumeDir).filter(f => f.startsWith(req.params.profileId));
  if (files.length === 0) return res.status(404).json({ error: 'No resume found' });
  res.sendFile(path.join(resumeDir, files[0]));
});

// Delete resume
router.delete('/:profileId', (req, res) => {
  const files = fs.readdirSync(resumeDir).filter(f => f.startsWith(req.params.profileId));
  files.forEach(f => fs.unlinkSync(path.join(resumeDir, f)));
  res.json({ success: true, deleted: files.length });
});

// List all resumes
router.get('/', (req, res) => {
  const files = fs.readdirSync(resumeDir).filter(f => !f.startsWith('.'));
  res.json(files);
});

module.exports = router;
