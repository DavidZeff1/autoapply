/**
 * duplicateTracker.js — Prevents applying to the same job twice.
 * Checks applied.json before each application. Supports exact URL
 * matching and fuzzy title+company matching for reposted jobs.
 */

const fs = require('fs');
const path = require('path');

const appliedPath = path.join(__dirname, '../../../data/applied.json');

class DuplicateTracker {
  constructor() {
    this.applied = this._load();
  }

  _load() {
    try {
      return JSON.parse(fs.readFileSync(appliedPath, 'utf-8'));
    } catch {
      return [];
    }
  }

  _save() {
    fs.writeFileSync(appliedPath, JSON.stringify(this.applied, null, 2));
  }

  /**
   * Check if a job has already been applied to.
   * Returns { isDuplicate: bool, reason: string, matchedJob: object|null }
   */
  check(job) {
    // 1. Exact URL match
    if (job.url) {
      const normalizedUrl = this._normalizeUrl(job.url);
      const urlMatch = this.applied.find(a => this._normalizeUrl(a.url) === normalizedUrl);
      if (urlMatch) {
        return {
          isDuplicate: true,
          reason: 'Exact URL match',
          matchedJob: urlMatch
        };
      }
    }

    // 2. Exact title + company match
    if (job.title && job.company) {
      const exactMatch = this.applied.find(a =>
        a.title?.toLowerCase().trim() === job.title.toLowerCase().trim() &&
        a.company?.toLowerCase().trim() === job.company.toLowerCase().trim()
      );
      if (exactMatch) {
        return {
          isDuplicate: true,
          reason: 'Exact title + company match',
          matchedJob: exactMatch
        };
      }
    }

    // 3. Fuzzy matching — same company, similar title
    if (job.title && job.company) {
      const fuzzyMatch = this.applied.find(a => {
        if (!a.company || !a.title) return false;
        const companyMatch = this._fuzzyCompare(a.company, job.company) > 0.85;
        const titleMatch = this._fuzzyCompare(a.title, job.title) > 0.75;
        return companyMatch && titleMatch;
      });
      if (fuzzyMatch) {
        return {
          isDuplicate: true,
          reason: `Fuzzy match (similar title at same company): "${fuzzyMatch.title}" at ${fuzzyMatch.company}`,
          matchedJob: fuzzyMatch
        };
      }
    }

    return { isDuplicate: false, reason: null, matchedJob: null };
  }

  /**
   * Record a successful application
   */
  record(job) {
    const entry = {
      id: `app-${Date.now()}-${Math.random().toString(36).substr(2, 6)}`,
      title: job.title || 'Unknown',
      company: job.company || 'Unknown',
      url: job.url || '',
      location: job.location || '',
      source: job.source || 'unknown', // linkedin, indeed, glassdoor
      status: 'applied',
      appliedAt: new Date().toISOString(),
      relevanceScore: job.relevanceScore || null,
      coverLetterGenerated: job.coverLetterGenerated || false,
      notes: job.notes || ''
    };
    this.applied.push(entry);
    this._save();
    console.log(`[TRACKER] Recorded application: "${entry.title}" at ${entry.company}`);
    return entry;
  }

  /**
   * Get stats for current session
   */
  getStats() {
    const now = new Date();
    const today = this.applied.filter(a => {
      const d = new Date(a.appliedAt);
      return d.toDateString() === now.toDateString();
    });
    return {
      total: this.applied.length,
      today: today.length,
      byStatus: this._countByField('status'),
      bySource: this._countByField('source')
    };
  }

  _countByField(field) {
    const counts = {};
    this.applied.forEach(a => {
      const val = a[field] || 'unknown';
      counts[val] = (counts[val] || 0) + 1;
    });
    return counts;
  }

  /**
   * Normalize URL for comparison (strip tracking params, trailing slashes, etc.)
   */
  _normalizeUrl(url) {
    if (!url) return '';
    try {
      const u = new URL(url);
      // Remove common tracking parameters
      const trackingParams = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'ref', 'fbclid', 'gclid', 'source', 'refId'];
      trackingParams.forEach(p => u.searchParams.delete(p));
      // Normalize path
      let path = u.pathname.replace(/\/+$/, '').toLowerCase();
      return `${u.hostname}${path}${u.searchParams.toString() ? '?' + u.searchParams.toString() : ''}`;
    } catch {
      return url.toLowerCase().trim();
    }
  }

  /**
   * Simple fuzzy string comparison (Dice coefficient)
   * Returns similarity score 0-1
   */
  _fuzzyCompare(str1, str2) {
    const s1 = str1.toLowerCase().trim();
    const s2 = str2.toLowerCase().trim();
    if (s1 === s2) return 1;

    const bigrams1 = this._getBigrams(s1);
    const bigrams2 = this._getBigrams(s2);

    let intersection = 0;
    const used = new Set();
    for (const b1 of bigrams1) {
      for (let i = 0; i < bigrams2.length; i++) {
        if (!used.has(i) && b1 === bigrams2[i]) {
          intersection++;
          used.add(i);
          break;
        }
      }
    }

    return (2 * intersection) / (bigrams1.length + bigrams2.length);
  }

  _getBigrams(str) {
    const bigrams = [];
    for (let i = 0; i < str.length - 1; i++) {
      bigrams.push(str.substring(i, i + 2));
    }
    return bigrams;
  }

  /**
   * Reload from disk (useful if external process updated the file)
   */
  reload() {
    this.applied = this._load();
  }
}

module.exports = DuplicateTracker;
