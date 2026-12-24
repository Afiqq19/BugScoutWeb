import { assertSafeUrl } from './ssrfGuard.js';

export function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * HTTP Client khusus BugScoutWeb dengan:
 * - Rate limit antar request (ramah untuk website legacy)
 * - Timeout terkonfigurasi
 * - Proteksi SSRF pada setiap hop redirect
 */
export class SafeHttpClient {
  constructor({ rateLimitMs = 500, timeoutMs = 10000, allowedHost = null } = {}) {
    this.rateLimitMs = rateLimitMs;
    this.timeoutMs = timeoutMs;
    this.allowedHost = allowedHost;
    this.lastRequestAt = 0;
  }

  async waitRateLimit() {
    const elapsed = Date.now() - this.lastRequestAt;
    if (elapsed < this.rateLimitMs) {
      await sleep(this.rateLimitMs - elapsed);
    }
    this.lastRequestAt = Date.now();
  }

  async fetch(url, { method = 'GET', headers = {}, maxRedirects = 5, enforceSameHost = false } = {}) {
    let currentUrl = url;
    const redirectChain = [];

    for (let hop = 0; hop <= maxRedirects; hop += 1) {
      const parsed = await assertSafeUrl(currentUrl);
      if (enforceSameHost && this.allowedHost && parsed.hostname.toLowerCase() !== this.allowedHost) {
        throw new Error(`Redirect keluar dari domain terverifikasi (${parsed.hostname}) diblokir.`);
      }

      await this.waitRateLimit();
      redirectChain.push(currentUrl);

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), this.timeoutMs);

      try {
        const response = await fetch(currentUrl, {
          method,
          headers: {
            'User-Agent': 'BugScoutWeb-Scanner/1.0 (+https://bugscoutweb.local/bot-policy)',
            ...headers,
          },
          redirect: 'manual',
          signal: controller.signal,
        });

        if (response.status >= 300 && response.status < 400) {
          const location = response.headers.get('location');
          if (!location) {
            return { response, finalUrl: currentUrl, redirectChain };
          }
          currentUrl = new URL(location, currentUrl).toString();
          continue;
        }

        return { response, finalUrl: currentUrl, redirectChain };
      } finally {
        clearTimeout(timer);
      }
    }

    throw new Error(`Terlalu banyak redirect (> ${maxRedirects} hop).`);
  }
}
