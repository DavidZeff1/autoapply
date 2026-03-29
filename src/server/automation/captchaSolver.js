/**
 * captchaSolver.js — CAPTCHA detection and solving via external services.
 * Supports 2Captcha and Anti-Captcha APIs.
 */

const https = require("https");

class CaptchaSolver {
  constructor(config = {}) {
    this.provider = config.captchaProvider || "";
    this.apiKey = config.captchaApiKey || "";
    this.baseUrl =
      this.provider === "2captcha"
        ? "https://2captcha.com"
        : "https://api.anti-captcha.com";
  }

  isConfigured() {
    return !!(this.provider && this.apiKey);
  }

  /**
   * Detect if the page has a CAPTCHA
   */
  async detect(page) {
    const result = await page.evaluate(() => {
      const html = document.documentElement.innerHTML.toLowerCase();

      // reCAPTCHA v2
      const hasRecaptchaV2 = !!document.querySelector(
        '.g-recaptcha, [data-sitekey], iframe[src*="recaptcha"]',
      );
      // reCAPTCHA v3 (invisible)
      const hasRecaptchaV3 =
        html.includes("grecaptcha.execute") ||
        html.includes("recaptcha/api.js?render=");
      // hCaptcha
      const hasHCaptcha = !!document.querySelector(
        '.h-captcha, [data-hcaptcha-sitekey], iframe[src*="hcaptcha"]',
      );
      // Image CAPTCHA
      const hasImageCaptcha = !!document.querySelector(
        'img[alt*="captcha"], img[src*="captcha"], [class*="captcha"] img',
      );
      // FunCaptcha
      const hasFunCaptcha = !!document.querySelector(
        "#funcaptcha, [data-public-key]",
      );

      let sitekey = "";
      const recaptchaEl = document.querySelector("[data-sitekey]");
      if (recaptchaEl) sitekey = recaptchaEl.getAttribute("data-sitekey");
      const hcaptchaEl = document.querySelector("[data-hcaptcha-sitekey]");
      if (hcaptchaEl)
        sitekey = hcaptchaEl.getAttribute("data-hcaptcha-sitekey");

      return {
        detected:
          hasRecaptchaV2 ||
          hasRecaptchaV3 ||
          hasHCaptcha ||
          hasImageCaptcha ||
          hasFunCaptcha,
        type: hasRecaptchaV2
          ? "recaptcha-v2"
          : hasRecaptchaV3
            ? "recaptcha-v3"
            : hasHCaptcha
              ? "hcaptcha"
              : hasImageCaptcha
                ? "image"
                : hasFunCaptcha
                  ? "funcaptcha"
                  : "none",
        sitekey,
      };
    });

    if (result.detected) {
      console.log(
        `[CAPTCHA] Detected ${result.type} CAPTCHA${result.sitekey ? ` (sitekey: ${result.sitekey.substring(0, 20)}...)` : ""}`,
      );
    }

    return result;
  }

  /**
   * Solve a detected CAPTCHA
   */
  async solve(page, captchaInfo) {
    if (!this.isConfigured()) {
      console.warn(
        "[CAPTCHA] No CAPTCHA solving service configured — skipping",
      );
      return { solved: false, reason: "not-configured" };
    }

    const pageUrl = page.url();

    try {
      switch (captchaInfo.type) {
        case "recaptcha-v2":
          return await this._solveRecaptchaV2(
            page,
            captchaInfo.sitekey,
            pageUrl,
          );
        case "recaptcha-v3":
          return await this._solveRecaptchaV3(
            page,
            captchaInfo.sitekey,
            pageUrl,
          );
        case "hcaptcha":
          return await this._solveHCaptcha(page, captchaInfo.sitekey, pageUrl);
        case "image":
          return await this._solveImageCaptcha(page);
        default:
          return {
            solved: false,
            reason: `Unsupported CAPTCHA type: ${captchaInfo.type}`,
          };
      }
    } catch (err) {
      console.error(`[CAPTCHA] Solving failed:`, err.message);
      return { solved: false, reason: err.message };
    }
  }

  async _solveRecaptchaV2(page, sitekey, pageUrl) {
    if (this.provider === "2captcha") {
      // Submit task
      const taskId = await this._request2Captcha("/in.php", {
        key: this.apiKey,
        method: "userrecaptcha",
        googlekey: sitekey,
        pageurl: pageUrl,
        json: 1,
      });

      // Poll for result
      const token = await this._poll2Captcha(taskId);

      // Inject the token
      await page.evaluate((token) => {
        document.querySelector("#g-recaptcha-response").value = token;
        // Try to trigger the callback
        if (typeof ___grecaptcha_cfg !== "undefined") {
          const clients = ___grecaptcha_cfg.clients;
          if (clients) {
            Object.keys(clients).forEach((key) => {
              const client = clients[key];
              // Find callback
              const findCallback = (obj) => {
                if (!obj || typeof obj !== "object") return null;
                if (typeof obj.callback === "function") return obj.callback;
                for (const k of Object.keys(obj)) {
                  const cb = findCallback(obj[k]);
                  if (cb) return cb;
                }
                return null;
              };
              const cb = findCallback(client);
              if (cb) cb(token);
            });
          }
        }
      }, token);

      return { solved: true, token };
    }

    return { solved: false, reason: "Provider not supported for reCAPTCHA v2" };
  }

  async _solveRecaptchaV3(page, sitekey, pageUrl) {
    if (this.provider === "2captcha") {
      const taskId = await this._request2Captcha("/in.php", {
        key: this.apiKey,
        method: "userrecaptcha",
        googlekey: sitekey,
        pageurl: pageUrl,
        version: "v3",
        action: "verify",
        min_score: 0.3,
        json: 1,
      });

      const token = await this._poll2Captcha(taskId);

      await page.evaluate((token) => {
        // Find hidden textarea for token injection
        const textarea =
          document.querySelector('[name="g-recaptcha-response"]') ||
          document.querySelector("#g-recaptcha-response");
        if (textarea) textarea.value = token;
      }, token);

      return { solved: true, token };
    }

    return { solved: false, reason: "Provider not supported for reCAPTCHA v3" };
  }

  async _solveHCaptcha(page, sitekey, pageUrl) {
    if (this.provider === "2captcha") {
      const taskId = await this._request2Captcha("/in.php", {
        key: this.apiKey,
        method: "hcaptcha",
        sitekey: sitekey,
        pageurl: pageUrl,
        json: 1,
      });

      const token = await this._poll2Captcha(taskId);

      await page.evaluate((token) => {
        // Set the hCaptcha response
        const response =
          document.querySelector('[name="h-captcha-response"]') ||
          document.querySelector('textarea[name="h-captcha-response"]');
        if (response) response.value = token;
        // Also set g-recaptcha-response (hCaptcha uses this too)
        const gResponse = document.querySelector(
          '[name="g-recaptcha-response"]',
        );
        if (gResponse) gResponse.value = token;
        // Trigger the hCaptcha callback
        if (
          window.hcaptcha &&
          typeof window.hcaptcha.getRespKey === "function"
        ) {
          try {
            const widgetIds = window.hcaptcha.getAllResponse
              ? Object.keys(window.hcaptcha.getAllResponse())
              : [];
            if (widgetIds.length) {
              window.hcaptcha.execute(widgetIds[0], { async: false });
            }
          } catch (e) {
            /* ignore callback errors */
          }
        }
        // Also try to find and call the onVerify callback from the iframe
        const hcaptchaIframes = document.querySelectorAll(
          'iframe[src*="hcaptcha"]',
        );
        if (hcaptchaIframes.length) {
          const event = new Event("hcaptchaCallback");
          document.dispatchEvent(event);
        }
      }, token);

      return { solved: true, token };
    }

    return { solved: false, reason: "Provider not supported for hCaptcha" };
  }

  async _solveImageCaptcha(page) {
    // Take screenshot of CAPTCHA image and send to solving service
    const captchaImg = await page.$(
      'img[src*="captcha"], [class*="captcha"] img',
    );
    if (!captchaImg)
      return { solved: false, reason: "Could not find CAPTCHA image" };

    const screenshot = await captchaImg.screenshot({ encoding: "base64" });

    if (this.provider === "2captcha") {
      const taskId = await this._request2Captcha("/in.php", {
        key: this.apiKey,
        method: "base64",
        body: screenshot,
        json: 1,
      });

      const text = await this._poll2Captcha(taskId);

      // Find the input field near the CAPTCHA and type the answer
      const input = await page.$(
        '[class*="captcha"] input, input[name*="captcha"]',
      );
      if (input) {
        await input.fill(text);
        return { solved: true, text };
      }
    }

    return { solved: false, reason: "Could not fill CAPTCHA answer" };
  }

  async _request2Captcha(endpoint, params) {
    return new Promise((resolve, reject) => {
      const postData = Object.entries(params)
        .map(([k, v]) => `${k}=${encodeURIComponent(v)}`)
        .join("&");

      const urlObj = new URL(`${this.baseUrl}${endpoint}`);
      const options = {
        hostname: urlObj.hostname,
        path: urlObj.pathname,
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
          "Content-Length": Buffer.byteLength(postData),
        },
      };

      const req = https.request(options, (res) => {
        let data = "";
        res.on("data", (c) => (data += c));
        res.on("end", () => {
          try {
            const json = JSON.parse(data);
            if (json.status === 1) resolve(json.request);
            else reject(new Error(json.request || "Unknown error"));
          } catch {
            reject(new Error(`Invalid response: ${data}`));
          }
        });
      });
      req.on("error", reject);
      req.write(postData);
      req.end();
    });
  }

  async _poll2Captcha(taskId, maxAttempts = 30) {
    for (let i = 0; i < maxAttempts; i++) {
      await new Promise((r) => setTimeout(r, 5000));

      const result = await new Promise((resolve, reject) => {
        const url = `${this.baseUrl}/res.php?key=${this.apiKey}&action=get&id=${taskId}&json=1`;
        https
          .get(url, (res) => {
            let data = "";
            res.on("data", (c) => (data += c));
            res.on("end", () => {
              try {
                resolve(JSON.parse(data));
              } catch {
                reject(new Error(data));
              }
            });
          })
          .on("error", reject);
      });

      if (result.status === 1) return result.request;
      if (result.request !== "CAPCHA_NOT_READY") {
        throw new Error(result.request);
      }
    }
    throw new Error("CAPTCHA solving timed out");
  }
}

module.exports = CaptchaSolver;
