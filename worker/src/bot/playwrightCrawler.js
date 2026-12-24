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
import { resolveChromiumExecutablePath } from './chromiumLocator.js';
import {
  auditBrowserStorageAndCookies,
  auditPageDomAndHealth,
  injectVisualAuditOverlay,
  removeVisualAuditOverlay,
  scrollFirstBugIntoView,
} from './domSecurityAuditor.js';

/**
 * BugScoutWeb Bot v4 — Visual Bug Hunter & Full-Feature Explorer
 * - Menjelajahi semua rute internal (<a href>, sitemap.xml) + tombol/tab/dropdown/modal aman
 * - Menangkap screenshot otomatis SETIAP KALI bug muncul (JS Error, API 4xx/5xx, UI Bug Teks,
 *   Gambar Rusak, Overflow Layout, Blank Screen, Form Tanpa CSRF) dengan kotak merah + HUD v4
 * - Auto-Scroll ke posisi bug di bawah layar agar screenshot tepat mengenai elemen yang bermasalah
 * - Audit Responsif Mobile (390x844) untuk mendeteksi bug tampilan HP!
 */
export async function runPlaywrightAuthenticatedCrawl({
  scanJobId,
  startUrl,
  allowedHost,
  credentials = null,
  seedUrls = [],
  maxPages = 12,
  rateLimitMs = 450,
  timeoutMs = 12000,
  maxTotalMs = 95000,
  isCancelledFn = async () => false,
  onProgress = async () => {},
}) {
  const findings = [];
  const screenshots = [];
  const screenshotDir = path.join(env.storageDir, 'screenshots', String(scanJobId));
  await fs.mkdir(screenshotDir, { recursive: true });

  const deadline = Date.now() + maxTotalMs;
  const pageTimeout = Math.min(timeoutMs, 10000);
  const safeMaxPages = Math.min(Math.max(maxPages || 12, 4), 18);

  await onProgress(62, 'Bot Playwright v4: Menyalakan Chromium Visual Bug Hunter...');

  const chromiumExecutablePath = resolveChromiumExecutablePath(chromium);
  const browser = await chromium.launch({
    ...(chromiumExecutablePath ? { executablePath: chromiumExecutablePath } : {}),
    headless: env.botHeadless,
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage'],
  });

  let isLoginPhase = false;
  let shotCounter = 0;
  let storageAudited = false;
  let loginSucceeded = false;
  const capturedSignatures = new Set();

  try {
    const context = await browser.newContext({
      viewport: { width: 1280, height: 800 },
      userAgent: 'BugScoutWeb-BugHunterBot/4.0 (+https://bugscoutweb.local/bot-policy)',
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

    // Helper: audit DOM, tandai bug visual, ambil screenshot (plus auto-scroll screenshot jika ada bug di bawah layar!)
    async function inspectAndCapturePage({
      url,
      status = 200,
      loadTimeMs = 0,
      labelOverride = null,
      phaseLabel = 'Deep Scan DOM v4',
      viewportLabel = 'Desktop',
      errors = [],
      forceCapture = false,
      responseHeaders = null,
    }) {
      const viewSig = await page
        .evaluate((vp) => {
          const h1 = document.querySelector('h1, h2')?.innerText?.trim()?.slice(0, 60) || '';
          return `${vp}|${window.location.pathname}|${document.title}|${h1}`;
        }, viewportLabel)
        .catch(() => `${viewportLabel}|${url}`);

      const domAudit = await auditPageDomAndHealth({ page, url, loadTimeMs, viewportLabel });
      const uniqueErrors = Array.from(new Set(errors)).slice(0, 14);
      const extraBugs = [
        ...domAudit.metrics.debugLeakMatches.map((m) => `[Debug Leak] ${m}`),
        ...domAudit.metrics.uiBugTexts.map((m) => `[UI Bug] ${m}`),
        ...(domAudit.metrics.isBlankScreen ? ['[Render Bug] Layar kosong / blank screen'] : []),
        ...(domAudit.metrics.horizontalOverflowPx > 14
          ? [`[Layout Bug] Overflow +${domAudit.metrics.horizontalOverflowPx}px (${viewportLabel})`]
          : []),
      ];

      const hasBug =
        uniqueErrors.length > 0 ||
        extraBugs.length > 0 ||
        status >= 400 ||
        domAudit.metrics.brokenImagesCount > 0 ||
        domAudit.metrics.mixedContentCount > 0 ||
        domAudit.metrics.formsWithoutCsrf > 0;

      // Jika sudah pernah ditangkap dan tidak ada bug baru, lewati duplikat
      if (!forceCapture && !hasBug && capturedSignatures.has(viewSig)) {
        return false;
      }
      if (!forceCapture && hasBug && capturedSignatures.has(`${viewSig}|BUG`)) {
        return false;
      }
      capturedSignatures.add(hasBug ? `${viewSig}|BUG` : viewSig);

      findings.push(...domAudit.findings);

      if (!storageAudited && (!credentials || loginSucceeded)) {
        storageAudited = true;
        const storageFindings = await auditBrowserStorageAndCookies({ page, context, url });
        findings.push(...storageFindings);
      }

      if (loginSucceeded && responseHeaders) {
        const cc = (responseHeaders.get('cache-control') || '').toLowerCase();
        if (!cc.includes('no-store') && !cc.includes('private')) {
          findings.push(
            createFinding({
              category: 'authenticated_bot',
              title: 'Halaman Internal Pasca-Login Belum Memakai Cache-Control: no-store',
              severity: 'low',
              owaspKey: 'A01',
              urlAffected: url,
              evidenceSummary: `Header Cache-Control pada halaman terautentikasi: "${cc || '(kosong)'}".`,
              remediation:
                'Tambahkan header `Cache-Control: no-store, no-cache, must-revalidate, private` pada halaman internal agar data privat tidak tersimpan di cache browser bersama.',
              configSnippet: `# Laravel Middleware / Nginx untuk area login\nadd_header Cache-Control "no-store, no-cache, must-revalidate, private" always;`,
            })
          );
        }
      }

      const captureFrame = async (titleText, framePhase) => {
        const visualHighlights = await injectVisualAuditOverlay(page, {
          errors: uniqueErrors,
          loadTimeMs,
          httpStatus: status,
          phaseLabel: framePhase,
          extraBugs,
        });

        shotCounter += 1;
        const fileName = `page-${String(shotCounter).padStart(2, '0')}.png`;
        const absFilePath = path.join(screenshotDir, fileName);
        const relFilePath = path.join('screenshots', String(scanJobId), fileName);

        const shotOk = await page
          .screenshot({ path: absFilePath, fullPage: false, animations: 'disabled', timeout: 7000 })
          .then(() => true)
          .catch(() => false);

        await removeVisualAuditOverlay(page);

        if (shotOk) {
          screenshots.push({
            page_url: url,
            page_title: String(titleText).slice(0, 250),
            http_status: status,
            load_time_ms: Math.round(loadTimeMs),
            console_errors_count: uniqueErrors.length,
            console_errors: uniqueErrors,
            page_metrics: {
              phaseLabel: framePhase,
              viewportLabel,
              loginSucceeded,
              hasBug,
              bugTags: extraBugs,
              highlightedIssues: visualHighlights,
              domNodes: domAudit.metrics.domNodes,
              brokenImagesCount: domAudit.metrics.brokenImagesCount,
              mixedContentCount: domAudit.metrics.mixedContentCount,
              externalScriptsNoSri: domAudit.metrics.externalScriptsNoSri,
              formsWithoutCsrf: domAudit.metrics.formsWithoutCsrf,
              tabnabbingLinks: domAudit.metrics.tabnabbingLinks,
              horizontalOverflowPx: domAudit.metrics.horizontalOverflowPx,
              uiBugCount: domAudit.metrics.uiBugTexts.length + domAudit.metrics.debugLeakMatches.length,
              isBlankScreen: domAudit.metrics.isBlankScreen,
            },
            file_path: relFilePath,
          });
        }
        return shotOk;
      };

      const rawTitle =
        labelOverride || (await page.title().catch(() => '')) || new URL(url).pathname || 'Halaman';
      const displayTitle = hasBug && !String(rawTitle).startsWith('🚨') ? `🚨 ${rawTitle}` : rawTitle;

      await captureFrame(displayTitle, phaseLabel);

      // Jika ada bug di bawah layar (below-the-fold) dan masih ada kuota foto, auto-scroll langsung ke bug & jepret!
      if (domAudit.metrics.hasOffscreenBug && screenshots.length < safeMaxPages + 2) {
        const scrolledReason = await scrollFirstBugIntoView(page);
        if (scrolledReason) {
          await sleep(250);
          await captureFrame(
            `🚨 Fokus Bug (${scrolledReason}): ${rawTitle}`,
            `${phaseLabel} — Auto-Scroll Bug`
          );
          await page.evaluate(() => window.scrollTo(0, 0)).catch(() => {});
        }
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
              'Perbaiki error JavaScript atau resource 4xx/5xx yang tercatat pada console browser (lihat kotak sorotan merah pada tab Screenshot Bot).',
          })
        );
      }

      return true;
    }

    // Fase 1: Login menggunakan akun uji coba + Bukti Pra-Login & Verifikasi Login
    if (credentials?.loginUrl && credentials?.username && credentials?.password) {
      isLoginPhase = true;
      await onProgress(65, `Bot Playwright v4: Membuka & login di ${credentials.loginUrl}...`);
      const loginErrors = [];
      const onLoginConsole = (msg) => {
        if (msg.type() === 'error') {
          loginErrors.push(`[Console Error] ${redactSensitiveText(msg.text()).slice(0, 220)}`);
        }
      };
      const onLoginResp = (res) => {
        if (res.status() >= 400 && res.url().includes(allowedHost)) {
          loginErrors.push(`[HTTP ${res.status()}] ${redactSensitiveText(res.url()).slice(0, 180)}`);
        }
      };
      page.on('console', onLoginConsole);
      page.on('response', onLoginResp);

      try {
        await assertSafeUrl(credentials.loginUrl);
        const loginNavStart = Date.now();
        const loginRes = await page.goto(credentials.loginUrl, {
          waitUntil: 'domcontentloaded',
          timeout: pageTimeout,
        });
        const loginLoadMs = Date.now() - loginNavStart;
        await sleep(950);

        await inspectAndCapturePage({
          url: credentials.loginUrl,
          status: loginRes ? loginRes.status() : 200,
          loadTimeMs: loginLoadMs,
          labelOverride: '1. Halaman Login (Pra-Login)',
          phaseLabel: 'Auth Bot v4 — Pra-Login',
          errors: loginErrors,
          forceCapture: true,
        });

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

        await sleep(Math.min(2200, Math.max(1200, rateLimitMs)));

        const afterLoginUrl = page.url();
        const hasPasswordFieldStill =
          (await page.locator('input[type="password"]').count().catch(() => 0)) > 0;
        loginSucceeded = afterLoginUrl !== credentials.loginUrl || !hasPasswordFieldStill;

        if (!loginSucceeded) {
          await inspectAndCapturePage({
            url: afterLoginUrl || credentials.loginUrl,
            status: 401,
            loadTimeMs: 0,
            labelOverride: '🚨 Gagal Login Akun Uji Coba',
            phaseLabel: 'Auth Bot v4 — Login Gagal',
            errors: [
              ...loginErrors,
              '[Auth Bot] Form login tidak berpindah halaman — cek kredensial/CAPTCHA/selector.',
            ],
            forceCapture: true,
          });
          findings.push(
            createFinding({
              category: 'authenticated_bot',
              title: 'Login Akun Uji Coba Tidak Berpindah dari Halaman Login',
              severity: 'low',
              owaspKey: 'A07',
              urlAffected: credentials.loginUrl,
              evidenceSummary:
                'Setelah mengirim form login, bot masih berada di halaman login. Kemungkinan kredensial salah, ada CAPTCHA, atau butuh CSS selector custom.',
              remediation:
                'Periksa kredensial akun uji coba di menu Bot & Uji Login dan atur Selector Form Login Custom jika diperlukan.',
            })
          );
        }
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
        page.off('console', onLoginConsole);
        page.off('response', onLoginResp);
        isLoginPhase = false;
      }
    }

    // Fase 2: Multi-Page BFS Crawl (<a href> + sitemap.xml seed URLs)
    const initialUrl =
      page.url() && isSafeCrawlUrl(page.url(), allowedHost) ? page.url() : startUrl;
    const queue = [initialUrl];
    for (const seed of seedUrls) {
      if (isSafeCrawlUrl(seed, allowedHost) && !queue.includes(seed)) {
        queue.push(seed);
      }
    }
    const visited = new Set();

    while (queue.length > 0 && screenshots.length < safeMaxPages) {
      if (Date.now() > deadline || (await isCancelledFn())) break;

      const currentUrl = queue.shift();
      if (!currentUrl || visited.has(currentUrl) || !isSafeCrawlUrl(currentUrl, allowedHost)) {
        continue;
      }
      visited.add(currentUrl);

      const crawlPct = Math.min(80, 67 + Math.round((visited.size / safeMaxPages) * 13));
      await onProgress(
        crawlPct,
        `Bot Playwright v4: Memburu bug & memotret halaman ${visited.size}/${safeMaxPages} (${new URL(currentUrl).pathname || '/'})`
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
        await sleep(900);

        const status = response ? response.status() : 200;
        const respHeaders = response ? new Headers(response.headers()) : null;

        await inspectAndCapturePage({
          url: page.url() || currentUrl,
          status,
          loadTimeMs,
          phaseLabel: loginSucceeded ? 'Auth Bot v4 — Halaman Internal' : 'Deep Scan v4 — Halaman Publik',
          errors: pageErrors,
          responseHeaders: respHeaders,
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

        if (respHeaders) {
          findings.push(...scanSecurityHeaders(currentUrl, respHeaders));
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

      await sleep(Math.min(rateLimitMs, 450));
    }

    // Fase 3: Interactive Feature & Bug Explorer (klik menu, tab, dropdown, modal aman)
    if (screenshots.length < safeMaxPages + 2 && Date.now() < deadline - 8000 && !(await isCancelledFn())) {
      try {
        if (isSafeCrawlUrl(initialUrl, allowedHost)) {
          await page.goto(initialUrl, { waitUntil: 'domcontentloaded', timeout: pageTimeout });
          await sleep(750);
        }

        const featureSelector =
          'header button, nav button, aside button, [role="tab"], [role="menuitem"], [data-bs-toggle="tab"], [data-bs-toggle="modal"], button[aria-haspopup], main [role="button"]';

        const navButtons = await page
          .$$eval(featureSelector, (els) =>
            els
              .map((el) => ({
                text: (el.innerText || el.getAttribute('aria-label') || el.title || '').trim(),
                visible: el.offsetParent !== null,
              }))
              .filter((b) => b.visible && b.text && b.text.length >= 2 && b.text.length <= 36)
          )
          .catch(() => []);

        const seenLabels = new Set();
        let clickedCount = 0;

        for (const btn of navButtons) {
          if (
            clickedCount >= 8 ||
            screenshots.length >= safeMaxPages + 2 ||
            Date.now() > deadline - 7000 ||
            (await isCancelledFn())
          ) {
            break;
          }
          const lower = btn.text.toLowerCase();
          if (seenLabels.has(lower) || isForbiddenActionText(btn.text)) {
            continue;
          }
          seenLabels.add(lower);
          clickedCount += 1;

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
            await onProgress(84, `Bot Playwright v4: Menguji interaksi & mencari bug di fitur "${btn.text}"...`);
            const clickStart = Date.now();
            const locator = page.locator(featureSelector).filter({ hasText: btn.text }).first();
            await locator.click({ timeout: 3000 });
            await sleep(850);
            const clickMs = Date.now() - clickStart;

            const afterUrl = page.url();
            if (isSafeCrawlUrl(afterUrl, allowedHost)) {
              await inspectAndCapturePage({
                url: afterUrl,
                status: 200,
                loadTimeMs: clickMs,
                labelOverride: `Fitur Interaktif: ${btn.text}`,
                phaseLabel: loginSucceeded ? 'Auth Bot v4 — Uji Fitur' : 'Deep Scan v4 — Uji Fitur',
                errors: spaErrors,
                forceCapture: spaErrors.length > 0,
              });
            }
            // Tutup modal/dropdown dengan Escape bila terbuka agar tidak menghalangi klik fitur berikutnya
            await page.keyboard.press('Escape').catch(() => {});
            await sleep(200);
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

    // Fase 4: Audit Responsif Mobile (390x844) — cek overflow & tampilan rusak di HP!
    if (Date.now() < deadline - 4000 && !(await isCancelledFn()) && isSafeCrawlUrl(initialUrl, allowedHost)) {
      try {
        await onProgress(88, 'Bot Playwright v4: Menguji tampilan responsif Mobile (390×844)...');
        await page.setViewportSize({ width: 390, height: 844 });
        const mobileErrors = [];
        const onMobConsole = (msg) => {
          if (msg.type() === 'error') {
            mobileErrors.push(`[Mobile Console] ${redactSensitiveText(msg.text()).slice(0, 200)}`);
          }
        };
        page.on('console', onMobConsole);

        try {
          const mobStart = Date.now();
          const mobRes = await page.goto(initialUrl, {
            waitUntil: 'domcontentloaded',
            timeout: pageTimeout,
          });
          await sleep(800);
          const mobMs = Date.now() - mobStart;

          await inspectAndCapturePage({
            url: page.url() || initialUrl,
            status: mobRes ? mobRes.status() : 200,
            loadTimeMs: mobMs,
            labelOverride: '📱 Uji Responsif Mobile (390×844)',
            phaseLabel: 'Bot v4 — Mobile Viewport',
            viewportLabel: 'Mobile (390px)',
            errors: mobileErrors,
            forceCapture: true,
          });
        } finally {
          page.off('console', onMobConsole);
        }
      } catch {
        // abaikan jika mobile audit timeout
      }
    }

    await context.close().catch(() => {});
  } finally {
    await browser.close().catch(() => {});
  }

  return { findings, screenshots };
}
