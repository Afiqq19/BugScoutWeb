import { query } from '../config/database.js';
import { AppError } from './errorHandler.js';

export async function getUserDailyQuotaStatus(userId, dailyLimit) {
  const rows = await query(
    `SELECT COUNT(*) AS used_today
     FROM scan_jobs sj
     INNER JOIN targets t ON t.id = sj.target_id
     WHERE t.user_id = ?
       AND sj.status != 'cancelled'
       AND DATE(sj.created_at) = CURRENT_DATE()`,
    [userId]
  );

  const usedToday = Number(rows?.[0]?.used_today || 0);
  const limit = Number(dailyLimit || 10);

  return {
    limit,
    usedToday,
    remaining: Math.max(0, limit - usedToday),
  };
}

export async function enforceDailyScanQuota(req, _res, next) {
  try {
    const quota = await getUserDailyQuotaStatus(req.user.id, req.user.scan_quota_daily);
    req.scanQuota = quota;

    if (quota.remaining <= 0) {
      throw new AppError(
        `Kuota pemindaian harian Anda (${quota.limit} scan/hari) telah habis. Coba kembali besok atau hubungi admin.`,
        429,
        'SCAN_QUOTA_EXCEEDED',
        quota
      );
    }

    next();
  } catch (err) {
    next(err);
  }
}
