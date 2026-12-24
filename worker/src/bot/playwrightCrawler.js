import fs from 'node:fs/promises';
import path from 'node:path';
import { chromium } from 'playwright';
import { env } from '../config/env.js';
import { assertSafeUrl } from '../utils/ssrfGuard.js';
import { createFinding } from '../utils/owaspMapper.js';
import { redactSensitiveText } from '../utils/redactor.js';
import { sleep } from '../utils/httpClient.js';
import { scanSecurityHeaders } from '../scanners/securityHeadersScanner.js';
import {
  isForbiddenActionText,
  isMutatingHttpMethod,
  isSafeCrawlUrl,
} from './botSafetyGuard.js';
import {
  auditBrowserStorageAndCookies,
  auditPageDomAndHealth,
} from './domSecurityAuditor.js';

/**
 * Next-Gen Authenticated Playwright Bot Crawler:
 * - Login aman dengan akun uji coba terenkripsi
 * - Audit Storage & Cookies pasca-login (JWT di localStorage, HttpOnly/Secure/SameSite)
 * - Audit DOM & QA di tiap halaman (Mixed Content, SRI, Tabnabbing, CSRF, Stack-Trace Leaks, Broken Images, Load Time)
 * - Multi-Page BFS Crawler (<a href>) + SPA Safe Menu Explorer (navbar/sidebar/tabs) dengan deduplikasi view
 * - Merekam screenshot + pesan detail console error & failed HTTP/API requests (4xx/5xx)
 */
export async function runPlaywrightAuthenticatedCrawl({
  scanJobId,
  startUrl,
  allowedHost,
  credentials = null,
  maxPages = 8,
  rateLimitMs = 500,
  timeoutMs = 12000,
  maxTotalMs = 65000,
  isCancelledFn = async () => false,
  onProgress = async () => {},
}) {
  const findings = [];
  const screenshots = [];
  const screenshotDir = path.join(env.storageDir, 'screenshots', String(scanJobId));
  await fs.mkdir(screenshotDir, { recursive: true });

  const deadline = Date.now() + maxTotalMs;
  const pageTimeout = Math.min(timeoutMs, 10000);
  const safeMaxPages = Math.min(maxPages || 8, 12);

  await onProgress(62, 'Bot Playwright: Menyalakan browser headless Chromium...');

  const browser = await chromium.launch({
    headless: env.botHeadless,
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage'],
  });

  let isLoginPhase = false;
  let shotCounter = 0;
  let storageAudited = false;
  const capturedSignatures = new Set();

  try {
    const context = await browser.newContext({
      viewport: { width: 1280, height: 800 },
      userAgent: 'BugScoutWeb-AuthBot/2.0 (+https://bugscoutweb.local/bot-policy)',
      ignoreHTTPSErrors: true,
    });

    const page = await context.newPage();
    page.setDefaultTimeout(pageTimeout);

    await page.route('**/*', async (route) => {
      const req = route.request();
      const reqUrl = req.url();
      const resourceType = req.resourceType();

      try {
        const parsed = new URL(reqUrl);
        if (resourceType === 'document') {
          if (parsed.hostname.toLowerCase() !== allowedHost.toLowerCase()) {
            return route.abort('blockedbyclient');
          }
          await assertSafeUrl(reqUrl);
        }

        if (!isLoginPhase && isMutatingHttpMethod(req.method())) {
          return route.abort('blockedbyclient');
        }
      } catch {
        return route.abort('blockedbyclient');
      }

      return route.continue();
    });

    // Helper: audit DOM, capture screenshot & record telemetry + exact errors
    async function inspectAndCapturePage({
      url,
      status = 200,
      loadTimeMs = 0,
      labelOverride = null,
      errors = [],
    }) {
      // Hindari screenshot duplikat untuk view yang identik
      const viewSig = await page
        .evaluate(() => {
          const h1 = document.querySelector('h1, h2')?.innerText?.trim()?.slice(0, 60) || '';
          return `${window.location.pathname}|${document.title}|${h1}`;
        })
        .catch(() => url);

      if (capturedSignatures.has(viewSig)) {
        return false;
      }
      capturedSignatures.add(viewSig);

      // Jalankan audit storage & cookies pasca-login sekali setelah halaman terautentikasi dimuat
      if (!storageAudited) {
        storageAudited = true;
        const storageFindings = await auditBrowserStorageAndCookies({ page, context, url });
        findings.push(...storageFindings);
      }

      // Jalankan audit DOM & QA mendalam pada halaman ini
      const domAudit = await auditPageDomAndHealth({ page, url, loadTimeMs });
      findings.push(...domAudit.findings);

      shotCounter += 1;
      const pageTitle =
        labelOverride || (await page.title().catch(() => '')) || new URL(url).pathname || 'Halaman';
      const fileName = `page-${String(shotCounter).padStart(2, '0')}.png`;
      const absFilePath = path.join(screenshotDir, fileName);
      const relFilePath = path.join('screenshots', String(scanJobId), fileName);

      const shotOk = await page
        .screenshot({ path: absFilePath, fullPage: false, animations: 'disabled', timeout: 7000 })
        .then(() => true)
        .catch(() => false);

      const uniqueErrors = Array.from(new Set(errors)).slice(0, 12);

      if (shotOk) {
        screenshots.push({
          page_url: url,
          page_title: String(pageTitle).slice(0, 250),
          http_status: status,
          load_time_ms: Math.round(loadTimeMs),
          console_errors_count: uniqueErrors.length,
          console_errors: uniqueErrors,
          page_metrics: {
            domNodes: domAudit.metrics.domNodes,
            brokenImagesCount: domAudit.metrics.brokenImagesCount,
            mixedContentCount: domAudit.metrics.mixedContentCount,
            externalScriptsNoSri: domAudit.metrics.externalScriptsNoSri,
            formsWithoutCsrf: domAudit.metrics.formsWithoutCsrf,
            tabnabbingLinks: domAudit.metrics.tabnabbingLinks,
          },
          file_path: relFilePath,
        });
      }

      if (uniqueErrors.length > 0) {
        findings.push(
          createFinding({
            category: 'authenticated_bot',
            title: `Ditemukan ${uniqueErrors.length} Error Console / Resource di ${new URL(url).pathname || '/'}`,
            severity: 'low',
            owaspKey: 'A05',
            urlAffected: url,
            evidenceSummary: `Detail error: ${uniqueErrors.slice(0, 3).join(' | ')}`,
            remediation:
              'Perbaiki error JavaScript atau resource 4xx/5xx yang tercatat pada console browser agar semua fitur berjalan stabil dan aman.',
          })
        );
      }

      return true;
    }

    // Fase 1: Login menggunakan akun uji coba jika tersedia
    if (credentials?.loginUrl && credentials?.username && credentials?.password) {
      isLoginPhase = true;
      await onProgress(65, `Bot Playwright: Login di ${credentials.loginUrl}...`);
      try {
        await assertSafeUrl(credentials.loginUrl);
        await page.goto(credentials.loginUrl, { waitUntil: 'domcontentloaded', timeout: pageTimeout });
        await sleep(1200);

        const userSel =
          credentials.usernameSelector ||
          'input[type="email"], input[name*="email" i], input[name*="user" i], input[type="text"]';
        const passSel = credentials.passwordSelector || 'input[type="password"]';
        const submitSel =
          credentials.submitSelector ||
          'button[type="submit"], input[type="submit"], button:has-text("Login"), button:has-text("Masuk"), button:has-text("Sign in")';

        await page.locator(userSel).first().fill(credentials.username, { timeout: 6000 });
        await page.locator(passSel).first().fill(credentials.password, { timeout: 6000 });

        await Promise.all([
          page.waitForLoadState('domcontentloaded', { timeout: 6000 }).catch(() => {}),
          page.locator(submitSel).first().click({ timeout: 6000 }),
        ]);

        await sleep(Math.min(2000, Math.max(1000, rateLimitMs)));
      } catch (err) {
        findings.push(
          createFinding({
            category: 'authenticated_bot',
            title: 'Bot Gagal Menyelesaikan Login Akun Uji Coba',
            severity: 'low',
            owaspKey: 'A07',
            urlAffected: credentials.loginUrl,
            evidenceSummary: `Proses autentikasi bot mengalami kendala: ${redactSensitiveText(err.message).slice(0, 220)}.`,
            remediation:
              'Periksa ulang URL login, selector input (di menu Bot & Uji Login), dan kredensial akun uji coba.',
          })
        );
      } finally {
        isLoginPhase = false;
      }
    }

    // Fase 2: Multi-Page BFS Crawl (<a href>)
    const initialUrl =
      page.url() && isSafeCrawlUrl(page.url(), allowedHost) ? page.url() : startUrl;
    const queue = [initialUrl];
    const visited = new Set();

    while (queue.length > 0 && screenshots.length < safeMaxPages) {
      if (Date.now() > deadline || (await isCancelledFn())) break;

      const currentUrl = queue.shift();
      if (!currentUrl || visited.has(currentUrl) || !isSafeCrawlUrl(currentUrl, allowedHost)) {
        continue;
      }
      visited.add(currentUrl);

      const crawlPct = Math.min(82, 68 + Math.round((visited.size / safeMaxPages) * 14));
      await onProgress(
        crawlPct,
        `Bot Playwright: Mengaudit DOM, error & screenshot halaman ${visited.size}/${safeMaxPages} (${new URL(currentUrl).pathname || '/'})`
      );

      const pageErrors = [];
      const onConsole = (msg) => {
        if (msg.type() === 'error') {
          pageErrors.push(`[Console Error] ${redactSensitiveText(msg.text()).slice(0, 220)}`);
        }
      };
      const onPageError = (err) => {
        pageErrors.push(`[JS Exception] ${redactSensitiveText(err.message).slice(0, 220)}`);
      };
      const onResponse = (res) => {
        if (res.status() >= 400 && res.url().includes(allowedHost)) {
          pageErrors.push(`[HTTP ${res.status()}] ${redactSensitiveText(res.url()).slice(0, 180)}`);
        }
      };

      page.on('console', onConsole);
      page.on('pageerror', onPageError);
      page.on('response', onResponse);

      try {
        await assertSafeUrl(currentUrl);
        const navStart = Date.now();
        const response = await page.goto(currentUrl, {
          waitUntil: 'domcontentloaded',
          timeout: pageTimeout,
        });
        const loadTimeMs = Date.now() - navStart;
        await sleep(950);

        const status = response ? response.status() : 200;
        await inspectAndCapturePage({
          url: page.url() || currentUrl,
          status,
          loadTimeMs,
          errors: pageErrors,
        });

        if (status >= 500) {
          findings.push(
            createFinding({
              category: 'authenticated_bot',
              title: `Server Error (HTTP ${status}) pada Halaman Internal`,
              severity: 'medium',
              owaspKey: 'A05',
              urlAffected: currentUrl,
              evidenceSummary: `Bot mendeteksi respons HTTP ${status} saat membuka halaman internal.`,
              remediation:
                'Periksa log aplikasi backend untuk menangani exception agar error internal tidak terekspos.',
            })
          );
        }

        if (response) {
          findings.push(...scanSecurityHeaders(currentUrl, new Headers(response.headers())));
        }

        const anchors = await page
          .$$eval('a[href]', (els) =>
            els.map((el) => ({
              href: el.href,
              text: (el.innerText || el.getAttribute('aria-label') || el.title || '').trim(),
            }))
          )
          .catch(() => []);

        for (const anchor of anchors) {
          if (isForbiddenActionText(anchor.text)) continue;
          if (!isSafeCrawlUrl(anchor.href, allowedHost)) continue;
          const clean = anchor.href.split('#')[0];
          if (!visited.has(clean) && !queue.includes(clean)) {
            queue.push(clean);
          }
        }
      } catch {
        // Lewati halaman timeout
      } finally {
        page.off('console', onConsole);
        page.off('pageerror', onPageError);
        page.off('response', onResponse);
      }

      await sleep(Math.min(rateLimitMs, 550));
    }

    // Fase 3: SPA Safe Menu Explorer (tombol navigasi / tab aman)
    if (screenshots.length < safeMaxPages && Date.now() < deadline && !(await isCancelledFn())) {
      try {
        if (isSafeCrawlUrl(initialUrl, allowedHost)) {
          await page.goto(initialUrl, { waitUntil: 'domcontentloaded', timeout: pageTimeout });
          await sleep(800);
        }

        const navButtons = await page
          .$$eval('header button, nav button, aside button, [role="tab"], [role="menuitem"]', (els) =>
            els
              .map((el) => ({
                text: (el.innerText || el.getAttribute('aria-label') || '').trim(),
                visible: el.offsetParent !== null,
              }))
              .filter((b) => b.visible && b.text && b.text.length <= 32)
          )
          .catch(() => []);

        const seenLabels = new Set();
        for (const btn of navButtons) {
          if (screenshots.length >= safeMaxPages || Date.now() > deadline || (await isCancelledFn())) {
            break;
          }
          if (seenLabels.has(btn.text.toLowerCase()) || isForbiddenActionText(btn.text)) {
            continue;
          }
          seenLabels.add(btn.text.toLowerCase());

          const spaErrors = [];
          const onConsole = (msg) => {
            if (msg.type() === 'error') {
              spaErrors.push(`[Console Error] ${redactSensitiveText(msg.text()).slice(0, 220)}`);
            }
          };
          const onPageError = (err) => {
            spaErrors.push(`[JS Exception] ${redactSensitiveText(err.message).slice(0, 220)}`);
          };
          const onResponse = (res) => {
            if (res.status() >= 400 && res.url().includes(allowedHost)) {
              spaErrors.push(`[HTTP ${res.status()}] ${redactSensitiveText(res.url()).slice(0, 180)}`);
            }
          };

          page.on('console', onConsole);
          page.on('pageerror', onPageError);
          page.on('response', onResponse);

          try {
            await onProgress(85, `Bot Playwright: Memeriksa fitur & DOM menu "${btn.text}"...`);
            const clickStart = Date.now();
            const locator = page
              .locator('header button, nav button, aside button, [role="tab"], [role="menuitem"]')
              .filter({ hasText: btn.text })
              .first();
            await locator.click({ timeout: 3000 });
            await sleep(900);
            const clickMs = Date.now() - clickStart;

            const afterUrl = page.url();
            if (isSafeCrawlUrl(afterUrl, allowedHost)) {
              await inspectAndCapturePage({
                url: afterUrl,
                status: 200,
                loadTimeMs: clickMs,
                labelOverride: `Menu: ${btn.text}`,
                errors: spaErrors,
              });
            }
          } catch {
            // abaikan tombol yang tidak bisa diklik
          } finally {
            page.off('console', onConsole);
            page.off('pageerror', onPageError);
            page.off('response', onResponse);
          }
        }
      } catch {
        // ignore SPA explorer fallback error
      }
    }

    await context.close().catch(() => {});
  } finally {
    await browser.close().catch(() => {});
  }

  return { findings, screenshots };
}
