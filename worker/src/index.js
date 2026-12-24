import { Worker } from 'bullmq';
import { env } from './config/env.js';
import { pool } from './config/database.js';
import {
  SCAN_QUEUE_NAME,
  redisClient,
  redisConnectionOptions,
} from './config/redis.js';
import { executeScanJob } from './services/scanOrchestrator.js';

const worker = new Worker(
  SCAN_QUEUE_NAME,
  async (bullJob) => {
    const { scanJobId, notifyChannel } = bullJob.data;
    console.log(`[BugScoutWeb Worker] Memproses job BullMQ #${bullJob.id} -> scanJobId=${scanJobId}`);
    return executeScanJob({ scanJobId, notifyChannel });
  },
  {
    connection: redisConnectionOptions,
    concurrency: env.workerConcurrency,
  }
);

worker.on('completed', (job, result) => {
  console.log(`[BugScoutWeb Worker] Job #${job.id} selesai:`, result);
});

worker.on('failed', (job, err) => {
  console.error(`[BugScoutWeb Worker] Job #${job?.id} gagal:`, err.message);
});

console.log(
  `[BugScoutWeb Worker] Aktif mendengarkan antrean '${SCAN_QUEUE_NAME}' (concurrency=${env.workerConcurrency})`
);

async function shutdown(signal) {
  console.log(`[BugScoutWeb Worker] Menerima sinyal ${signal}, menghentikan worker...`);
  await worker.close().catch(() => {});
  await redisClient.quit().catch(() => {});
  await pool.end().catch(() => {});
  process.exit(0);
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
