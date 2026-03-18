/**
 * emailVerifier.js — IMAP email monitor that watches for verification
 * emails and auto-clicks verification links.
 */

const Imap = require('node-imap');
const { simpleParser } = require('mailparser');

class EmailVerifier {
  constructor(config = {}) {
    this.imapConfig = config.emailImap || {};
    this.connected = false;
    this.imap = null;
  }

  isConfigured() {
    return !!(this.imapConfig.host && this.imapConfig.user && this.imapConfig.password);
  }

  /**
   * Watch inbox for verification emails and return verification links
   */
  async watchForVerification(options = {}) {
    if (!this.isConfigured()) {
      console.warn('[EMAIL] IMAP not configured — email verification unavailable');
      return null;
    }

    const timeout = options.timeout || 120000; // 2 minutes
    const fromPattern = options.fromPattern || /noreply|verify|confirm|no-reply|donotreply/i;
    const subjectPattern = options.subjectPattern || /verif|confirm|activate|email.*address/i;

    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.disconnect();
        resolve(null); // Timeout without finding verification email
      }, timeout);

      try {
        this.imap = new Imap({
          user: this.imapConfig.user,
          password: this.imapConfig.password,
          host: this.imapConfig.host,
          port: this.imapConfig.port || 993,
          tls: this.imapConfig.tls !== false,
          tlsOptions: { rejectUnauthorized: false }
        });

        this.imap.once('ready', () => {
          this.connected = true;
          console.log('[EMAIL] Connected to IMAP server');

          this.imap.openBox('INBOX', false, (err, box) => {
            if (err) {
              clearTimeout(timer);
              reject(err);
              return;
            }

            // Search for recent unseen emails
            const sinceDate = new Date(Date.now() - 5 * 60 * 1000); // Last 5 minutes
            const searchCriteria = ['UNSEEN', ['SINCE', sinceDate]];

            this._searchEmails(searchCriteria, fromPattern, subjectPattern)
              .then(link => {
                clearTimeout(timer);
                this.disconnect();
                resolve(link);
              })
              .catch(() => {
                // No match found in existing emails — listen for new ones
                this.imap.on('mail', () => {
                  this._searchEmails(['UNSEEN'], fromPattern, subjectPattern)
                    .then(link => {
                      if (link) {
                        clearTimeout(timer);
                        this.disconnect();
                        resolve(link);
                      }
                    })
                    .catch(() => {});
                });
              });
          });
        });

        this.imap.once('error', (err) => {
          clearTimeout(timer);
          console.error('[EMAIL] IMAP error:', err.message);
          reject(err);
        });

        this.imap.connect();
      } catch (err) {
        clearTimeout(timer);
        reject(err);
      }
    });
  }

  /**
   * Search emails and extract verification links
   */
  _searchEmails(criteria, fromPattern, subjectPattern) {
    return new Promise((resolve, reject) => {
      this.imap.search(criteria, (err, results) => {
        if (err || !results || results.length === 0) {
          reject(new Error('No matching emails'));
          return;
        }

        // Process most recent first
        const recent = results.slice(-5).reverse();
        const fetch = this.imap.fetch(recent, { bodies: '' });

        let found = false;
        fetch.on('message', (msg) => {
          msg.on('body', (stream) => {
            simpleParser(stream, (err, mail) => {
              if (err || found) return;

              const from = (mail.from?.text || '').toLowerCase();
              const subject = (mail.subject || '').toLowerCase();

              if (fromPattern.test(from) || subjectPattern.test(subject)) {
                const links = this._extractVerificationLinks(mail);
                if (links.length > 0) {
                  found = true;
                  console.log(`[EMAIL] Found verification link in email: "${mail.subject}"`);
                  resolve(links[0]);
                }
              }
            });
          });
        });

        fetch.once('end', () => {
          if (!found) reject(new Error('No verification link found in recent emails'));
        });
      });
    });
  }

  /**
   * Extract verification/confirmation links from email body
   */
  _extractVerificationLinks(mail) {
    const links = [];
    const body = (mail.html || mail.text || '').toString();

    // Find all links
    const urlRegex = /https?:\/\/[^\s"'<>]+/g;
    const allLinks = body.match(urlRegex) || [];

    // Filter for likely verification links
    const verifyPatterns = [
      /verif/i, /confirm/i, /activate/i, /validate/i,
      /click.?here/i, /token/i, /auth/i, /email/i
    ];

    for (const link of allLinks) {
      // Skip common non-verification links
      if (/unsubscribe|privacy|terms|logo|image|facebook|twitter|linkedin|instagram/i.test(link)) continue;

      const isVerify = verifyPatterns.some(p => p.test(link));
      if (isVerify) {
        links.push(link);
      }
    }

    // If no verification-specific links found, return links from verify-styled buttons
    if (links.length === 0) {
      // Look for links near verification text
      const buttonRegex = /<a[^>]*href=["']([^"']+)["'][^>]*>([^<]*(?:verify|confirm|activate|click)[^<]*)<\/a>/gi;
      let match;
      while ((match = buttonRegex.exec(body)) !== null) {
        links.push(match[1]);
      }
    }

    return [...new Set(links)]; // Deduplicate
  }

  /**
   * Click a verification link using Playwright
   */
  async clickVerificationLink(page, link) {
    console.log(`[EMAIL] Clicking verification link: ${link.substring(0, 80)}...`);
    try {
      await page.goto(link, { waitUntil: 'domcontentloaded', timeout: 30000 });
      await new Promise(r => setTimeout(r, 3000));

      // Check if verification was successful
      const pageText = await page.textContent('body');
      const success = /verified|confirmed|success|thank you|activated/i.test(pageText);

      return { success, url: page.url() };
    } catch (err) {
      return { success: false, error: err.message };
    }
  }

  disconnect() {
    if (this.imap && this.connected) {
      try { this.imap.end(); } catch {}
      this.connected = false;
    }
  }
}

module.exports = EmailVerifier;
