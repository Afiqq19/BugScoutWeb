import cron from 'node-cron';
import { query } from '../config/database.js';
import { env } from '../config/env.js';
import { isTargetVerificationActive } from './verificationService.js';
import { assertSafeTargetUrl } from '../utils/ssrfGuard.js';
import { recordAuditLog } from './auditService.js';
import { dispatchScanJob } from './scanDispatcher.js';

async function triggerScheduledJobs(frequency) {
  try {
    const schedules = await query(
      `SELECT ss.*, t.user_id, t.domain_url, t.normalized_host, t.is_verified, t.verified_until,
              t.auth_credentials_encrypted
       FROM scan_schedules ss
       INNER JOIN targets t ON t.id = ss.target_id
       WHERE ss.is_active = 1 AND ss.frequency = ?`,
      [frequency]
    );

    for (const sched of schedules) {
      try {
        await assertSafeTargetUrl(sched.domain_url);
      } catch (err) {
        console.warn(`[Scheduler] Target #${sched.target_id} ditolak SSRF: ${err.message}`);
        continue;
      }

      const result = await query(
        `INSERT INTO scan_jobs
          (target_id, scan_mode, status, use_auth_bot, rate_limit_ms, timeout_ms, max_pages)
         VALUES (?, ?, 'queued', ?, ?, ?, ?)`,
        [
          sched.target_id,
          sched.scan_mode || 'quick',
          sched.auth_credentials_encrypted ? 1 : 0,
          env.defaultRateLimitMs,
          env.defaultRequestTimeoutMs,
          sched.scan_mode === 'deep' ? env.deepScanMaxPages : 1,
        ]
      );

      const scanJobId = result.insertId;

      await dispatchScanJob({
        scanJobId,
        notifyChannel: sched.notify_channel,
        triggeredBy: 'schedule',
        userId: sched.user_id,
      });

      await query('UPDATE scan_schedules SET last_run_at = NOW() WHERE id = ?', [sched.id]);

      await recordAuditLog({
        userId: sched.user_id,
        action: 'SCHEDULED_SCAN_QUEUED',
        targetId: sched.target_id,
        scanJobId,
        details: { frequency, scanMode: sched.scan_mode, notifyChannel: sched.notify_channel },
      });
    }
  } catch (err) {
    console.error(`[Scheduler] Error menjalankan jadwal ${frequency}:`, err.message);
  }
}

export function startScanScheduler() {
  // Harian: setiap pukul 02:00 UTC
  const dailyTask = cron.schedule('0 2 * * *', () => triggerScheduledJobs('daily'));
  // Mingguan: setiap Senin pukul 03:00 UTC
  const weeklyTask = cron.schedule('0 3 * * 1', () => triggerScheduledJobs('weekly'));

  console.log('[Scheduler] Penjadwalan scan berkala (harian & mingguan) aktif.');
  return { dailyTask, weeklyTask };
}
