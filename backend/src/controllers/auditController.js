import { query } from '../config/database.js';
import { asyncHandler } from '../middleware/errorHandler.js';
import { getUserDailyQuotaStatus } from '../middleware/quotaMiddleware.js';
import { enrichFindingExplanation } from '../utils/findingEnricher.js';
import { buildSingleFindingAiPrompt } from '../utils/fixPromptBuilder.js';
import { generateExecutiveSummaryPdfBuffer } from '../services/pdfService.js';
import { getEffectivePlans } from '../services/billingService.js';

export const listAuditLogs = asyncHandler(async (req, res) => {
  const limit = Math.max(1, Math.min(200, Number(req.query.limit || 50)));
  const isAdmin = req.user.role === 'admin' && req.query.scope === 'all';

  const sql = isAdmin
    ? `SELECT al.*, u.name AS user_name, u.email AS user_email, t.domain_url
       FROM audit_logs al
       LEFT JOIN users u ON u.id = al.user_id
       LEFT JOIN targets t ON t.id = al.target_id
       ORDER BY al.created_at DESC
       LIMIT ?`
    : `SELECT al.*, u.name AS user_name, u.email AS user_email, t.domain_url
       FROM audit_logs al
       LEFT JOIN users u ON u.id = al.user_id
       LEFT JOIN targets t ON t.id = al.target_id
       WHERE al.user_id = ? OR al.user_id IS NULL
       ORDER BY al.created_at DESC
       LIMIT ?`;

  const params = isAdmin ? [limit] : [req.user.id, limit];
  const logs = await query(sql, params);

  res.json({
    success: true,
    logs: logs.map((l) => ({
      ...l,
      user_name: l.user_name || 'Sistem / Auto-Deploy',
      user_email: l.user_email || '-',
      details: l.details_json ? JSON.parse(l.details_json) : null,
    })),
  });
});

export const deleteAuditLogItem = asyncHandler(async (req, res) => {
  await query('DELETE FROM audit_logs WHERE id = ? AND (user_id = ? OR user_id IS NULL)', [
    Number(req.params.id),
    req.user.id,
  ]);
  res.json({ success: true, message: 'Log aktivitas berhasil dihapus.' });
});

export const clearAuditLogs = asyncHandler(async (req, res) => {
  const resDel = await query('DELETE FROM audit_logs WHERE user_id = ? OR user_id IS NULL', [
    req.user.id,
  ]);
  res.json({
    success: true,
    deletedCount: Number(resDel?.affectedRows || 0),
    message: 'Seluruh Audit Log aktivitas berhasil dibersihkan.',
  });
});

export const getQuotaUsage = asyncHandler(async (req, res) => {
  const quota = await getUserDailyQuotaStatus(req.user.id, req.user.scan_quota_daily);
  res.json({ success: true, quota });
});

function safeParseJson(str, fallback = null) {
  if (!str) return fallback;
  try {
    return typeof str === 'string' ? JSON.parse(str) : str;
  } catch {
    return fallback;
  }
}

/**
 * GET /api/audit/vulnerability-summary
 * Mengumpulkan peta kelemahan aktif dari seluruh website milik user (Scan URL terbaru + SAST kodingan terbaru)
 * beserta langkah penanganan & AI prompt perbaikan yang 100% defensif.
 */
async function buildVulnerabilitySummaryData(userId) {

  const latestScans = await query(
    `SELECT sj.id AS scan_id, sj.target_id, sj.scan_mode, sj.security_score, sj.security_grade,
            sj.category_scores_json, sj.finished_at, t.domain_url, t.normalized_host
     FROM scan_jobs sj
     INNER JOIN (
       SELECT sj2.target_id, MAX(sj2.id) AS latest_id
       FROM scan_jobs sj2
       INNER JOIN targets t2 ON t2.id = sj2.target_id
       WHERE t2.user_id = ? AND sj2.status = 'completed'
       GROUP BY sj2.target_id
     ) latest ON latest.latest_id = sj.id
     INNER JOIN targets t ON t.id = sj.target_id
     ORDER BY sj.security_score ASC, sj.id DESC`,
    [userId]
  );

  const websites = [];
  for (const s of latestScans) {
    const rawFindings = await query(
      `SELECT * FROM findings
       WHERE scan_job_id = ? AND status != 'resolved'
       ORDER BY FIELD(severity, 'critical', 'high', 'medium', 'low'), id ASC
       LIMIT 35`,
      [s.scan_id]
    );

    const catPayload = safeParseJson(s.category_scores_json, {});
    const openDoors = Array.isArray(catPayload?._access_audit)
      ? catPayload._access_audit.filter((d) => d.status === 'vulnerable' || d.status === 'review')
      : [];

    const targetPayload = {
      id: s.target_id,
      domain_url: s.domain_url,
      normalized_host: s.normalized_host,
    };

    const enriched = rawFindings.map((f) =>
      enrichFindingExplanation({
        ...f,
        ai_fix_prompt: buildSingleFindingAiPrompt({ target: targetPayload, finding: f }),
      })
    );

    const counts = { critical: 0, high: 0, medium: 0, low: 0 };
    for (const f of enriched) {
      if (counts[f.severity] !== undefined) counts[f.severity] += 1;
    }

    websites.push({
      targetId: s.target_id,
      scanId: s.scan_id,
      domainUrl: s.domain_url,
      host: s.normalized_host,
      scanMode: s.scan_mode,
      score: Number(s.security_score ?? 0),
      grade: s.security_grade || 'C',
      finishedAt: s.finished_at,
      counts,
      totalActive: enriched.length,
      openDoors,
      findings: enriched,
    });
  }

  let sastProjects = [];
  try {
    const latestSast = await query(
      `SELECT r.*
       FROM code_audit_runs r
       INNER JOIN (
         SELECT project_name, MAX(id) AS latest_id
         FROM code_audit_runs
         WHERE user_id = ?
         GROUP BY project_name
       ) latest ON latest.latest_id = r.id
       ORDER BY r.score ASC, r.id DESC`,
      [userId]
    );

    sastProjects = latestSast.map((r) => {
      const summary = safeParseJson(r.summary_json, {});
      const findings = safeParseJson(r.findings_json, []).filter((f) => f.diff_status !== 'resolved');
      const cveAudit = safeParseJson(r.cve_audit_json, { vulnerabilities: [] });
      return {
        runId: r.id,
        projectName: r.project_name,
        projectPath: r.project_path,
        sourceType: r.source_type,
        score: Number(r.score ?? 100),
        grade: r.grade || 'A',
        totalFindings: Number(r.total_findings || 0),
        cveCount: Number(r.cve_count || 0),
        createdAt: r.created_at,
        severityBreakdown: summary?.severityBreakdown || { critical: 0, high: 0, medium: 0, low: 0 },
        findings: findings.slice(0, 15),
        cves: (cveAudit?.vulnerabilities || []).slice(0, 10),
        aiFixPrompt: r.ai_fix_prompt || '',
      };
    });
  } catch {
    sastProjects = [];
  }

  return {
    websites,
    sastProjects,
  };
}

export const getVulnerabilitySummary = asyncHandler(async (req, res) => {
  const data = await buildVulnerabilitySummaryData(req.user.id);
  res.json({
    success: true,
    defenseUnlocked: req.user.role === 'admin' || Boolean(req.user.defense_access),
    ...data,
  });
});

export const exportExecutiveSummaryPdf = asyncHandler(async (req, res) => {
  if (req.user.role !== 'admin' && !req.user.defense_access) {
    const plans = await getEffectivePlans();
    const pSingle = Number(plans.find((p) => p.id === 'complete_single')?.price || 15000).toLocaleString('id-ID');
    const pMonth = Number(plans.find((p) => p.id === 'complete_monthly')?.price || 49000).toLocaleString('id-ID');
    return res.status(402).json({
      success: false,
      code: 'PAYMENT_REQUIRED',
      message: `Akses Penanganan Celah & Export PDF Gabungan memerlukan Paket Komplit (Rp ${pSingle}) atau Paket Komplit Pro Bulanan (Rp ${pMonth}).`,
    });
  }
  const data = await buildVulnerabilitySummaryData(req.user.id);
  const buffer = await generateExecutiveSummaryPdfBuffer(data);

  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Jakarta',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).formatToParts(new Date());
  const dateSlug = `${parts.find((p) => p.type === 'day')?.value || '01'}-${
    parts.find((p) => p.type === 'month')?.value || '01'
  }-${parts.find((p) => p.type === 'year')?.value || '2026'}`;

  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader(
    'Content-Disposition',
    `attachment; filename="BugScoutWeb-Ringkasan-Semua-Website-${dateSlug}.pdf"`
  );
  res.send(buffer);
});
