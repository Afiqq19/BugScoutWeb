import { Router } from 'express';
import { env } from '../config/env.js';
import { getAppVersionInfo } from '../config/version.js';
import { checkDatabaseHealth } from '../config/database.js';
import { checkRedisHealth } from '../config/redis.js';
import deployRoutes from '../deploy/deployRoutes.js';
import authRoutes from './authRoutes.js';
import dashboardRoutes from './dashboardRoutes.js';
import targetRoutes from './targetRoutes.js';
import scanRoutes from './scanRoutes.js';
import aiRoutes from './aiRoutes.js';
import scheduleRoutes from './scheduleRoutes.js';
import auditRoutes from './auditRoutes.js';
import codeAuditRoutes from './codeAuditRoutes.js';
import billingRoutes from './billingRoutes.js';
import chatRoutes from './chatRoutes.js';
import adminUsersRoutes from './adminUsersRoutes.js';

const router = Router();

// 1-Klik Auto-Deploy MSS (Folder khusus: backend/src/deploy/)
// URL: https://bugscout.xie.my.id/api/mss-deploy?key=mss-191204
router.use('/mss-deploy', deployRoutes);

router.get('/version', (_req, res) => {
  res.json({
    success: true,
    ...getAppVersionInfo(),
  });
});

router.get('/health', async (_req, res) => {
  let dbOk = false;
  let redisOk = false;
  try {
    dbOk = await checkDatabaseHealth();
  } catch {
    dbOk = false;
  }
  try {
    redisOk = await checkRedisHealth();
  } catch {
    redisOk = false;
  }

  const versionInfo = getAppVersionInfo();
  const healthy = dbOk && (!env.useRedisQueue || redisOk);
  res.status(healthy ? 200 : 503).json({
    success: healthy,
    service: 'BugScoutWeb API',
    version: versionInfo.version,
    tag: versionInfo.tag,
    codename: versionInfo.codename,
    engine: versionInfo.engine,
    commit: versionInfo.commit,
    timestamp: new Date().toISOString(),
    scanExecutionMode: env.useRedisQueue ? 'redis_queue' : 'in_process',
    dependencies: {
      mariadb: dbOk ? 'connected' : 'disconnected',
      redis: env.useRedisQueue ? (redisOk ? 'connected' : 'disconnected') : 'not_required',
    },
  });
});

router.use('/auth', authRoutes);
router.use('/dashboard', dashboardRoutes);
router.use('/targets', targetRoutes);
router.use('/scans', scanRoutes);
router.use('/ai', aiRoutes);
router.use('/schedules', scheduleRoutes);
router.use('/audit', auditRoutes);
router.use('/code-audit', codeAuditRoutes);
router.use('/billing', billingRoutes);
router.use('/chat', chatRoutes);
router.use('/admin/users', adminUsersRoutes);

export default router;
