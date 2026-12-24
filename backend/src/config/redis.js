import IORedis from 'ioredis';
import { Queue } from 'bullmq';
import { env } from './env.js';

export const SCAN_QUEUE_NAME = 'bugscout-scan-jobs';

export const redisConnectionOptions = {
  host: env.redis.host,
  port: env.redis.port,
  password: env.redis.password,
  maxRetriesPerRequest: null,
  enableReadyCheck: false,
  lazyConnect: true,
};

const inMemoryCancelledScans = new Set();
let _redisClient = null;
let _scanQueue = null;

export function getRedisClient() {
  if (!env.useRedisQueue) return null;
  if (!_redisClient) {
    _redisClient = new IORedis(redisConnectionOptions);
    _redisClient.on('error', (err) => {
      if (env.nodeEnv !== 'test') {
        console.warn('[Redis] Peringatan koneksi:', err.message);
      }
    });
  }
  return _redisClient;
}

export function getScanQueue() {
  if (!env.useRedisQueue) return null;
  if (!_scanQueue) {
    _scanQueue = new Queue(SCAN_QUEUE_NAME, {
      connection: redisConnectionOptions,
      defaultJobOptions: {
        attempts: 1,
        removeOnComplete: 200,
        removeOnFail: 200,
      },
    });
  }
  return _scanQueue;
}

export function getCancelKey(scanJobId) {
  return `bugscout:cancel:${scanJobId}`;
}

export function isScanCancelledInMemory(scanJobId) {
  return inMemoryCancelledScans.has(Number(scanJobId));
}

export async function signalScanCancellation(scanJobId) {
  inMemoryCancelledScans.add(Number(scanJobId));

  if (!env.useRedisQueue) return;

  try {
    const client = getRedisClient();
    const queue = getScanQueue();
    if (client) {
      await client.set(getCancelKey(scanJobId), '1', 'EX', 3600);
    }
    if (queue) {
      const job = await queue.getJob(`scan-${scanJobId}`);
      if (job) {
        const state = await job.getState();
        if (state === 'waiting' || state === 'delayed') {
          await job.remove();
        }
      }
    }
  } catch (err) {
    console.warn('[Redis] Gagal mengirim sinyal cancel ke Redis:', err.message);
  }
}

export async function checkRedisHealth() {
  if (!env.useRedisQueue) return true;
  const client = getRedisClient();
  if (!client) return false;
  const pong = await client.ping();
  return pong === 'PONG';
}

export async function closeRedisResources() {
  if (_scanQueue) await _scanQueue.close().catch(() => {});
  if (_redisClient) await _redisClient.quit().catch(() => {});
}
