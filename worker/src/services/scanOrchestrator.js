import { query } from '../config/database.js';
import { isScanCancelled } from '../config/redis.js';
import { assertSafeUrl } from '../utils/ssrfGuard.js';
import { decryptSecret } from '../utils/crypto.js';
import { SafeHttpClient } from '../utils/httpClient.js';
import { applyDiffAgainstPrevious, calculateSecurityScores } from '../utils/scoring.js';
import { scanSecurityHeaders } from '../scanners/securityHeadersScanner.js';
import { scanSslTls } from '../scanners/sslTlsScanner.js';
import { scanTechStack } from '../scanners/techStackScanner.js';
import { scanExposedPathsAndLinks } from '../scanners/exposedPathsScanner.js';
import { scanCookiesAndCors } from '../scanners/cookieCorsScanner.js';
import { scanOutdatedJsLibraries } from '../scanners/outdatedJsScanner.js';
import { scanEmailSecurity } from '../scanners/emailSecurityScanner.js';
import { scanApiAndClientSecrets } from '../scanners/apiAndClientSecretScanner.js';
import { runPlaywrightAuthenticatedCrawl } from '../bot/playwrightCrawler.js';
import { generateAiSummaryForWorker } from './aiReportGenerator.js';
import { dispatchCriticalAlerts } from './alertNotifier.js';

function deduplicateFindings(findings) {
  const map = new Map();
  for (const f of findings) {
    if (!map.has(f.fingerprint)) {
      map.set(f.fingerprint, f);
    }
  }
  return Array.from(map.values());
}

export async function executeScanJob({ scanJobId, notifyChannel = 'email' }) {
  const rows = await query(
    `SELECT sj.*, t.user_id, t.domain_url, t.normalized_host, t.is_verified,
            t.verified_until, t.auth_credentials_encrypted,
            u.email AS user_email, u.name AS user_name, u.telegram_chat_id
     FROM scan_jobs sj
     INNER JOIN targets t ON t.id = sj.target_id
     INNER JOIN users u ON u.id = t.user_id
     WHERE sj.id = ? LIMIT 1`,
    [scanJobId]
  );

  if (!rows.length) {
    throw new Error(`Scan job #${scanJobId} tidak ditemukan.`);
  }

  const job = rows[0];
  const checkCancelled = async () => {
    if (await isScanCancelled(scanJobId)) return true;
    const statusRows = await query('SELECT status FROM scan_jobs WHERE id = ? LIMIT 1', [scanJobId]);
    return statusRows?.[0]?.status === 'cancelled';
  };

  if (job.status === 'cancelled' || (await checkCancelled())) {
    console.log(`[Worker] Scan #${scanJobId} sudah dibatalkan sebelum dimulai.`);
    return { status: 'cancelled' };
  }

  const updateProgress = async (percent, message) => {
    await query(
      'UPDATE scan_jobs SET progress_percent = ?, progress_message = ? WHERE id = ?',
      [Math.max(0, Math.min(100, Math.round(percent))), String(message || '').slice(0, 250), scanJobId]
    ).catch(() => {});
  };

  await query(
    "UPDATE scan_jobs SET status = 'running', progress_percent = 10, progress_message = 'Validasi SSRF & menghubungkan ke target...', started_at = NOW() WHERE id = ?",
    [scanJobId]
  );

  try {
    // Validasi SSRF penuh
    const parsedUrl = await assertSafeUrl(job.domain_url);
    const origin = parsedUrl.origin;
    const allowedHost = job.normalized_host.toLowerCase();

    const httpClient = new SafeHttpClient({
      rateLimitMs: job.rate_limit_ms || 500,
      timeoutMs: job.timeout_ms || 10000,
      allowedHost,
    });

    const allFindings = [];
    let techStack = [];
    let screenshots = [];
    let sslExpiringSoonDays = null;

    // Step 1: Ambil halaman utama (SSRF-safe)
    const { response: mainRes, finalUrl } = await httpClient.fetch(job.domain_url, {
      method: 'GET',
      enforceSameHost: true,
    });
    const homepageHtml = await mainRes.text();

    if (await checkCancelled()) return handleCancelled(scanJobId);

    // Step 2: Security Headers Check
    await updateProgress(24, 'Memeriksa Security Headers (CSP, HSTS, X-Frame-Options) & SSL/TLS...');
    allFindings.push(...scanSecurityHeaders(finalUrl, mainRes.headers));

    // Step 3: SSL/TLS & Domain Check
    const sslResult = await scanSslTls(finalUrl, job.timeout_ms || 10000);
    allFindings.push(...sslResult.findings);
    sslExpiringSoonDays = sslResult.sslExpiringSoonDays;

    if (await checkCancelled()) return handleCancelled(scanJobId);

    // Step 4: Tech Stack Detection
    await updateProgress(38, 'Mendeteksi Tech Stack, Cookie, CORS & Library JS usang (CVE)...');
    const techResult = scanTechStack(finalUrl, mainRes.headers, homepageHtml);
    techStack = techResult.techStack;
    allFindings.push(...techResult.findings);

    // Step 5: Cookie & CORS Check
    const cookieCorsFindings = await scanCookiesAndCors(finalUrl, mainRes.headers, httpClient);
    allFindings.push(...cookieCorsFindings);

    // Step 6: Outdated JS Library Check
    allFindings.push(...scanOutdatedJsLibraries(finalUrl, homepageHtml));

    // Step 7: Email Spoofing Check (SPF, DMARC & CAA pada Deep Scan)
    await updateProgress(50, 'Memeriksa DNS SPF/DMARC/CAA, Broken Links & Exposed Paths...');
    const emailFindings = await scanEmailSecurity(finalUrl, allowedHost, job.scan_mode);
    allFindings.push(...emailFindings);

    if (await checkCancelled()) return handleCancelled(scanJobId);

    // Step 7b (Deep Scan v7): Cek konsistensi Security Headers pada sub-rute (/login, /register)
    if (job.scan_mode === 'deep') {
      for (const subPath of ['/login', '/register']) {
        if (await checkCancelled()) break;
        const subUrl = `${origin}${subPath}`;
        try {
          const { response: subRes, finalUrl: subFinalUrl } = await httpClient.fetch(subUrl, {
            method: 'GET',
            enforceSameHost: true,
          });
          if (subRes.status === 200) {
            const subHeaders = subRes.headers;
            const cacheCtrl = (subHeaders.get('cache-control') || '').toLowerCase();
            if (!cacheCtrl.includes('no-store') && !cacheCtrl.includes('no-cache')) {
              const { createFinding } = await import('../utils/owaspMapper.js');
              allFindings.push(
                createFinding({
                  category: 'security_headers',
                  title: `Halaman ${subPath} Tidak Memakai Cache-Control: no-store`,
                  severity: 'low',
                  owaspKey: 'A05',
                  urlAffected: subFinalUrl || subUrl,
                  evidenceSummary: `Sub-rute ${subPath} merespons HTTP 200 tanpa header Cache-Control: no-store (saat ini: ${cacheCtrl || 'kosong'}).`,
                  remediation:
                    'Tambahkan header `Cache-Control: no-store, no-cache, must-revalidate` pada halaman autentikasi (/login, /register).',
                })
              );
            }
          }
        } catch {
          // abaikan sub-rute yang tidak tersedia
        }
      }
    }

    if (await checkCancelled()) return handleCancelled(scanJobId);

    // Step 8: Broken Links & Exposed Paths Check (termasuk Laravel Log, Swagger, Sitemap, TRACE)
    const pathResult = await scanExposedPathsAndLinks({
      origin,
      allowedHost,
      homepageHtml,
      httpClient,
      scanMode: job.scan_mode,
      isCancelledFn: checkCancelled,
    });
    allFindings.push(...pathResult.findings);

    if (await checkCancelled()) return handleCancelled(scanJobId);

    // Step 8b: Modul 8 v4.0 — Client Secret / API Key Leak, Komentar Sensitif & Open Redirect
    await updateProgress(56, 'Memindai kebocoran API Key/Secret JS Frontend, Open Redirect & DOM Sink...');
    const clientSecretFindings = await scanApiAndClientSecrets({
      finalUrl,
      origin,
      allowedHost,
      homepageHtml,
      httpClient,
      scanMode: job.scan_mode,
      isCancelledFn: checkCancelled,
    });
    allFindings.push(...clientSecretFindings);

    if (await checkCancelled()) return handleCancelled(scanJobId);

    // Step 9: Deep Scan / Authenticated Bot Crawling dengan Playwright v4 (Visual Bug Hunter)
    if (job.scan_mode === 'deep' || job.use_auth_bot) {
      let decryptedCredentials = null;
      if (job.use_auth_bot && job.auth_credentials_encrypted) {
        decryptedCredentials = JSON.parse(decryptSecret(job.auth_credentials_encrypted));
      }

      try {
        const botResult = await runPlaywrightAuthenticatedCrawl({
          scanJobId,
          userId: job.user_id,
          startUrl: finalUrl,
          allowedHost,
          credentials: decryptedCredentials,
          seedUrls: pathResult.discoveredInternalLinks || [],
          maxPages: job.max_pages || 12,
          rateLimitMs: job.rate_limit_ms || 450,
          timeoutMs: job.timeout_ms || 12000,
          isCancelledFn: checkCancelled,
          onProgress: updateProgress,
        });

        allFindings.push(...botResult.findings);
        screenshots = botResult.screenshots;
      } catch (botErr) {
        console.warn(`[Worker] Bot Playwright dilewati pada scan #${scanJobId}:`, botErr.message);
        const { createFinding } = await import('../utils/owaspMapper.js');
        allFindings.push(
          createFinding({
            category: 'authenticated_bot',
            title: 'Browser Playwright Belum Terpasang — Pemindaian Pasif Tetap Selesai',
            severity: 'low',
            owaspKey: 'A05',
            urlAffected: finalUrl,
            evidenceSummary: `Bot Playwright belum dapat dijalankan (${botErr.message.slice(0, 180)}). Semua 7 modul scanner HTTP/SSL/DNS tetap dijalankan penuh.`,
            remediation:
              'Jalankan perintah `cd worker && npx.cmd playwright install chromium` sekali saja untuk mengaktifkan crawling halaman internal dan tangkapan layar otomatis.',
          })
        );
      }
    }

    if (await checkCancelled()) return handleCancelled(scanJobId);

    // Step 10: Deduplikasi & Perbandingan dengan Scan Sebelumnya
    await updateProgress(90, 'Memetakan OWASP Top 10, menghitung Skor A–F & menyusun ringkasan AI...');
    const uniqueFindings = deduplicateFindings(allFindings);
    const prevScans = await query(
      `SELECT id FROM scan_jobs
       WHERE target_id = ? AND id < ? AND status = 'completed'
       ORDER BY id DESC LIMIT 1`,
      [job.target_id, scanJobId]
    );

    let finalFindings = uniqueFindings;
    if (prevScans.length) {
      const prevFindings = await query('SELECT * FROM findings WHERE scan_job_id = ?', [prevScans[0].id]);
      finalFindings = applyDiffAgainstPrevious(uniqueFindings, prevFindings);
    }

    // Step 11: Hitung Skor Keamanan A-F & Rincian per Kategori
    const scoreResult = calculateSecurityScores(finalFindings);

    // Step 12: Simpan Findings ke MariaDB
    for (const f of finalFindings) {
      await query(
        `INSERT INTO findings
          (scan_job_id, fingerprint, category, title, severity, owasp_category,
           url_affected, evidence_summary, remediation, config_snippet, status)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          scanJobId,
          f.fingerprint,
          f.category,
          f.title,
          f.severity,
          f.owasp_category,
          f.url_affected,
          f.evidence_summary,
          f.remediation,
          f.config_snippet,
          f.status,
        ]
      );
    }

    // Step 13: Simpan Screenshots Bot beserta telemetri & detail console error per halaman
    for (const shot of screenshots) {
      await query(
        `INSERT INTO scan_screenshots
          (scan_job_id, page_url, page_title, http_status, load_time_ms,
           console_errors_count, console_errors_json, page_metrics_json, file_path)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          scanJobId,
          shot.page_url,
          shot.page_title,
          shot.http_status,
          shot.load_time_ms ?? null,
          shot.console_errors_count,
          shot.console_errors?.length ? JSON.stringify(shot.console_errors) : null,
          shot.page_metrics ? JSON.stringify(shot.page_metrics) : null,
          shot.file_path,
        ]
      );
    }

    // Step 14: AI Layer — Ringkasan Eksekutif & Rekomendasi (Pasca-Redaksi)
    const aiReport = await generateAiSummaryForWorker({
      domainUrl: job.domain_url,
      score: scoreResult.score,
      grade: scoreResult.grade,
      findings: finalFindings,
    });

    await query(
      `INSERT INTO ai_reports (scan_job_id, executive_summary, recommendations_md, model_used)
       VALUES (?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE
         executive_summary = VALUES(executive_summary),
         recommendations_md = VALUES(recommendations_md),
         model_used = VALUES(model_used)`,
      [scanJobId, aiReport.executiveSummary, aiReport.recommendationsMd, aiReport.modelUsed]
    );

    // Step 15: Perbarui status scan selesai
    await query(
      `UPDATE scan_jobs
       SET status = 'completed',
           progress_percent = 100,
           progress_message = 'Pemindaian selesai!',
           security_score = ?,
           security_grade = ?,
           category_scores_json = ?,
           tech_stack_json = ?,
           finished_at = NOW()
       WHERE id = ?`,
      [
        scoreResult.score,
        scoreResult.grade,
        JSON.stringify({
          ...scoreResult.categoryScores,
          _access_audit: pathResult.accessAudit || [],
        }),
        JSON.stringify(techStack),
        scanJobId,
      ]
    );

    // Step 16: Kirim notifikasi jika ditemukan temuan Critical atau SSL segera kedaluwarsa
    const criticalActive = finalFindings.filter(
      (f) => f.severity === 'critical' && f.status !== 'resolved'
    );
    await dispatchCriticalAlerts({
      user: {
        email: job.user_email,
        name: job.user_name,
        telegram_chat_id: job.telegram_chat_id,
      },
      target: {
        domain_url: job.domain_url,
        normalized_host: job.normalized_host,
      },
      scanJobId,
      score: scoreResult.score,
      grade: scoreResult.grade,
      criticalFindings: criticalActive,
      sslExpiringSoonDays,
      notifyChannel,
    });

    console.log(
      `[Worker] Scan #${scanJobId} (${job.normalized_host}) selesai — Skor ${scoreResult.score} (${scoreResult.grade}), ${finalFindings.length} temuan.`
    );
    return { status: 'completed', score: scoreResult.score, grade: scoreResult.grade };
  } catch (err) {
    console.error(`[Worker] Scan #${scanJobId} gagal:`, err.message);
    const friendlyMessage = formatFriendlyScanError(err.message);
    await query(
      "UPDATE scan_jobs SET status = 'failed', error_message = ?, finished_at = NOW() WHERE id = ?",
      [friendlyMessage.slice(0, 1000), scanJobId]
    );
    throw err;
  }
}

function formatFriendlyScanError(rawMessage) {
  const msg = String(rawMessage || '').trim();
  const lower = msg.toLowerCase();

  if (/enotfound|eai_again|getaddrinfo/i.test(lower)) {
    return 'Domain website tidak dapat ditemukan (DNS tidak merespons atau alamat domain salah).';
  }
  if (/econnrefused|econnreset|socket hang up/i.test(lower)) {
    return 'Server website tujuan menolak atau memutus koneksi (kemungkinan server sedang mati atau diblokir firewall).';
  }
  if (/etimedout|timeout|aborted/i.test(lower)) {
    return 'Koneksi ke website tujuan terlalu lama (timeout). Coba ulangi beberapa saat lagi atau pastikan website sedang online.';
  }
  if (/certificate|ssl|tls|unable to verify/i.test(lower)) {
    return 'Terjadi kendala sertifikat SSL/HTTPS pada website tujuan sehingga koneksi aman gagal dibuat.';
  }
  if (/ssrf|private ip|localhost|127\.0\.0\.1/i.test(lower)) {
    return 'Alamat tujuan diblokir oleh proteksi keamanan SSRF karena mengarah ke jaringan lokal/privat.';
  }
  if (/is not defined|cannot access|cannot read properties|referenceerror|typeerror|syntaxerror/i.test(lower)) {
    return 'Terjadi gangguan internal pada modul pemindai. Silakan perbarui aplikasi atau klik "Coba Scan Ulang".';
  }
  return msg
    ? `Pemindaian terhenti karena kendala koneksi atau respons server (${msg.slice(0, 160)}). Silakan coba Scan Ulang.`
    : 'Pemindaian gagal diselesaikan. Silakan klik Coba Scan Ulang.';
}

async function handleCancelled(scanJobId) {
  await query("UPDATE scan_jobs SET status = 'cancelled', finished_at = NOW() WHERE id = ?", [
    scanJobId,
  ]);
  console.log(`[Worker] Scan #${scanJobId} dihentikan karena dibatalkan pengguna.`);
  return { status: 'cancelled' };
}
