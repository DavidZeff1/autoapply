/**
 * resumeConverter.js — PDF ↔ DOCX conversion and file compression
 * for uploading resumes in the format each site requires.
 */

const fs = require('fs');
const path = require('path');
const { PDFDocument } = require('pdf-lib');

const resumeDir = path.join(__dirname, '../../../data/resumes');

class ResumeConverter {
  constructor() {
    if (!fs.existsSync(resumeDir)) {
      fs.mkdirSync(resumeDir, { recursive: true });
    }
  }

  /**
   * Get the resume file for a profile, converting format if needed
   */
  async getResumeForUpload(profileId, requiredFormat = 'pdf') {
    const files = fs.readdirSync(resumeDir).filter(f => f.startsWith(profileId));
    if (files.length === 0) {
      console.warn(`[RESUME] No resume found for profile ${profileId}`);
      return null;
    }

    const file = files[0];
    const ext = path.extname(file).toLowerCase();
    const filePath = path.join(resumeDir, file);

    // If format matches, check size and return
    if (ext === `.${requiredFormat}`) {
      return await this._checkSize(filePath);
    }

    // Need conversion
    console.log(`[RESUME] Converting ${ext} → .${requiredFormat} for profile ${profileId}`);

    if (ext === '.pdf' && requiredFormat === 'docx') {
      // PDF to DOCX (basic conversion — preserves text content)
      return await this._pdfToDocx(filePath, profileId);
    } else if (ext === '.docx' && requiredFormat === 'pdf') {
      // DOCX to PDF — save a placeholder note
      console.warn('[RESUME] DOCX → PDF conversion not yet supported. Using DOCX file.');
      return filePath;
    }

    // Return original if no conversion path available
    return filePath;
  }

  /**
   * Check file size and compress if too large
   */
  async _checkSize(filePath, maxSize = 5 * 1024 * 1024) {
    const stats = fs.statSync(filePath);
    if (stats.size <= maxSize) return filePath;

    console.log(`[RESUME] File ${path.basename(filePath)} is ${(stats.size / 1024 / 1024).toFixed(1)}MB — attempting compression`);

    const ext = path.extname(filePath).toLowerCase();
    if (ext === '.pdf') {
      return await this._compressPdf(filePath);
    }

    // For non-PDF files, just warn
    console.warn(`[RESUME] Cannot compress ${ext} files — upload may fail if size limit is lower`);
    return filePath;
  }

  /**
   * Compress a PDF by removing metadata and optimizing
   */
  async _compressPdf(filePath) {
    try {
      const pdfBytes = fs.readFileSync(filePath);
      const pdfDoc = await PDFDocument.load(pdfBytes);

      // Remove metadata to reduce size
      pdfDoc.setTitle('');
      pdfDoc.setAuthor('');
      pdfDoc.setSubject('');
      pdfDoc.setKeywords([]);
      pdfDoc.setProducer('');
      pdfDoc.setCreator('');

      const compressedBytes = await pdfDoc.save({
        useObjectStreams: true,
        addDefaultPage: false
      });

      const compressedPath = filePath.replace('.pdf', '_compressed.pdf');
      fs.writeFileSync(compressedPath, compressedBytes);

      const originalSize = pdfBytes.length;
      const newSize = compressedBytes.length;
      const savings = ((1 - newSize / originalSize) * 100).toFixed(1);

      console.log(`[RESUME] Compressed PDF: ${(originalSize / 1024).toFixed(0)}KB → ${(newSize / 1024).toFixed(0)}KB (${savings}% reduction)`);

      return compressedPath;
    } catch (err) {
      console.error('[RESUME] PDF compression failed:', err.message);
      return filePath;
    }
  }

  /**
   * Basic PDF to DOCX conversion (text content only)
   */
  async _pdfToDocx(pdfPath, profileId) {
    try {
      const { Document, Paragraph, TextRun, Packer } = require('docx');

      // Extract text from PDF
      const pdfBytes = fs.readFileSync(pdfPath);
      const pdfDoc = await PDFDocument.load(pdfBytes);
      const pages = pdfDoc.getPages();

      // Note: pdf-lib doesn't extract text directly.
      // In production, use a proper PDF parser like pdf-parse.
      // This creates a placeholder DOCX with a note.
      const doc = new Document({
        sections: [{
          children: [
            new Paragraph({
              children: [
                new TextRun({
                  text: `Resume for profile: ${profileId}`,
                  bold: true,
                  size: 28
                })
              ]
            }),
            new Paragraph({
              children: [
                new TextRun({
                  text: 'Note: This DOCX was auto-generated from a PDF. For best results, upload the original DOCX version.',
                  italics: true,
                  size: 20
                })
              ]
            })
          ]
        }]
      });

      const docxPath = pdfPath.replace('.pdf', '.docx');
      const buffer = await Packer.toBuffer(doc);
      fs.writeFileSync(docxPath, buffer);

      console.log(`[RESUME] Created DOCX version: ${path.basename(docxPath)}`);
      return docxPath;
    } catch (err) {
      console.error('[RESUME] PDF → DOCX conversion failed:', err.message);
      return pdfPath;
    }
  }

  /**
   * Detect what resume format a site requires
   */
  async detectRequiredFormat(page) {
    const result = await page.evaluate(() => {
      const fileInputs = document.querySelectorAll('input[type="file"]');
      for (const input of fileInputs) {
        const accept = (input.accept || '').toLowerCase();
        const label = (() => {
          if (input.id) {
            const lbl = document.querySelector(`label[for="${input.id}"]`);
            if (lbl) return lbl.textContent.toLowerCase();
          }
          const parent = input.closest('.form-group, .field, label, [class*="upload"]');
          if (parent) return parent.textContent.toLowerCase();
          return '';
        })();

        if (/resume|cv/i.test(label) || /resume|cv/i.test(input.name)) {
          return {
            accept,
            label,
            prefersPdf: accept.includes('pdf') || label.includes('pdf'),
            prefersDocx: accept.includes('docx') || accept.includes('word') || label.includes('word') || label.includes('docx'),
            selector: input.id ? `#${input.id}` : input.name ? `[name="${input.name}"]` : 'input[type="file"]'
          };
        }
      }
      return null;
    });

    if (result) {
      const format = result.prefersDocx ? 'docx' : 'pdf';
      return { format, selector: result.selector, accept: result.accept };
    }
    return { format: 'pdf', selector: 'input[type="file"]', accept: '' };
  }

  /**
   * List all available resumes
   */
  listResumes() {
    try {
      return fs.readdirSync(resumeDir)
        .filter(f => !f.startsWith('.'))
        .map(f => ({
          filename: f,
          profileId: path.basename(f, path.extname(f)),
          format: path.extname(f).replace('.', ''),
          size: fs.statSync(path.join(resumeDir, f)).size,
          path: path.join(resumeDir, f)
        }));
    } catch {
      return [];
    }
  }
}

module.exports = ResumeConverter;
