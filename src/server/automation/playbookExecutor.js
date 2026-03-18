/**
 * playbookExecutor.js — Executes a previously learned playbook
 * to complete an application flow without needing AI analysis.
 */

class PlaybookExecutor {
  constructor(page, humanBehavior, formFiller) {
    this.page = page;
    this.human = humanBehavior;
    this.formFiller = formFiller;
    this.currentStep = 0;
    this.errors = [];
  }

  /**
   * Execute a full playbook
   * Returns { success: boolean, stepsCompleted: number, errors: array }
   */
  async execute(playbook) {
    const steps = playbook.steps || [];
    console.log(`[PLAYBOOK-EXEC] Starting playbook with ${steps.length} steps`);

    for (const step of steps) {
      try {
        await this._executeStep(step);
        this.currentStep++;
        console.log(`[PLAYBOOK-EXEC] Step ${this.currentStep}/${steps.length}: ${step.type} — ${step.description || step.selector || ''}`);
      } catch (err) {
        console.error(`[PLAYBOOK-EXEC] Step ${this.currentStep + 1} failed:`, err.message);
        this.errors.push({
          step: this.currentStep,
          type: step.type,
          error: err.message,
          selector: step.selector
        });

        // For navigation and click errors, try to recover
        if (step.type === 'navigation' || step.type === 'click') {
          const recovered = await this._tryRecover(step);
          if (!recovered) {
            return {
              success: false,
              stepsCompleted: this.currentStep,
              totalSteps: steps.length,
              errors: this.errors
            };
          }
        }
      }
    }

    return {
      success: this.errors.length === 0,
      stepsCompleted: this.currentStep,
      totalSteps: steps.length,
      errors: this.errors
    };
  }

  async _executeStep(step) {
    switch (step.type) {
      case 'navigation':
        await this.page.goto(step.url, { waitUntil: 'domcontentloaded', timeout: 30000 });
        await this.human.randomDelay(1000, 3000);
        break;

      case 'click':
        await this.human.humanClick(this.page, step.selector);
        await this.page.waitForLoadState('domcontentloaded', { timeout: 10000 }).catch(() => {});
        break;

      case 'fill':
        if (step.valueType && this.formFiller) {
          const value = this.formFiller._getNestedValue(
            this.formFiller.personalInfo,
            step.valueType
          );
          if (value) {
            await this.human.humanType(this.page, step.selector, String(value));
          }
        }
        break;

      case 'select':
        if (step.valueType && this.formFiller) {
          const value = this.formFiller._getNestedValue(
            this.formFiller.personalInfo,
            step.valueType
          );
          if (value) {
            await this.human.humanSelect(this.page, step.selector, String(value));
          }
        }
        break;

      case 'upload':
        // File upload handled by the engine based on step.fileType
        break;

      case 'wait':
        await this.human.randomDelay(
          step.duration || 1000,
          (step.duration || 1000) * 1.5
        );
        break;

      default:
        console.warn(`[PLAYBOOK-EXEC] Unknown step type: ${step.type}`);
    }
  }

  /**
   * Try to recover from a failed step by looking for alternative selectors
   */
  async _tryRecover(step) {
    console.log(`[PLAYBOOK-EXEC] Attempting recovery for step: ${step.type}`);

    if (step.type === 'click') {
      // Try finding the button by text content
      const alternatives = [
        `button:has-text("${step.description || ''}")`,
        `a:has-text("${step.description || ''}")`,
        `[role="button"]:has-text("${step.description || ''}")`,
      ];

      for (const alt of alternatives) {
        try {
          const el = await this.page.$(alt);
          if (el && await el.isVisible()) {
            await this.human.humanClick(this.page, alt);
            console.log(`[PLAYBOOK-EXEC] Recovered with alternative selector: ${alt}`);
            return true;
          }
        } catch { /* continue trying */ }
      }
    }

    return false;
  }

  getProgress() {
    return {
      currentStep: this.currentStep,
      errors: this.errors.length
    };
  }
}

module.exports = PlaybookExecutor;
