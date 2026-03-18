/**
 * missingQuestionTracker.js — Tracks questions the bot couldn't answer
 * confidently, generates reports, and enables user feedback loops.
 */

const fs = require('fs');
const path = require('path');

const reportsDir = path.join(__dirname, '../../../data/reports');

class MissingQuestionTracker {
  constructor() {
    this.questions = [];
    this.runId = null;
    if (!fs.existsSync(reportsDir)) {
      fs.mkdirSync(reportsDir, { recursive: true });
    }
  }

  /**
   * Start tracking for a new run
   */
  startRun(runId) {
    this.runId = runId;
    this.questions = [];
  }

  /**
   * Record a question the bot couldn't answer
   */
  recordMissing(question, context = {}) {
    this.questions.push({
      question: question,
      pageUrl: context.pageUrl || '',
      jobTitle: context.jobTitle || '',
      company: context.company || '',
      fieldType: context.fieldType || 'text',
      selector: context.selector || '',
      aiAnswer: context.aiAnswer || null,
      aiConfidence: context.aiConfidence || 0,
      timestamp: new Date().toISOString()
    });
    console.log(`[MISSING] Recorded unanswered question: "${question}" (job: ${context.jobTitle || 'unknown'})`);
  }

  /**
   * Generate and save the missing info report for this run
   */
  generateReport() {
    if (this.questions.length === 0) {
      console.log('[MISSING] No missing questions to report');
      return null;
    }

    const date = new Date().toISOString().slice(0, 10);
    const filename = `missing-info-${date}-${this.runId || Date.now()}.json`;
    const report = {
      runId: this.runId,
      generatedAt: new Date().toISOString(),
      totalQuestions: this.questions.length,
      uniqueQuestions: this._getUniqueCount(),
      questions: this.questions
    };

    const filePath = path.join(reportsDir, filename);
    fs.writeFileSync(filePath, JSON.stringify(report, null, 2));
    console.log(`[MISSING] Report saved: ${filename} (${this.questions.length} questions)`);
    return report;
  }

  /**
   * Get aggregated missing questions across all reports
   */
  static getAggregated() {
    try {
      const files = fs.readdirSync(reportsDir)
        .filter(f => f.startsWith('missing-info'))
        .sort()
        .reverse();

      const questionMap = {};
      for (const file of files) {
        try {
          const report = JSON.parse(fs.readFileSync(path.join(reportsDir, file), 'utf-8'));
          for (const q of (report.questions || [])) {
            const key = q.question.toLowerCase().trim();
            if (!questionMap[key]) {
              questionMap[key] = {
                question: q.question,
                count: 0,
                jobs: [],
                companies: [],
                firstSeen: q.timestamp,
                lastSeen: q.timestamp,
                aiAnswer: q.aiAnswer,
                aiConfidence: q.aiConfidence
              };
            }
            questionMap[key].count++;
            if (q.jobTitle && !questionMap[key].jobs.includes(q.jobTitle)) {
              questionMap[key].jobs.push(q.jobTitle);
            }
            if (q.company && !questionMap[key].companies.includes(q.company)) {
              questionMap[key].companies.push(q.company);
            }
            questionMap[key].lastSeen = q.timestamp;
          }
        } catch {
          // Skip corrupt report files
        }
      }

      return Object.values(questionMap)
        .sort((a, b) => b.count - a.count);
    } catch {
      return [];
    }
  }

  _getUniqueCount() {
    const unique = new Set(this.questions.map(q => q.question.toLowerCase().trim()));
    return unique.size;
  }

  getCount() {
    return this.questions.length;
  }
}

module.exports = MissingQuestionTracker;
