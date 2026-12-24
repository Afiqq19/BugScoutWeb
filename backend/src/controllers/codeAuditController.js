import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { env } from '../config/env.js';
import { AppError, asyncHandler } from '../middleware/errorHandler.js';
import { listSiblingWorkspaces, runSourceCodeAudit } from '../services/codeAuditService.js';
import { generateCodeAuditPdfBuffer } from '../services/pdfService.js';
import { recordAuditLog } from '../services/auditService.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PROJECT_ROOT = path.resolve(__dirname, '../../../');

function resolveWorkspacesBaseDir() {
  if (env.sastBaseDir && fs.existsSync(env.sastBaseDir)) {
    return env.sastBaseDir;
  }
  if (fs.existsSync('/host-www')) {
    return '/host-www';
  }
  return path.dirname(PROJECT_ROOT);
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

  let result;
  try {
    result = await runSourceCodeAudit(projectPath);
  } catch (err) {
    throw new AppError(err.message, 400, 'CODE_AUDIT_ERROR');
  }

  await recordAuditLog({
    userId: req.user.id,
    action: 'SOURCE_CODE_AUDIT',
    details: {
      projectPath: result.projectPath,
      filesScanned: result.summary.filesScanned,
      totalFindings: result.summary.totalFindings,
      score: result.summary.score,
      grade: result.summary.grade,
    },
    ipAddress: req.ip,
  });

  res.json({
    success: true,
    audit: result,
  });
});

export const exportCodeAuditPdf = asyncHandler(async (req, res) => {
  const { projectPath, auditData } = req.body || {};

  let result = null;
  if (auditData && typeof auditData === 'object' && auditData.summary) {
    // Mendukung cetak PDF langsung untuk hasil Audit Lokal Laptop (client-side, tanpa upload file!)
    result = {
      projectName: String(auditData.projectName || 'Proyek_Lokal'),
      projectPath: String(auditData.projectPath || 'Lokal Laptop'),
      scannedAt: auditData.scannedAt || new Date().toISOString(),
      summary: auditData.summary,
      findings: Array.isArray(auditData.findings) ? auditData.findings : [],
      aiFixPrompt: String(auditData.aiFixPrompt || ''),
    };
  } else {
    if (!projectPath || !String(projectPath).trim()) {
      throw new AppError('Path folder proyek website wajib diisi.', 400, 'VALIDATION_ERROR');
    }
    try {
      result = await runSourceCodeAudit(projectPath);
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
