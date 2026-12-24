import { query } from '../config/database.js';
import { asyncHandler } from '../middleware/errorHandler.js';
import { getUserDailyQuotaStatus } from '../middleware/quotaMiddleware.js';
import { scoreToGrade } from '../utils/scoring.js';

export const getDashboardOverview = asyncHandler(async (req, res) => {
  const userId = req.user.id;

  const [targetStats] = await query(
    `SELECT
       COUNT(*) AS total_websites,
       SUM(CASE WHEN is_verified = 1 AND verified_until > NOW() THEN 1 ELSE 0 END) AS verified_websites
     FROM targets
     WHERE user_id = ?`,
    [userId]
  );

  const [scoreStats] = await query(
    `SELECT AVG(sj.security_score) AS avg_score
     FROM scan_jobs sj
     INNER JOIN (
       SELECT target_id, MAX(id) AS latest_id
       FROM scan_jobs
       WHERE status = 'completed'
       GROUP BY target_id
     ) latest ON latest.latest_id = sj.id
     INNER JOIN targets t ON t.id = sj.target_id
     WHERE t.user_id = ?`,
    [userId]
  );

  const [criticalStats] = await query(
    `SELECT
       SUM(CASE WHEN f.severity = 'critical' AND f.status != 'resolved' THEN 1 ELSE 0 END) AS critical_count,
       SUM(CASE WHEN f.severity = 'high' AND f.status != 'resolved' THEN 1 ELSE 0 END) AS high_count,
       SUM(CASE WHEN f.severity = 'medium' AND f.status != 'resolved' THEN 1 ELSE 0 END) AS medium_count,
       SUM(CASE WHEN f.severity = 'low' AND f.status != 'resolved' THEN 1 ELSE 0 END) AS low_count
     FROM findings f
     INNER JOIN (
       SELECT target_id, MAX(id) AS latest_id
       FROM scan_jobs
       WHERE status = 'completed'
       GROUP BY target_id
     ) latest ON latest.latest_id = f.scan_job_id
     INNER JOIN targets t ON t.id = latest.target_id
     WHERE t.user_id = ?`,
    [userId]
  );

  const trendRows = await query(
    `SELECT
       DATE_FORMAT(sj.created_at, '%Y-%m-%d') AS scan_date,
       ROUND(AVG(sj.security_score)) AS avg_score,
       SUM(CASE WHEN f.severity = 'critical' AND f.status != 'resolved' THEN 1 ELSE 0 END) AS critical,
       SUM(CASE WHEN f.severity = 'high' AND f.status != 'resolved' THEN 1 ELSE 0 END) AS high,
       SUM(CASE WHEN f.severity = 'medium' AND f.status != 'resolved' THEN 1 ELSE 0 END) AS medium,
       SUM(CASE WHEN f.severity = 'low' AND f.status != 'resolved' THEN 1 ELSE 0 END) AS low
     FROM scan_jobs sj
     INNER JOIN targets t ON t.id = sj.target_id
     LEFT JOIN findings f ON f.scan_job_id = sj.id
     WHERE t.user_id = ? AND sj.status = 'completed'
     GROUP BY DATE_FORMAT(sj.created_at, '%Y-%m-%d')
     ORDER BY scan_date ASC
     LIMIT 14`,
    [userId]
  );

  const recentScans = await query(
    `SELECT
       sj.id, sj.target_id, t.domain_url, t.normalized_host,
       sj.scan_mode, sj.status, sj.security_score, sj.security_grade,
       sj.started_at, sj.finished_at, sj.created_at,
       (SELECT COUNT(*) FROM findings f WHERE f.scan_job_id = sj.id AND f.severity = 'critical' AND f.status != 'resolved') AS critical_findings,
       (SELECT COUNT(*) FROM findings f WHERE f.scan_job_id = sj.id AND f.status != 'resolved') AS total_findings
     FROM scan_jobs sj
     INNER JOIN targets t ON t.id = sj.target_id
     WHERE t.user_id = ?
     ORDER BY sj.created_at DESC
     LIMIT 10`,
    [userId]
  );

  const avgScore = scoreStats?.avg_score !== null && scoreStats?.avg_score !== undefined
    ? Math.round(Number(scoreStats.avg_score))
    : 0;

  const quota = await getUserDailyQuotaStatus(userId, req.user.scan_quota_daily);

  res.json({
    success: true,
    metrics: {
      totalWebsites: Number(targetStats?.total_websites || 0),
      verifiedWebsites: Number(targetStats?.verified_websites || 0),
      averageSecurityScore: avgScore,
      averageSecurityGrade: avgScore > 0 ? scoreToGrade(avgScore) : '-',
      totalCriticalFindings: Number(criticalStats?.critical_count || 0),
      severityBreakdown: {
        critical: Number(criticalStats?.critical_count || 0),
        high: Number(criticalStats?.high_count || 0),
        medium: Number(criticalStats?.medium_count || 0),
        low: Number(criticalStats?.low_count || 0),
      },
      quota,
    },
    trend: trendRows,
    recentScans,
  });
});
