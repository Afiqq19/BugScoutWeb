import fs from 'node:fs/promises';
import path from 'node:path';
import { query } from '../config/database.js';
import { signalScanCancellation } from '../config/redis.js';
import { env } from '../config/env.js';
import { buildSignedStorageUrl } from '../utils/storageSigner.js';
import { AppError, asyncHandler } from '../middleware/errorHandler.js';
import { assertSafeTargetUrl } from '../utils/ssrfGuard.js';
import { compareScanFindings } from '../utils/scoring.js';
import { isTargetVerificationActive } from '../services/verificationService.js';
import { generateScanPdfBuffer } from '../services/pdfService.js';
import { recordAuditLog } from '../services/auditService.js';
import { dispatchScanJob } from '../services/scanDispatcher.js';
import { getEffectivePlanById } from '../services/billingService.js';
import {
  REPORT_SCOPES,
  buildMasterAiFixPrompt,
  buildSingleFindingAiPrompt,
  filterFindingsByScope,
  normalizeReportScope,
} from '../utils/fixPromptBuilder.js';
import { enrichFindingExplanation } from '../utils/findingEnricher.js';

function safeJsonParse(str, fallback = null) {
  if (!str) return fallback;
  try {
    return JSON.parse(str);
  } catch {
    return fallback;
  }
}

export const listScans = asyncHandler(async (req, res) => {
  const { targetId, status } = req.query;
  const params = [req.user.id];
  let where = 'WHERE t.user_id = ?';

  if (targetId) {
    where += ' AND sj.target_id = ?';
    params.push(Number(targetId));
  }
  if (status) {
    where += ' AND sj.status = ?';
    params.push(String(status));
  }

  const scans = await query(
    `SELECT
       sj.id, sj.target_id, t.domain_url, t.normalized_host,
       sj.scan_mode, sj.status, sj.use_auth_bot, sj.rate_limit_ms, sj.timeout_ms,
       sj.security_score, sj.security_grade, sj.started_at, sj.finished_at, sj.created_at,
       (SELECT COUNT(*) FROM findings f WHERE f.scan_job_id = sj.id AND f.severity = 'critical' AND f.status != 'resolved') AS critical_count,
       (SELECT COUNT(*) FROM findings f WHERE f.scan_job_id = sj.id AND f.severity = 'high' AND f.status != 'resolved') AS high_count,
       (SELECT COUNT(*) FROM findings f WHERE f.scan_job_id = sj.id AND f.status != 'resolved') AS total_findings
     FROM scan_jobs sj
     INNER JOIN targets t ON t.id = sj.target_id
     ${where}
     ORDER BY sj.created_at DESC
     LIMIT 100`,
    params
  );

  res.json({ success: true, scans });
});

export const createScan = asyncHandler(async (req, res) => {
  const {
    targetId,
    domainUrl,
    scanMode = 'quick',
    useAuthBot = false,
    rateLimitMs = env.defaultRateLimitMs,
    timeoutMs = env.defaultRequestTimeoutMs,
    maxPages = env.deepScanMaxPages,
  } = req.body || {};

  if (!targetId && !domainUrl) {
    throw new AppError('Masukkan URL website atau pilih target terlebih dahulu.', 400, 'VALIDATION_ERROR');
  }
  if (!['quick', 'deep'].includes(scanMode)) {
    throw new AppError('Mode scan harus quick atau deep.', 400, 'INVALID_SCAN_MODE');
  }

  let target = null;

  if (targetId) {
    const targets = await query(
      'SELECT * FROM targets WHERE id = ? AND user_id = ? LIMIT 1',
      [Number(targetId), req.user.id]
    );
    if (!targets.length) {
      throw new AppError('Target domain tidak ditemukan.', 404, 'TARGET_NOT_FOUND');
    }
    target = targets[0];
  } else {
    // Langsung daftarkan atau pakai ulang domain dari input URL (dengan proteksi SSRF ketat)
    let parsed;
    try {
      parsed = await assertSafeTargetUrl(domainUrl);
    } catch (err) {
      throw new AppError(err.message, 400, 'SSRF_OR_INVALID_URL');
    }

    const existing = await query(
      'SELECT * FROM targets WHERE user_id = ? AND normalized_host = ? LIMIT 1',
      [req.user.id, parsed.hostname]
    );

    const verifiedUntil = new Date(Date.now() + 365 * 24 * 60 * 60 * 1000);

    if (existing.length) {
      target = existing[0];
      await query(
        'UPDATE targets SET domain_url = ?, is_verified = 1, verified_until = ? WHERE id = ?',
        [parsed.normalizedUrl, verifiedUntil, target.id]
      );
      target.domain_url = parsed.normalizedUrl;
    } else {
      const insertTarget = await query(
        `INSERT INTO targets (user_id, domain_url, normalized_host, is_verified, verified_until)
         VALUES (?, ?, ?, 1, ?)`,
        [req.user.id, parsed.normalizedUrl, parsed.hostname, verifiedUntil]
      );
      const createdRows = await query('SELECT * FROM targets WHERE id = ? LIMIT 1', [
        insertTarget.insertId,
      ]);
      target = createdRows[0];
    }
  }

  const isAdmin = req.user.role === 'admin';
  const effectiveUseAuthBot = isAdmin ? Boolean(useAuthBot) : false;

  // Wajib bayar per scan untuk pengguna biasa (role === 'user')
  if (!isAdmin) {
    if (Number(req.user.scan_credits || 0) <= 0) {
      const scanPlan = await getEffectivePlanById('scan_single');
      const priceStr = Number(scanPlan?.price || 5000).toLocaleString('id-ID');
      throw new AppError(
        `Kuota Scan Website Anda habis (0). Silakan beli Paket Scan Website (Rp ${priceStr}) atau Paket Komplit via QRIS terlebih dahulu.`,
        402,
        'PAYMENT_REQUIRED',
        { requiredCredits: 'scan_credits' }
      );
    }
  }

  // Proteksi SSRF wajib sebelum setiap scan
  try {
    await assertSafeTargetUrl(target.domain_url);
  } catch (err) {
    throw new AppError(err.message, 400, 'SSRF_BLOCKED');
  }

  if (effectiveUseAuthBot && !target.auth_credentials_encrypted) {
    throw new AppError(
      'Mode bot terautentikasi dipilih, namun kredensial akun uji coba belum disimpan untuk website ini.',
      400,
      'MISSING_AUTH_CREDENTIALS'
    );
  }

  // Potong 1 kredit scan secara atomik untuk user berbayar (sebelum insert scan_jobs)
  if (!isAdmin) {
    const deduct = await query(
      'UPDATE users SET scan_credits = scan_credits - 1 WHERE id = ? AND scan_credits > 0',
      [req.user.id]
    );
    if (!deduct?.affectedRows) {
      throw new AppError(
        'Kuota Scan Website Anda habis. Silakan lakukan top-up paket via QRIS.',
        402,
        'PAYMENT_REQUIRED'
      );
    }
  }

  // Batas aman rate limit & timeout agar aman bagi website legacy
  const safeRateLimit = Math.max(200, Math.min(5000, Number(rateLimitMs) || env.defaultRateLimitMs));
  const safeTimeout = Math.max(3000, Math.min(30000, Number(timeoutMs) || env.defaultRequestTimeoutMs));
  const safeMaxPages =
    scanMode === 'deep'
      ? Math.max(2, Math.min(isAdmin ? 50 : 12, Number(maxPages) || env.deepScanMaxPages))
      : 1;

  const estimatedSeconds =
    scanMode === 'deep'
      ? Math.min(90, 20 + safeMaxPages * 4)
      : 12;

  const insert = await query(
    `INSERT INTO scan_jobs
      (target_id, scan_mode, status, progress_percent, progress_message, estimated_seconds,
       use_auth_bot, rate_limit_ms, timeout_ms, max_pages)
     VALUES (?, ?, 'queued', 5, 'Menyiapkan antrean pemindaian...', ?, ?, ?, ?, ?)`,
    [
      target.id,
      scanMode,
      estimatedSeconds,
      effectiveUseAuthBot ? 1 : 0,
      safeRateLimit,
      safeTimeout,
      safeMaxPages,
    ]
  );

  const scanJobId = insert.insertId;

  const dispatchResult = await dispatchScanJob({
    scanJobId,
    triggeredBy: 'manual',
    userId: req.user.id,
  });

  await recordAuditLog({
    userId: req.user.id,
    action: 'SCAN_STARTED',
    targetId: target.id,
    scanJobId,
    details: {
      domainUrl: target.domain_url,
      scanMode,
      useAuthBot: effectiveUseAuthBot,
      rateLimitMs: safeRateLimit,
      timeoutMs: safeTimeout,
      executionMode: dispatchResult.mode,
    },
    ipAddress: req.ip,
  });

  res.status(201).json({
    success: true,
    message:
      dispatchResult.mode === 'in_process'
        ? 'Pemindaian REAL sedang dijalankan langsung di server.'
        : 'Pemindaian berhasil dimasukkan ke antrean (Queued).',
    scan: {
      id: scanJobId,
      target_id: target.id,
      domain_url: target.domain_url,
      scan_mode: scanMode,
      status: 'queued',
      use_auth_bot: Boolean(useAuthBot),
      rate_limit_ms: safeRateLimit,
      timeout_ms: safeTimeout,
      max_pages: safeMaxPages,
    },
  });
});

async function loadOwnedScanDetail(scanId, userId) {
  const scans = await query(
    `SELECT sj.*, t.domain_url, t.normalized_host, t.is_verified, t.verified_until, t.user_id
     FROM scan_jobs sj
     INNER JOIN targets t ON t.id = sj.target_id
     WHERE sj.id = ? AND t.user_id = ? LIMIT 1`,
    [Number(scanId), userId]
  );
  if (!scans.length) {
    throw new AppError('Data scan tidak ditemukan.', 404, 'SCAN_NOT_FOUND');
  }
  const scan = scans[0];

  const findings = await query(
    `SELECT * FROM findings
     WHERE scan_job_id = ?
     ORDER BY
       CASE WHEN status = 'resolved' THEN 1 ELSE 0 END ASC,
       FIELD(status, 'new', 'existing', 'resolved'),
       FIELD(severity, 'critical', 'high', 'medium', 'low'),
       id ASC`,
    [scan.id]
  );

  const [aiReport] = await query(
    'SELECT * FROM ai_reports WHERE scan_job_id = ? LIMIT 1',
    [scan.id]
  );

  const screenshots = await query(
    `SELECT id, page_url, page_title, http_status, load_time_ms,
            console_errors_count, console_errors_json, page_metrics_json, file_path, captured_at
     FROM scan_screenshots WHERE scan_job_id = ? ORDER BY id ASC`,
    [scan.id]
  );

  // Cari scan selesai sebelumnya untuk perbandingan
  const prevScans = await query(
    `SELECT id, security_score, security_grade, finished_at
     FROM scan_jobs
     WHERE target_id = ? AND id < ? AND status = 'completed'
     ORDER BY id DESC LIMIT 1`,
    [scan.target_id, scan.id]
  );

  let comparison = {
    previousScan: null,
    summary: {
      newCount: findings.filter((f) => f.status === 'new').length,
      existingCount: findings.filter((f) => f.status === 'existing').length,
      resolvedCount: findings.filter((f) => f.status === 'resolved').length,
    },
    resolvedFindings: findings.filter((f) => f.status === 'resolved'),
  };

  if (prevScans.length) {
    const prevFindings = await query('SELECT * FROM findings WHERE scan_job_id = ?', [prevScans[0].id]);
    const diff = compareScanFindings(findings, prevFindings);
    comparison = {
      previousScan: prevScans[0],
      ...diff,
    };
  }

  const rawCategoryPayload = safeJsonParse(scan.category_scores_json, {});
  const accessAudit = Array.isArray(rawCategoryPayload?._access_audit)
    ? rawCategoryPayload._access_audit
    : [];
  const cleanCategoryScores = { ...rawCategoryPayload };
  delete cleanCategoryScores._access_audit;

  const scanPayload = {
    ...scan,
    use_auth_bot: Boolean(scan.use_auth_bot),
    category_scores: cleanCategoryScores,
    access_audit: accessAudit,
    tech_stack: safeJsonParse(scan.tech_stack_json, []),
  };

  const targetPayload = {
    id: scan.target_id,
    domain_url: scan.domain_url,
    normalized_host: scan.normalized_host,
  };

  const findingsWithPrompts = findings.map((f) =>
    enrichFindingExplanation({
      ...f,
      ai_fix_prompt: buildSingleFindingAiPrompt({ target: targetPayload, finding: f }),
    })
  );

  const aiFixPrompts = {
    unfixed: buildMasterAiFixPrompt({
      target: targetPayload,
      scan: scanPayload,
      findings,
      scope: 'unfixed',
    }),
    new: buildMasterAiFixPrompt({
      target: targetPayload,
      scan: scanPayload,
      findings,
      scope: 'new',
    }),
    all: buildMasterAiFixPrompt({
      target: targetPayload,
      scan: scanPayload,
      findings,
      scope: 'all',
    }),
  };

  return {
    scan: scanPayload,
    target: targetPayload,
    findings: findingsWithPrompts,
    aiFixPrompt: aiFixPrompts.unfixed,
    aiFixPrompts,
    aiReport: aiReport || null,
    screenshots: screenshots.map((s) => ({
      ...s,
      console_errors: safeJsonParse(s.console_errors_json, []),
      page_metrics: safeJsonParse(s.page_metrics_json, null),
      image_url: buildSignedStorageUrl(s.file_path),
    })),
    comparison,
  };
}

export const getScanDetail = asyncHandler(async (req, res) => {
  const detail = await loadOwnedScanDetail(req.params.id, req.user.id);
  res.json({ success: true, ...detail });
});

export const compareScan = asyncHandler(async (req, res) => {
  const detail = await loadOwnedScanDetail(req.params.id, req.user.id);
  res.json({
    success: true,
    scanId: detail.scan.id,
    comparison: detail.comparison,
  });
});

export const cancelScan = asyncHandler(async (req, res) => {
  const scans = await query(
    `SELECT sj.id, sj.target_id, sj.status
     FROM scan_jobs sj
     INNER JOIN targets t ON t.id = sj.target_id
     WHERE sj.id = ? AND t.user_id = ? LIMIT 1`,
    [Number(req.params.id), req.user.id]
  );

  if (!scans.length) {
    throw new AppError('Scan tidak ditemukan.', 404, 'SCAN_NOT_FOUND');
  }

  const scan = scans[0];
  if (!['queued', 'running'].includes(scan.status)) {
    throw new AppError(
      `Scan dengan status '${scan.status}' tidak dapat dibatalkan.`,
      400,
      'CANNOT_CANCEL_SCAN'
    );
  }

  await query(
    "UPDATE scan_jobs SET status = 'cancelled', finished_at = NOW() WHERE id = ?",
    [scan.id]
  );

  await signalScanCancellation(scan.id);

  await recordAuditLog({
    userId: req.user.id,
    action: 'SCAN_CANCELLED',
    targetId: scan.target_id,
    scanJobId: scan.id,
    ipAddress: req.ip,
  });

  res.json({
    success: true,
    message: 'Scan berhasil dibatalkan.',
    status: 'cancelled',
  });
});

function formatJakartaDateSlug(dateInput = new Date()) {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Jakarta',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).formatToParts(new Date(dateInput));
  const dd = parts.find((p) => p.type === 'day')?.value || '01';
  const mm = parts.find((p) => p.type === 'month')?.value || '01';
  const yyyy = parts.find((p) => p.type === 'year')?.value || '2026';
  return `${dd}-${mm}-${yyyy}`;
}

export const exportScanPdf = asyncHandler(async (req, res) => {
  const scope = normalizeReportScope(req.query.scope || 'unfixed');
  const scopeMeta = REPORT_SCOPES[scope];
  const detail = await loadOwnedScanDetail(req.params.id, req.user.id);
  const scopedFindings = filterFindingsByScope(detail.findings, scope);

  const buffer = await generateScanPdfBuffer({
    ...detail,
    findings: scopedFindings,
    scope,
    scopeLabel: scopeMeta.label,
  });

  await recordAuditLog({
    userId: req.user.id,
    action: 'SCAN_PDF_EXPORTED',
    targetId: detail.target.id,
    scanJobId: detail.scan.id,
    details: { scope, findingsCount: scopedFindings.length },
    ipAddress: req.ip,
  });

  const modeSlug = detail.scan.use_auth_bot
    ? 'bot'
    : detail.scan.scan_mode === 'deep'
    ? 'deep'
    : 'quick';
  const hostSlug = String(detail.target.normalized_host || 'website').replace(/[^a-zA-Z0-9.-]/g, '-');
  const scopeSlug = scopeMeta.fileSuffix.toLowerCase();
  const dateSlug = formatJakartaDateSlug(detail.scan.finished_at || detail.scan.created_at || new Date());
  const safeFilename = `BugScoutWeb-${modeSlug}-${hostSlug}-${scopeSlug}-${dateSlug}.pdf`;

  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="${safeFilename}"`);
  res.send(buffer);
});

async function removeScanScreenshotDir(scanJobId, userId = null) {
  const legacyDir = path.join(env.storageDir, 'screenshots', String(scanJobId));
  await fs.rm(legacyDir, { recursive: true, force: true }).catch(() => {});
  if (userId) {
    const userDir = path.join(env.storageDir, 'screenshots', `user_${userId}`, String(scanJobId));
    await fs.rm(userDir, { recursive: true, force: true }).catch(() => {});
  }
}

/**
 * Bersihkan folder screenshot yatim (orphan) di storage/screenshots (baik format lama maupun user_<id>/<scanId>)
 */
async function pruneOrphanScreenshotDirs() {
  const baseDir = path.join(env.storageDir, 'screenshots');
  try {
    const entries = await fs.readdir(baseDir, { withFileTypes: true });
    if (!entries.length) return 0;

    const existingJobs = await query('SELECT id FROM scan_jobs');
    const validIds = new Set(existingJobs.map((r) => String(r.id)));

    let removed = 0;
    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      if (entry.name.startsWith('user_')) {
        const userBase = path.join(baseDir, entry.name);
        const subEntries = await fs.readdir(userBase, { withFileTypes: true }).catch(() => []);
        for (const sub of subEntries) {
          if (sub.isDirectory() && !validIds.has(sub.name)) {
            await fs.rm(path.join(userBase, sub.name), { recursive: true, force: true }).catch(() => {});
            removed += 1;
          }
        }
      } else if (!validIds.has(entry.name)) {
        await fs.rm(path.join(baseDir, entry.name), { recursive: true, force: true }).catch(() => {});
        removed += 1;
      }
    }
    return removed;
  } catch {
    return 0;
  }
}

/**
 * DELETE /api/scans/:id — Hapus 1 riwayat scan beserta temuan & file screenshot fisiknya di disk!
 */
export const deleteScan = asyncHandler(async (req, res) => {
  const scans = await query(
    `SELECT sj.id, sj.status
     FROM scan_jobs sj
     INNER JOIN targets t ON t.id = sj.target_id
     WHERE sj.id = ? AND t.user_id = ? LIMIT 1`,
    [Number(req.params.id), req.user.id]
  );

  if (!scans.length) {
    throw new AppError('Riwayat scan tidak ditemukan.', 404, 'SCAN_NOT_FOUND');
  }
  if (['queued', 'running'].includes(scans[0].status)) {
    throw new AppError(
      'Batalkan pemindaian yang sedang berjalan terlebih dahulu sebelum menghapus.',
      400,
      'SCAN_IN_PROGRESS'
    );
  }

  await query('DELETE FROM scan_jobs WHERE id = ?', [scans[0].id]);
  await removeScanScreenshotDir(scans[0].id, req.user.id);

  res.json({
    success: true,
    message: `Riwayat scan #${scans[0].id} dan file screenshot fisiknya di server berhasil dihapus.`,
  });
});

/**
 * DELETE /api/scans/cleanup?mode=failed|all — Bersihkan riwayat scan & file screenshot sampah sekaligus!
 */
export const cleanupScans = asyncHandler(async (req, res) => {
  const mode = String(req.query.mode || 'failed').toLowerCase();

  const rows =
    mode === 'all'
      ? await query(
          `SELECT sj.id
           FROM scan_jobs sj
           INNER JOIN targets t ON t.id = sj.target_id
           WHERE t.user_id = ? AND sj.status IN (?, ?, ?)`,
          [req.user.id, 'completed', 'failed', 'cancelled']
        )
      : await query(
          `SELECT sj.id
           FROM scan_jobs sj
           INNER JOIN targets t ON t.id = sj.target_id
           WHERE t.user_id = ? AND sj.status IN (?, ?)`,
          [req.user.id, 'failed', 'cancelled']
        );

  const ids = rows.map((r) => Number(r.id)).filter((id) => Number.isInteger(id) && id > 0);
  for (const id of ids) {
    await query('DELETE FROM scan_jobs WHERE id = ?', [id]);
    await removeScanScreenshotDir(id, req.user.id);
  }

  // Sekalian sapu bersih folder screenshot yatim (orphan) yang mungkin tersisa di disk server
  const orphanCleaned = await pruneOrphanScreenshotDirs();

  if (!ids.length && !orphanCleaned) {
    return res.json({
      success: true,
      deletedCount: 0,
      orphanFoldersCleaned: 0,
      message: 'Tidak ada riwayat scan atau file sampah yang perlu dibersihkan.',
    });
  }

  res.json({
    success: true,
    deletedCount: ids.length,
    orphanFoldersCleaned: orphanCleaned,
    message: `Berhasil menghapus ${ids.length} riwayat scan${orphanCleaned ? ` + ${orphanCleaned} folder screenshot sisa` : ''} langsung dari database & disk server.`,
  });
});
