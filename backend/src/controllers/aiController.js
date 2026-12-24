import { query } from '../config/database.js';
import { AppError, asyncHandler } from '../middleware/errorHandler.js';
import { answerFindingQuestion, generateScanAiReport } from '../services/aiService.js';
import { redactSensitiveText } from '../utils/redactor.js';
import { recordAuditLog } from '../services/auditService.js';

async function getOwnedFinding(findingId, userId) {
  const rows = await query(
    `SELECT f.*, sj.target_id, t.domain_url
     FROM findings f
     INNER JOIN scan_jobs sj ON sj.id = f.scan_job_id
     INNER JOIN targets t ON t.id = sj.target_id
     WHERE f.id = ? AND t.user_id = ? LIMIT 1`,
    [Number(findingId), userId]
  );
  if (!rows.length) {
    throw new AppError('Temuan keamanan tidak ditemukan.', 404, 'FINDING_NOT_FOUND');
  }
  return rows[0];
}

export const getFindingChatHistory = asyncHandler(async (req, res) => {
  const finding = await getOwnedFinding(req.params.findingId, req.user.id);
  const messages = await query(
    `SELECT id, role, message, created_at
     FROM ai_chat_messages
     WHERE finding_id = ? AND user_id = ?
     ORDER BY created_at ASC`,
    [finding.id, req.user.id]
  );

  res.json({
    success: true,
    finding: {
      id: finding.id,
      title: finding.title,
      severity: finding.severity,
      owasp_category: finding.owasp_category,
    },
    messages,
  });
});

export const askFindingChat = asyncHandler(async (req, res) => {
  const { message } = req.body || {};
  if (!message || !String(message).trim()) {
    throw new AppError('Pertanyaan tidak boleh kosong.', 400, 'VALIDATION_ERROR');
  }

  const finding = await getOwnedFinding(req.params.findingId, req.user.id);
  const sanitizedQuestion = redactSensitiveText(String(message).trim());

  const history = await query(
    `SELECT role, message
     FROM ai_chat_messages
     WHERE finding_id = ? AND user_id = ?
     ORDER BY created_at ASC
     LIMIT 12`,
    [finding.id, req.user.id]
  );

  const userMsgInsert = await query(
    `INSERT INTO ai_chat_messages (finding_id, user_id, role, message)
     VALUES (?, ?, 'user', ?)`,
    [finding.id, req.user.id, sanitizedQuestion]
  );

  const aiReply = await answerFindingQuestion({
    finding,
    history,
    question: sanitizedQuestion,
  });

  const aiMsgInsert = await query(
    `INSERT INTO ai_chat_messages (finding_id, user_id, role, message)
     VALUES (?, ?, 'ai', ?)`,
    [finding.id, req.user.id, aiReply.answer]
  );

  await recordAuditLog({
    userId: req.user.id,
    action: 'AI_FINDING_CHAT',
    targetId: finding.target_id,
    scanJobId: finding.scan_job_id,
    details: { findingId: finding.id, modelUsed: aiReply.modelUsed },
    ipAddress: req.ip,
  });

  res.status(201).json({
    success: true,
    modelUsed: aiReply.modelUsed,
    userMessage: {
      id: userMsgInsert.insertId,
      role: 'user',
      message: sanitizedQuestion,
      created_at: new Date().toISOString(),
    },
    aiMessage: {
      id: aiMsgInsert.insertId,
      role: 'ai',
      message: aiReply.answer,
      created_at: new Date().toISOString(),
    },
  });
});

export const regenerateScanAiReport = asyncHandler(async (req, res) => {
  const scans = await query(
    `SELECT sj.*, t.domain_url
     FROM scan_jobs sj
     INNER JOIN targets t ON t.id = sj.target_id
     WHERE sj.id = ? AND t.user_id = ? LIMIT 1`,
    [Number(req.params.scanId), req.user.id]
  );

  if (!scans.length) {
    throw new AppError('Scan tidak ditemukan.', 404, 'SCAN_NOT_FOUND');
  }
  const scan = scans[0];
  const findings = await query('SELECT * FROM findings WHERE scan_job_id = ?', [scan.id]);

  const report = await generateScanAiReport({
    domainUrl: scan.domain_url,
    score: scan.security_score ?? 0,
    grade: scan.security_grade || 'C',
    findings,
  });

  await query(
    `INSERT INTO ai_reports (scan_job_id, executive_summary, recommendations_md, model_used)
     VALUES (?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE
       executive_summary = VALUES(executive_summary),
       recommendations_md = VALUES(recommendations_md),
       model_used = VALUES(model_used),
       created_at = CURRENT_TIMESTAMP`,
    [scan.id, report.executiveSummary, report.recommendationsMd, report.modelUsed]
  );

  res.json({
    success: true,
    aiReport: {
      scan_job_id: scan.id,
      executive_summary: report.executiveSummary,
      recommendations_md: report.recommendationsMd,
      model_used: report.modelUsed,
    },
  });
});
