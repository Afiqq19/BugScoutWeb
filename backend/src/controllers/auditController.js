import { query } from '../config/database.js';
import { asyncHandler } from '../middleware/errorHandler.js';
import { getUserDailyQuotaStatus } from '../middleware/quotaMiddleware.js';

export const listAuditLogs = asyncHandler(async (req, res) => {
  const limit = Math.max(1, Math.min(200, Number(req.query.limit || 50)));
  const isAdmin = req.user.role === 'admin' && req.query.scope === 'all';

  const sql = isAdmin
    ? `SELECT al.*, u.name AS user_name, u.email AS user_email, t.domain_url
       FROM audit_logs al
       INNER JOIN users u ON u.id = al.user_id
       LEFT JOIN targets t ON t.id = al.target_id
       ORDER BY al.created_at DESC
       LIMIT ?`
    : `SELECT al.*, u.name AS user_name, u.email AS user_email, t.domain_url
       FROM audit_logs al
       INNER JOIN users u ON u.id = al.user_id
       LEFT JOIN targets t ON t.id = al.target_id
       WHERE al.user_id = ?
       ORDER BY al.created_at DESC
       LIMIT ?`;

  const params = isAdmin ? [limit] : [req.user.id, limit];
  const logs = await query(sql, params);

  res.json({
    success: true,
    logs: logs.map((l) => ({
      ...l,
      details: l.details_json ? JSON.parse(l.details_json) : null,
    })),
  });
});

export const getQuotaUsage = asyncHandler(async (req, res) => {
  const quota = await getUserDailyQuotaStatus(req.user.id, req.user.scan_quota_daily);
  res.json({ success: true, quota });
});
