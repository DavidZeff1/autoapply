/**
 * popupDismisser.js — Auto-dismisses popups, overlays, cookie banners,
 * chat widgets, notification prompts, and modal dialogs.
 */

// Common selectors for various popup types
const COOKIE_SELECTORS = [
  "#onetrust-accept-btn-handler",
  '[id*="cookie"] button[class*="accept"]',
  '[id*="cookie"] button[class*="agree"]',
  '[class*="cookie"] button[class*="accept"]',
  '[class*="cookie-banner"] button',
  '[data-testid="cookie-accept"]',
  "#CybotCookiebotDialogBodyLevelButtonLevelOptinAllowAll",
  ".cc-btn.cc-allow",
  ".cc-accept",
  "#accept-cookie",
  'button[aria-label="Accept cookies"]',
  'button[aria-label="Accept all cookies"]',
  '[class*="consent"] button[class*="accept"]',
  '[class*="gdpr"] button[class*="accept"]',
  '[id*="gdpr"] button[class*="accept"]',
];

const POPUP_CLOSE_SELECTORS = [
  '[class*="modal"] [class*="close"]',
  '[class*="popup"] [class*="close"]',
  '[class*="overlay"] [class*="close"]',
  '[class*="dialog"] [class*="close"]',
  '[aria-label="Close"]',
  '[aria-label="Dismiss"]',
  'button[class*="dismiss"]',
  '[class*="notification"] [class*="close"]',
  '[class*="banner"] [class*="close"]',
  ".modal .close",
  ".popup-close",
  '[data-dismiss="modal"]',
  "button.close-btn",
];

const CHAT_WIDGET_SELECTORS = [
  '#drift-widget-container [class*="close"]',
  '[class*="intercom"] [class*="close"]',
  '[class*="crisp"] [class*="close"]',
  '[class*="zendesk"] [class*="close"]',
  '[class*="chat-widget"] [class*="close"]',
  '[class*="livechat"] [class*="close"]',
  'iframe[title*="chat"]',
];

const NOTIFICATION_SELECTORS = [
  '[class*="push-notification"] [class*="close"]',
  '[class*="notification-banner"] [class*="close"]',
  'button[class*="deny"]', // Deny push notification prompts
  '[class*="newsletter"] [class*="close"]',
  '[class*="subscribe"] [class*="close"]',
];

class PopupDismisser {
  constructor(page) {
    this.page = page;
    this.dismissed = [];
    this._dialogHandlerSet = false;
  }

  /**
   * Run all dismissal strategies in sequence
   */
  async dismissAll() {
    const results = [];
    results.push(...(await this._trySelectors("cookie", COOKIE_SELECTORS)));
    results.push(...(await this._trySelectors("popup", POPUP_CLOSE_SELECTORS)));
    results.push(...(await this._trySelectors("chat", CHAT_WIDGET_SELECTORS)));
    results.push(
      ...(await this._trySelectors("notification", NOTIFICATION_SELECTORS)),
    );
    results.push(...(await this._handleBrowserDialogs()));
    results.push(...(await this._handleIframeOverlays()));
    this.dismissed.push(...results);
    return results;
  }

  /**
   * Quick scan — only dismiss cookie banners and blocking overlays
   */
  async dismissBlocking() {
    const results = [];
    results.push(...(await this._trySelectors("cookie", COOKIE_SELECTORS)));
    results.push(...(await this._dismissBlockingOverlays()));
    this.dismissed.push(...results);
    return results;
  }

  /**
   * Try clicking each selector, silently skip if not found
   */
  async _trySelectors(category, selectors) {
    const results = [];
    for (const selector of selectors) {
      try {
        const el = await this.page.$(selector);
        if (el) {
          const isVisible = await el.isVisible();
          if (isVisible) {
            await el.click({ timeout: 2000 });
            results.push({ category, selector, success: true });
            console.log(`[POPUP] Dismissed ${category}: ${selector}`);
            await new Promise((r) => setTimeout(r, 500));
          }
        }
      } catch {
        // Element not clickable or gone — that's fine
      }
    }
    return results;
  }

  /**
   * Handle any browser-level dialogs (alert, confirm, prompt)
   */
  async _handleBrowserDialogs() {
    const results = [];
    // Only register the listener once per PopupDismisser instance
    if (!this._dialogHandlerSet) {
      this._dialogHandlerSet = true;
      this.page.on("dialog", async (dialog) => {
        console.log(
          `[POPUP] Browser dialog dismissed: ${dialog.type()} — "${dialog.message()}"`,
        );
        await dialog.dismiss();
      });
    }
    return results;
  }

  /**
   * Find and dismiss overlays that are blocking the page content
   */
  async _dismissBlockingOverlays() {
    const results = [];
    try {
      // Find elements with high z-index that cover the viewport
      const overlays = await this.page.evaluate(() => {
        const found = [];
        const elements = document.querySelectorAll("div, section, aside");
        for (const el of elements) {
          const style = window.getComputedStyle(el);
          const zIndex = parseInt(style.zIndex) || 0;
          const position = style.position;
          const rect = el.getBoundingClientRect();

          if (
            zIndex > 100 &&
            (position === "fixed" || position === "absolute") &&
            rect.width > window.innerWidth * 0.5 &&
            rect.height > window.innerHeight * 0.3
          ) {
            // Look for close button inside
            const closeBtn = el.querySelector(
              'button[class*="close"], [class*="close"], [aria-label="Close"], button[class*="dismiss"]',
            );
            if (closeBtn) {
              found.push({ hasClose: true, selector: null });
              closeBtn.click();
            } else {
              // Try hiding the overlay directly
              el.style.display = "none";
              found.push({ hasClose: false, hidden: true });
            }
          }
        }
        return found;
      });

      if (overlays.length > 0) {
        results.push({
          category: "blocking-overlay",
          count: overlays.length,
          success: true,
        });
        console.log(`[POPUP] Dismissed ${overlays.length} blocking overlay(s)`);
      }
    } catch (err) {
      // Page might have navigated
    }
    return results;
  }

  /**
   * Handle chat widget iframes
   */
  async _handleIframeOverlays() {
    const results = [];
    try {
      for (const selector of CHAT_WIDGET_SELECTORS) {
        const iframe = await this.page.$(
          `iframe${selector.includes("iframe") ? "" : ":has(" + selector + ")"}`,
        );
        if (iframe) {
          // Try to minimize or hide the iframe
          await this.page.evaluate(
            (sel) => {
              const el = document.querySelector(sel);
              if (el) el.style.display = "none";
            },
            selector.includes("iframe") ? selector : `iframe`,
          );
          results.push({ category: "iframe-widget", success: true });
        }
      }
    } catch {
      // Ignore iframe access issues
    }
    return results;
  }

  /**
   * Set up a persistent observer to dismiss new popups as they appear
   */
  async setupAutoObserver() {
    await this.page.evaluate(() => {
      const observer = new MutationObserver((mutations) => {
        for (const mutation of mutations) {
          for (const node of mutation.addedNodes) {
            if (node.nodeType !== 1) continue;
            const style = window.getComputedStyle(node);
            const zIndex = parseInt(style.zIndex) || 0;
            if (zIndex > 500 && style.position === "fixed") {
              const closeBtn = node.querySelector(
                'button[class*="close"], [aria-label="Close"], [class*="dismiss"]',
              );
              if (closeBtn) {
                setTimeout(() => closeBtn.click(), 1000);
              }
            }
          }
        }
      });
      observer.observe(document.body, { childList: true, subtree: true });
    });
  }

  getReport() {
    return this.dismissed;
  }
}

module.exports = PopupDismisser;
