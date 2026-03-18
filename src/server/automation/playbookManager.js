/**
 * playbookManager.js — Manages learned application flow playbooks.
 * Stores step-by-step instructions per domain so the bot can reuse
 * flows on subsequent visits without AI analysis.
 */

const fs = require('fs');
const path = require('path');

const playbooksDir = path.join(__dirname, '../../../data/playbooks');

class PlaybookManager {
  constructor() {
    if (!fs.existsSync(playbooksDir)) {
      fs.mkdirSync(playbooksDir, { recursive: true });
    }
  }

  /**
   * Check if a playbook exists for a given domain
   */
  hasPlaybook(domain) {
    const normalized = this._normalizeDomain(domain);
    return fs.existsSync(path.join(playbooksDir, `${normalized}.json`));
  }

  /**
   * Get a playbook for a domain
   */
  getPlaybook(domain) {
    const normalized = this._normalizeDomain(domain);
    const file = path.join(playbooksDir, `${normalized}.json`);
    if (!fs.existsSync(file)) return null;
    try {
      return JSON.parse(fs.readFileSync(file, 'utf-8'));
    } catch {
      return null;
    }
  }

  /**
   * Save a new playbook learned from a successful application
   */
  savePlaybook(domain, playbook) {
    const normalized = this._normalizeDomain(domain);
    const file = path.join(playbooksDir, `${normalized}.json`);

    const data = {
      meta: {
        domain: normalized,
        createdAt: new Date().toISOString(),
        lastUsed: new Date().toISOString(),
        successCount: 1,
        failCount: 0,
        steps: playbook.steps?.length || 0,
        version: 1
      },
      steps: playbook.steps || [],
      formMap: playbook.formMap || {},
      navigation: playbook.navigation || {},
      notes: playbook.notes || ''
    };

    fs.writeFileSync(file, JSON.stringify(data, null, 2));
    console.log(`[PLAYBOOK] Saved playbook for ${normalized} (${data.meta.steps} steps)`);
    return data;
  }

  /**
   * Update playbook after successful use (increment counter, update timestamp)
   */
  markSuccess(domain) {
    const playbook = this.getPlaybook(domain);
    if (!playbook) return;
    playbook.meta.lastUsed = new Date().toISOString();
    playbook.meta.successCount = (playbook.meta.successCount || 0) + 1;
    const file = path.join(playbooksDir, `${this._normalizeDomain(domain)}.json`);
    fs.writeFileSync(file, JSON.stringify(playbook, null, 2));
  }

  /**
   * Record a failure (if too many, the playbook auto-invalidates)
   */
  markFailure(domain, error) {
    const playbook = this.getPlaybook(domain);
    if (!playbook) return;
    playbook.meta.failCount = (playbook.meta.failCount || 0) + 1;
    playbook.meta.lastError = error;
    playbook.meta.lastErrorAt = new Date().toISOString();

    // If failure rate is too high, invalidate playbook
    const total = playbook.meta.successCount + playbook.meta.failCount;
    if (total > 3 && playbook.meta.failCount / total > 0.5) {
      console.log(`[PLAYBOOK] Invalidating unreliable playbook for ${domain}`);
      playbook.meta.invalid = true;
    }

    const file = path.join(playbooksDir, `${this._normalizeDomain(domain)}.json`);
    fs.writeFileSync(file, JSON.stringify(playbook, null, 2));
  }

  /**
   * Delete a playbook (force re-learning)
   */
  deletePlaybook(domain) {
    const file = path.join(playbooksDir, `${this._normalizeDomain(domain)}.json`);
    if (fs.existsSync(file)) {
      fs.unlinkSync(file);
      console.log(`[PLAYBOOK] Deleted playbook for ${domain}`);
    }
  }

  /**
   * List all playbooks
   */
  listPlaybooks() {
    try {
      return fs.readdirSync(playbooksDir)
        .filter(f => f.endsWith('.json'))
        .map(f => {
          try {
            const data = JSON.parse(fs.readFileSync(path.join(playbooksDir, f), 'utf-8'));
            return data.meta;
          } catch {
            return { domain: f.replace('.json', ''), error: 'parse-error' };
          }
        });
    } catch {
      return [];
    }
  }

  /**
   * Record a step during application flow (for building new playbooks)
   */
  createRecorder(domain) {
    return new PlaybookRecorder(domain);
  }

  _normalizeDomain(domain) {
    return domain.replace(/^(https?:\/\/)?(www\.)?/, '').replace(/\//g, '_').replace(/[^a-zA-Z0-9._-]/g, '');
  }
}

/**
 * Records steps during a live application to build a playbook
 */
class PlaybookRecorder {
  constructor(domain) {
    this.domain = domain;
    this.steps = [];
    this.formMap = {};
    this.startTime = Date.now();
  }

  recordStep(step) {
    this.steps.push({
      index: this.steps.length,
      timestamp: Date.now() - this.startTime,
      ...step
    });
  }

  recordNavigation(url, action) {
    this.recordStep({
      type: 'navigation',
      url,
      action: action || 'navigate'
    });
  }

  recordClick(selector, description) {
    this.recordStep({
      type: 'click',
      selector,
      description
    });
  }

  recordFill(selector, fieldLabel, valueType) {
    this.recordStep({
      type: 'fill',
      selector,
      fieldLabel,
      valueType  // e.g., 'identity.firstName', 'professional.currentTitle'
    });
    this.formMap[selector] = { fieldLabel, valueType };
  }

  recordSelect(selector, fieldLabel, valueType) {
    this.recordStep({
      type: 'select',
      selector,
      fieldLabel,
      valueType
    });
    this.formMap[selector] = { fieldLabel, valueType };
  }

  recordUpload(selector, fileType) {
    this.recordStep({
      type: 'upload',
      selector,
      fileType
    });
  }

  recordWait(duration, reason) {
    this.recordStep({
      type: 'wait',
      duration,
      reason
    });
  }

  toPlaybook() {
    return {
      steps: this.steps,
      formMap: this.formMap,
      navigation: {
        totalPages: this.steps.filter(s => s.type === 'navigation').length,
        totalFields: Object.keys(this.formMap).length,
        duration: Date.now() - this.startTime
      },
      notes: `Auto-recorded on ${new Date().toISOString()}`
    };
  }
}

module.exports = PlaybookManager;
