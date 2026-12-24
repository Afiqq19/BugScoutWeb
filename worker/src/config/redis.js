import IORedis from 'ioredis';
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

let _redisClient = null;

export function getWorkerRedisClient() {
  if (!env.useRedisQueue) return null;
  if (!_redisClient) {
    _redisClient = new IORedis(redisConnectionOptions);
    _redisClient.on('error', (err) => {
      console.warn('[Worker Redis] Peringatan koneksi:', err.message);
    });
  }
  return _redisClient;
}

export const redisClient = {
  async quit() {
    if (_redisClient) {
      await _redisClient.quit().catch(() => {});
    }
  },
};

export async function isScanCancelled(scanJobId) {
  if (!env.useRedisQueue) return false;
  try {
    const client = getWorkerRedisClient();
    if (!client) return false;
    const val = await client.get(`bugscout:cancel:${scanJobId}`);
    return val === '1';
  } catch {
    return false;
  }
}
