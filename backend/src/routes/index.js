import { exec } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Router } from 'express';
import { env } from '../config/env.js';
import { checkDatabaseHealth } from '../config/database.js';
import { checkRedisHealth } from '../config/redis.js';
import authRoutes from './authRoutes.js';
import dashboardRoutes from './dashboardRoutes.js';
import targetRoutes from './targetRoutes.js';
import scanRoutes from './scanRoutes.js';
import aiRoutes from './aiRoutes.js';
import scheduleRoutes from './scheduleRoutes.js';
import auditRoutes from './auditRoutes.js';
import codeAuditRoutes from './codeAuditRoutes.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '../../../');

const router = Router();

// 1-Klik Auto-Deploy untuk Server MSS (https://bugscout.xie.my.id/api/mss-deploy?key=...)
router.all('/mss-deploy', (req, res) => {
  const providedKey = String(req.query.key || req.headers['x-deploy-key'] || '');
  if (!providedKey || providedKey !== env.deployKey) {
    return res.status(403).json({ success: false, error: 'Unauthorized' });
  }

  const cmd = [
    `git config --global --add safe.directory "${REPO_ROOT}"`,
    `git -C "${REPO_ROOT}" fetch origin`,
    `git -C "${REPO_ROOT}" reset --hard origin/main`,
    `cd "${REPO_ROOT}/frontend" && VITE_API_BASE_URL=/api npm run build`,
  ].join(' && ');

  exec(cmd, { timeout: 180000 }, (err, stdout, stderr) => {
    if (err) {
      return res.status(500).json({
        success: false,
        error: err.message,
        output: `${stdout}\n${stderr}`.trim(),
      });
    }

    res.json({
      success: true,
      message:
        'Berhasil pull dari GitHub & rebuild Frontend! Container akan restart otomatis dalam 1 detik...',
      output: `${stdout}\n${stderr}`.trim(),
    });

    // Docker (restart: always) otomatis menyalakan ulang container dengan kode terbaru
    setTimeout(() => process.exit(0), 1000);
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

  const healthy = dbOk && (!env.useRedisQueue || redisOk);
  res.status(healthy ? 200 : 503).json({
    success: healthy,
    service: 'BugScoutWeb API',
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

export default router;
