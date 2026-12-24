import { env } from '../config/env.js';
import { getScanQueue } from '../config/redis.js';

/**
 * Menjalankan pemindaian REAL:
 * - Jika USE_REDIS_QUEUE=true -> kirim ke Redis/BullMQ untuk diproses Worker terpisah.
 * - Jika USE_REDIS_QUEUE=false -> jalankan mesin scanner REAL (7 modul + Playwright + AI)
 *   langsung di background process Node.js tanpa perlu install Redis di Windows.
 */
export async function dispatchScanJob({ scanJobId, notifyChannel = 'email', triggeredBy = 'manual', userId = null }) {
  if (env.useRedisQueue) {
    const queue = getScanQueue();
    await queue.add(
      'execute-scan',
      { scanJobId, notifyChannel, triggeredBy, userId },
      { jobId: `scan-${scanJobId}` }
    );
    return { mode: 'redis_queue' };
  }

  // Eksekusi langsung di background menggunakan mesin scanner real dari worker/
  setImmediate(async () => {
    try {
      const { executeScanJob } = await import('../../../worker/src/services/scanOrchestrator.js');
      await executeScanJob({ scanJobId, notifyChannel });
    } catch (err) {
      console.error(`[In-Process Scanner] Scan #${scanJobId} gagal:`, err.message);
    }
  });

  return { mode: 'in_process' };
}
