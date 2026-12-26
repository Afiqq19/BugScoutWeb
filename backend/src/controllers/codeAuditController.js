import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { env } from '../config/env.js';
import { query } from '../config/database.js';
import { AppError, asyncHandler } from '../middleware/errorHandler.js';
import { listSiblingWorkspaces, runSourceCodeAudit } from '../services/codeAuditService.js';
import { checkDependenciesWithOsv } from '../services/dependencyCveService.js';
import { generateCodeAuditPdfBuffer } from '../services/pdfService.js';
import { recordAuditLog } from '../services/auditService.js';
import { getEffectivePlanById } from '../services/billingService.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PROJECT_ROOT = path.resolve(__dirname, '../../../');

function safeParseJson(str, fallback = null) {
  if (!str) return fallback;
  try {
    return typeof str === 'string' ? JSON.parse(str) : str;
  } catch {
    return fallback;
  }
}

function resolveWorkspacesBaseDir() {
  if (env.sastBaseDir && fs.existsSync(env.sastBaseDir)) {
    return env.sastBaseDir;
  }
  if (fs.existsSync('/host-www')) {
    return '/host-www';
  }
  return path.dirname(PROJECT_ROOT);
}

/**
 * Proteksi Anti-Path Traversal (Defense-in-Depth):
 * Memastikan folder proyek SAST hanya berada di dalam direktori workspace resmi (/host-www atau folder proyek),
 * sehingga tidak pernah bisa diarahkan membaca /etc, /root, atau folder sistem server!
 */
function assertSafeWorkspaceProjectPath(rawProjectPath) {
  const baseDir = path.resolve(resolveWorkspacesBaseDir());
  const projectRoot = path.resolve(PROJECT_ROOT);
  const resolved = path.resolve(String(rawProjectPath || '').trim());

  const isInside = (target, root) => {
    const normalizedRoot = root.endsWith(path.sep) ? root : `${root}${path.sep}`;
    return target === root || target.startsWith(normalizedRoot);
  };

  if (!isInside(resolved, baseDir) && !isInside(resolved, projectRoot)) {
    throw new AppError(
      `Akses ditolak: folder audit hanya diizinkan di dalam direktori workspace resmi (${baseDir}).`,
      403,
      'PATH_OUTSIDE_WORKSPACE'
    );
  }

  // Validasi symlink agar tidak bisa lolos lewat symbolic link ke luar workspace
  if (fs.existsSync(resolved)) {
    const realTarget = fs.realpathSync(resolved);
    const realBase = fs.existsSync(baseDir) ? fs.realpathSync(baseDir) : baseDir;
    const realRoot = fs.existsSync(projectRoot) ? fs.realpathSync(projectRoot) : projectRoot;
    if (!isInside(realTarget, realBase) && !isInside(realTarget, realRoot)) {
      throw new AppError(
        'Akses ditolak: symlink mengarah ke luar direktori workspace yang diizinkan.',
        403,
        'SYMLINK_OUTSIDE_WORKSPACE'
      );
    }
  }

  return resolved;
}

function buildSastFingerprint(f) {
  return `${f.rule_id || 'RULE'}::${String(f.file_path || '').toLowerCase()}`;
}

/**
 * Menghitung perbandingan (Baru / Masih Ada / Sudah Diperbaiki) terhadap audit SAST sebelumnya
 * pada proyek yang sama lalu menyimpannya secara permanen di MariaDB (`code_audit_runs`).
 */
async function saveCodeAuditRunWithDiff({ userId, audit }) {
  const projectName = String(audit.projectName || 'Proyek').slice(0, 160);
  const prevRows = await query(
    `SELECT id, score, grade, findings_json, created_at
     FROM code_audit_runs
     WHERE user_id = ? AND project_name = ?
     ORDER BY id DESC
     LIMIT 1`,
    [userId, projectName]
  );

  const currFindings = Array.isArray(audit.findings) ? audit.findings : [];
  let comparison = {
    previousRunId: null,
    previousScore: null,
    previousGrade: null,
    scoreDelta: 0,
    newCount: currFindings.length,
    existingCount: 0,
    resolvedCount: 0,
    resolvedFindings: [],
  };

  let annotatedFindings = currFindings.map((f) => ({ ...f, diff_status: 'new' }));

  if (prevRows.length) {
    const prev = prevRows[0];
    const prevFindings = safeParseJson(prev.findings_json, []).filter(
      (f) => f.diff_status !== 'resolved'
    );
    const prevMap = new Map(prevFindings.map((f) => [buildSastFingerprint(f), f]));
    const currSet = new Set(currFindings.map(buildSastFingerprint));

    annotatedFindings = currFindings.map((f) => ({
      ...f,
      diff_status: prevMap.has(buildSastFingerprint(f)) ? 'existing' : 'new',
    }));

    const resolvedFindings = [];
    for (const [fp, pf] of prevMap.entries()) {
      if (!currSet.has(fp)) {
        resolvedFindings.push({ ...pf, diff_status: 'resolved' });
      }
    }

    comparison = {
      previousRunId: prev.id,
      previousScore: prev.score,
      previousGrade: prev.grade,
      previousDate: prev.created_at,
      scoreDelta: Number(audit.summary?.score || 0) - Number(prev.score || 0),
      newCount: annotatedFindings.filter((f) => f.diff_status === 'new').length,
      existingCount: annotatedFindings.filter((f) => f.diff_status === 'existing').length,
      resolvedCount: resolvedFindings.length,
      resolvedFindings: resolvedFindings.slice(0, 30),
    };
  }

  const cveCount = Number(audit.cveAudit?.vulnerabilities?.length || audit.summary?.cveCount || 0);
  const summaryPayload = {
    ...(audit.summary || {}),
    cveCount,
    cveCheckedCount: Number(
      audit.cveAudit?.checkedCount || audit.summary?.cveCheckedCount || 0
    ),
  };

  const insert = await query(
    `INSERT INTO code_audit_runs
      (user_id, source_type, project_name, project_path, files_scanned, skipped_compiled_files,
       lines_scanned, total_findings, cve_count, score, grade, summary_json,
       findings_json, cve_audit_json, comparison_json, ai_fix_prompt)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      userId,
      String(audit.sourceType || 'server_mss').slice(0, 32),
      projectName,
      String(audit.projectPath || projectName).slice(0, 500),
      Number(summaryPayload.filesScanned || 0),
      Number(summaryPayload.skippedCompiledFiles || 0),
      Number(summaryPayload.linesScanned || 0),
      annotatedFindings.length,
      cveCount,
      Number(summaryPayload.score ?? 100),
      String(summaryPayload.grade || 'A').slice(0, 4),
      JSON.stringify(summaryPayload),
      JSON.stringify(annotatedFindings),
      JSON.stringify(audit.cveAudit || { checkedCount: 0, vulnerabilities: [] }),
      JSON.stringify(comparison),
      String(audit.aiFixPrompt || ''),
    ]
  );

  return {
    ...audit,
    runId: insert.insertId,
    summary: summaryPayload,
    findings: annotatedFindings,
    comparison,
  };
}

export const getWorkspaces = asyncHandler(async (_req, res) => {
  const baseDir = resolveWorkspacesBaseDir();
  const workspaces = await listSiblingWorkspaces(baseDir);
  res.json({
    success: true,
    baseDir,
    currentProject: fs.existsSync('/host-www/BugScoutWeb') ? '/host-www/BugScoutWeb' : PROJECT_ROOT,
    workspaces,
  });
});

export const scanSourceCode = asyncHandler(async (req, res) => {
  const { projectPath } = req.body || {};
  if (!projectPath || !String(projectPath).trim()) {
    throw new AppError('Path folder proyek website wajib diisi.', 400, 'VALIDATION_ERROR');
  }
  const safeProjectPath = assertSafeWorkspaceProjectPath(projectPath);

  let rawResult;
  try {
    rawResult = await runSourceCodeAudit(safeProjectPath);
  } catch (err) {
    throw new AppError(err.message, 400, 'CODE_AUDIT_ERROR');
  }

  const savedAudit = await saveCodeAuditRunWithDiff({
    userId: req.user.id,
    audit: rawResult,
  });

  await recordAuditLog({
    userId: req.user.id,
    action: 'SOURCE_CODE_AUDIT',
    details: {
      runId: savedAudit.runId,
      projectPath: savedAudit.projectPath,
      filesScanned: savedAudit.summary.filesScanned,
      totalFindings: savedAudit.summary.totalFindings,
      cveCount: savedAudit.summary.cveCount,
      score: savedAudit.summary.score,
      grade: savedAudit.summary.grade,
    },
    ipAddress: req.ip,
  });

  res.json({
    success: true,
    audit: savedAudit,
  });
});

/**
 * POST /api/code-audit/check-cve
 * Mengecek daftar dependensi npm/Composer dari folder lokal laptop ke OSV.dev (tanpa upload kode!)
 */
export const checkDependencyCves = asyncHandler(async (req, res) => {
  if (req.user.role !== 'admin' && Number(req.user.audit_credits || 0) <= 0) {
    const sastPlan = await getEffectivePlanById('sast_single');
    const priceStr = Number(sastPlan?.price || 10000).toLocaleString('id-ID');
    throw new AppError(
      `Kuota Audit Kodingan (SAST) Anda habis (0). Silakan beli Paket Audit Kodingan (Rp ${priceStr}) atau Paket Komplit via QRIS terlebih dahulu.`,
      402,
      'PAYMENT_REQUIRED',
      { requiredCredits: 'audit_credits' }
    );
  }
  const { dependencies = [] } = req.body || {};
  const cveAudit = await checkDependenciesWithOsv(Array.isArray(dependencies) ? dependencies : []);
  res.json({
    success: true,
    cveAudit,
  });
});

/**
 * POST /api/code-audit/save-local
 * Menyimpan hasil Audit Lokal Laptop (hanya ringkasan & temuan, BUKAN source code) ke MariaDB
 * agar tercatat di Riwayat SAST & mendapatkan Perbandingan (Baru / Masih Ada / Diperbaiki).
 */
export const saveLocalCodeAudit = asyncHandler(async (req, res) => {
  if (req.user.role !== 'admin') {
    const deduct = await query(
      'UPDATE users SET audit_credits = audit_credits - 1 WHERE id = ? AND audit_credits > 0',
      [req.user.id]
    );
    if (!deduct?.affectedRows) {
      const sastPlan = await getEffectivePlanById('sast_single');
      const priceStr = Number(sastPlan?.price || 10000).toLocaleString('id-ID');
      throw new AppError(
        `Kuota Audit Kodingan (SAST) Anda habis (0). Silakan beli Paket Audit Kodingan (Rp ${priceStr}) atau Paket Komplit via QRIS terlebih dahulu.`,
        402,
        'PAYMENT_REQUIRED',
        { requiredCredits: 'audit_credits' }
      );
    }
  }

  const { auditData } = req.body || {};
  if (!auditData || typeof auditData !== 'object' || !auditData.summary) {
    throw new AppError('Data hasil audit lokal tidak valid.', 400, 'VALIDATION_ERROR');
  }

  const savedAudit = await saveCodeAuditRunWithDiff({
    userId: req.user.id,
    audit: {
      ...auditData,
      sourceType: 'local_laptop',
    },
  });

  await recordAuditLog({
    userId: req.user.id,
    action: 'LOCAL_CODE_AUDIT_SAVED',
    details: {
      runId: savedAudit.runId,
      projectName: savedAudit.projectName,
      totalFindings: savedAudit.summary.totalFindings,
      cveCount: savedAudit.summary.cveCount,
      score: savedAudit.summary.score,
    },
    ipAddress: req.ip,
  });

  res.json({
    success: true,
    audit: savedAudit,
  });
});

export const listCodeAuditHistory = asyncHandler(async (req, res) => {
  const rows = await query(
    `SELECT id, source_type, project_name, project_path, files_scanned, skipped_compiled_files,
            lines_scanned, total_findings, cve_count, score, grade, comparison_json, created_at
     FROM code_audit_runs
     WHERE user_id = ?
     ORDER BY id DESC
     LIMIT 30`,
    [req.user.id]
  );

  res.json({
    success: true,
    history: rows.map((r) => ({
      ...r,
      comparison: safeParseJson(r.comparison_json, null),
    })),
  });
});

export const getCodeAuditHistoryDetail = asyncHandler(async (req, res) => {
  const rows = await query(
    `SELECT * FROM code_audit_runs WHERE id = ? AND user_id = ? LIMIT 1`,
    [Number(req.params.id), req.user.id]
  );
  if (!rows.length) {
    throw new AppError('Riwayat audit kodingan tidak ditemukan.', 404, 'HISTORY_NOT_FOUND');
  }

  const r = rows[0];
  res.json({
    success: true,
    audit: {
      runId: r.id,
      sourceType: r.source_type,
      projectName: r.project_name,
      projectPath: r.project_path,
      scannedAt: r.created_at,
      rulesCount: 44,
      summary: safeParseJson(r.summary_json, {
        filesScanned: r.files_scanned,
        skippedCompiledFiles: r.skipped_compiled_files,
        linesScanned: r.lines_scanned,
        totalFindings: r.total_findings,
        cveCount: r.cve_count,
        score: r.score,
        grade: r.grade,
        severityBreakdown: { critical: 0, high: 0, medium: 0, low: 0 },
      }),
      findings: safeParseJson(r.findings_json, []),
      cveAudit: safeParseJson(r.cve_audit_json, { checkedCount: 0, vulnerabilities: [] }),
      comparison: safeParseJson(r.comparison_json, null),
      aiFixPrompt: r.ai_fix_prompt || '',
    },
  });
});

export const deleteCodeAuditHistory = asyncHandler(async (req, res) => {
  await query('DELETE FROM code_audit_runs WHERE id = ? AND user_id = ?', [
    Number(req.params.id),
    req.user.id,
  ]);
  res.json({ success: true, message: 'Riwayat audit berhasil dihapus.' });
});

export const clearCodeAuditHistory = asyncHandler(async (req, res) => {
  const del = await query('DELETE FROM code_audit_runs WHERE user_id = ?', [req.user.id]);
  res.json({
    success: true,
    deletedCount: Number(del?.affectedRows || 0),
    message: 'Seluruh riwayat Audit Kodingan (SAST) berhasil dibersihkan.',
  });
});

export const exportCodeAuditPdf = asyncHandler(async (req, res) => {
  const { projectPath, auditData } = req.body || {};

  let result = null;
  if (auditData && typeof auditData === 'object' && auditData.summary) {
    result = {
      projectName: String(auditData.projectName || 'Proyek_Lokal'),
      projectPath: String(auditData.projectPath || 'Lokal Laptop'),
      scannedAt: auditData.scannedAt || new Date().toISOString(),
      summary: auditData.summary,
      findings: Array.isArray(auditData.findings) ? auditData.findings : [],
      cveAudit: auditData.cveAudit || { checkedCount: 0, vulnerabilities: [] },
      aiFixPrompt: String(auditData.aiFixPrompt || ''),
    };
  } else {
    if (!projectPath || !String(projectPath).trim()) {
      throw new AppError('Path folder proyek website wajib diisi.', 400, 'VALIDATION_ERROR');
    }
    const safeProjectPath = assertSafeWorkspaceProjectPath(projectPath);
    try {
      result = await runSourceCodeAudit(safeProjectPath);
    } catch (err) {
      throw new AppError(err.message, 400, 'CODE_AUDIT_ERROR');
    }
  }

  const buffer = await generateCodeAuditPdfBuffer(result);
  const safeName = result.projectName.replace(/[^a-zA-Z0-9._-]/g, '-');
  const sourceSlug = auditData?.sourceType === 'local_laptop' ? 'lokal' : 'server';
  const dateParts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Jakarta',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).formatToParts(new Date());
  const dateSlug = `${dateParts.find((p) => p.type === 'day')?.value || '01'}-${
    dateParts.find((p) => p.type === 'month')?.value || '01'
  }-${dateParts.find((p) => p.type === 'year')?.value || '2026'}`;

  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader(
    'Content-Disposition',
    `attachment; filename="BugScoutWeb-sast-${sourceSlug}-${safeName}-${dateSlug}.pdf"`
  );
  res.send(buffer);
});
