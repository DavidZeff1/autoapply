/**
 * humanBehavior.js — Simulates human-like browser interactions
 * Randomized delays, mouse movements, scrolling, and typing patterns
 * to avoid bot detection on job application sites.
 */

const os = require("os");

const DEFAULT_CONFIG = {
  minDelay: 2000,
  maxDelay: 7000,
  breakBetweenApps: 60000,
  typingMinDelay: 30,
  typingMaxDelay: 120,
  scrollMinDistance: 100,
  scrollMaxDistance: 400,
};

class HumanBehavior {
  constructor(config = {}) {
    this.config = { ...DEFAULT_CONFIG, ...config };
    this.actionCount = 0;
  }

  /**
   * Wait a random human-like duration between actions
   */
  async randomDelay(min, max) {
    const lo = min || this.config.minDelay;
    const hi = max || this.config.maxDelay;
    const delay = Math.floor(Math.random() * (hi - lo) + lo);
    await new Promise((r) => setTimeout(r, delay));
    return delay;
  }

  /**
   * Simulate human typing with variable speed per character
   */
  async humanType(page, selector, text, opts = {}) {
    const element = await page.waitForSelector(selector, { timeout: 10000 });
    await element.click();
    await this.randomDelay(200, 500);

    // Clear existing text (platform-aware)
    if (opts.clear !== false) {
      const modifier = os.platform() === "darwin" ? "Meta" : "Control";
      await page.keyboard.down(modifier);
      await page.keyboard.press("a");
      await page.keyboard.up(modifier);
      await this.randomDelay(50, 150);
      await page.keyboard.press("Backspace");
      await this.randomDelay(100, 300);
    }

    // Type character by character with variable speed
    for (const char of text) {
      await page.keyboard.type(char, {
        delay: this._randomInt(
          this.config.typingMinDelay,
          this.config.typingMaxDelay,
        ),
      });
      // Occasional pause mid-typing (like thinking)
      if (Math.random() < 0.05) {
        await this.randomDelay(300, 800);
      }
    }
    this.actionCount++;
  }

  /**
   * Click an element with human-like mouse movement
   */
  async humanClick(page, selector, opts = {}) {
    const element = await page.waitForSelector(selector, {
      timeout: opts.timeout || 10000,
    });
    const box = await element.boundingBox();
    if (!box) throw new Error(`Element ${selector} has no bounding box`);

    // Move to a random position within the element (not always center)
    const targetX = box.x + box.width * (0.2 + Math.random() * 0.6);
    const targetY = box.y + box.height * (0.2 + Math.random() * 0.6);

    // Move mouse with some curve/steps
    await this._moveMouseHumanly(page, targetX, targetY);
    await this.randomDelay(50, 200);

    // Click
    await page.mouse.click(targetX, targetY);
    this.actionCount++;
    await this.randomDelay(300, 800);
  }

  /**
   * Scroll the page like a human would
   */
  async humanScroll(page, direction = "down", distance) {
    const scrollDistance =
      distance ||
      this._randomInt(
        this.config.scrollMinDistance,
        this.config.scrollMaxDistance,
      );
    const steps = this._randomInt(3, 8);
    const stepSize = scrollDistance / steps;

    for (let i = 0; i < steps; i++) {
      await page.mouse.wheel(0, direction === "down" ? stepSize : -stepSize);
      await this.randomDelay(50, 150);
    }
    this.actionCount++;
    await this.randomDelay(500, 1500);
  }

  /**
   * Random scroll to simulate reading the page
   */
  async readPage(page) {
    const scrolls = this._randomInt(2, 5);
    for (let i = 0; i < scrolls; i++) {
      await this.humanScroll(page, "down");
      await this.randomDelay(1000, 3000); // "reading" time
    }
  }

  /**
   * Take a break between applications (longer pause)
   */
  async takeBreak() {
    const breakTime = this.config.breakBetweenApps * (0.5 + Math.random());
    console.log(
      `[HUMAN] Taking a ${Math.round(breakTime / 1000)}s break between applications`,
    );
    await new Promise((r) => setTimeout(r, breakTime));
  }

  /**
   * Vary behavior speed throughout the session (fatigue simulation)
   */
  adjustForFatigue() {
    // After many actions, slow down slightly (human fatigue)
    if (this.actionCount > 50) {
      this.config.minDelay = Math.min(this.config.minDelay * 1.1, 5000);
      this.config.maxDelay = Math.min(this.config.maxDelay * 1.1, 12000);
    }
  }

  /**
   * Select a dropdown option with human-like behavior
   */
  async humanSelect(page, selector, value) {
    await this.humanClick(page, selector);
    await this.randomDelay(200, 500);
    await page.selectOption(selector, value);
    this.actionCount++;
    await this.randomDelay(300, 700);
  }

  /**
   * Upload a file with realistic timing
   */
  async humanUpload(page, selector, filePath) {
    const input = await page.waitForSelector(selector, { timeout: 10000 });
    await input.setInputFiles(filePath);
    this.actionCount++;
    await this.randomDelay(1000, 3000); // wait like a human would after upload
  }

  /**
   * Move mouse in a human-like curve to target position
   */
  async _moveMouseHumanly(page, targetX, targetY) {
    const steps = this._randomInt(5, 15);
    // Use last known position or a nearby point (not random across screen)
    if (!this._lastMousePos) {
      this._lastMousePos = {
        x: this._randomInt(200, 600),
        y: this._randomInt(200, 400),
      };
    }
    const currentPos = { ...this._lastMousePos };

    for (let i = 1; i <= steps; i++) {
      const progress = i / steps;
      // Add slight curve with bezier-like interpolation
      const wobbleX = (Math.random() - 0.5) * 10;
      const wobbleY = (Math.random() - 0.5) * 10;
      const x = currentPos.x + (targetX - currentPos.x) * progress + wobbleX;
      const y = currentPos.y + (targetY - currentPos.y) * progress + wobbleY;
      await page.mouse.move(x, y);
      await new Promise((r) => setTimeout(r, this._randomInt(5, 25)));
    }
    // Final precise move
    await page.mouse.move(targetX, targetY);
    this._lastMousePos = { x: targetX, y: targetY };
  }

  _randomInt(min, max) {
    return Math.floor(Math.random() * (max - min + 1) + min);
  }

  /**
   * Reset action counter (call at start of each run)
   */
  reset() {
    this.actionCount = 0;
    this._lastMousePos = null;
    // Properly reset delays to defaults, ignoring any fatigue inflation
    this.config.minDelay = DEFAULT_CONFIG.minDelay;
    this.config.maxDelay = DEFAULT_CONFIG.maxDelay;
  }
}

module.exports = HumanBehavior;
