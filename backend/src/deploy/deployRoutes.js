import crypto from 'node:crypto';
import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { env } from '../config/env.js';
import { getAppVersionInfo } from '../config/version.js';
import { query } from '../config/database.js';
import { requireAuth, requireRole } from '../middleware/authMiddleware.js';
import { recordAuditLog } from '../services/auditService.js';
import { executeMssDeployPipeline, getDeployGitMetadata } from './deployService.js';
import { renderDeployHtml } from './deployHtmlTemplate.js';

const router = Router();

// Throttle 5 request per menit (selaras dengan Panduan MSS v2.13 Langkah 7)
const deployRateLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 5,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, error: 'Terlalu banyak permintaan deploy. Tunggu 1 menit.' },
});

/**
 * GET /api/mss-deploy/info (Khusus Admin login via JWT)
 * Mengambil informasi versi aktif, metadata git, link 1-klik, dan riwayat deploy.
 */
router.get('/info', requireAuth, requireRole('admin'), async (req, res) => {
  const versionInfo = getAppVersionInfo({ fresh: true });
  const git = getDeployGitMetadata();

  const protocol = req.headers['x-forwarded-proto'] || req.protocol || 'https';
  const host = req.headers['x-forwarded-host'] || req.get('host') || 'bugscout.xie.my.id';
  const baseUrl = host.includes('localhost')
    ? env.frontendUrl.replace(/\/$/, '')
    : `${protocol}://${host}`;
  const deployKey = env.deployKey || 'mss-191204';
  const deployUrl = `${baseUrl}/api/mss-deploy?key=${encodeURIComponent(deployKey)}`;

  let recentDeploys = [];
  try {
    recentDeploys = await query(
      `SELECT id, action, details_json, ip_address, created_at
       FROM audit_logs
       WHERE action IN ('MSS_AUTO_DEPLOY', 'MSS_AUTO_DEPLOY_FAILED')
       ORDER BY created_at DESC
       LIMIT 8`
    );
  } catch {
    recentDeploys = [];
  }

  res.json({
    success: true,
    version: versionInfo,
    git,
    deployUrl,
    deployKeyConfigured: Boolean(env.deployKey),
    recentDeploys: recentDeploys.map((row) => ({
      id: row.id,
      action: row.action,
      ip_address: row.ip_address,
      created_at: row.created_at,
      details:
        typeof row.details_json === 'string'
          ? JSON.parse(row.details_json || '{}')
          : row.details_json || {},
    })),
  });
});

/**
 * POST /api/mss-deploy/trigger (Khusus Admin login via JWT — tombol di UI Pengaturan)
 * Menjalankan 1-Klik Auto-Deploy langsung dari dashboard BugScoutWeb!
 */
router.post('/trigger', requireAuth, requireRole('admin'), deployRateLimiter, async (req, res) => {
  const result = await executeMssDeployPipeline();
  const versionInfo = getAppVersionInfo({ fresh: true });

  await recordAuditLog({
    userId: req.user.id,
    action: result.success ? 'MSS_AUTO_DEPLOY' : 'MSS_AUTO_DEPLOY_FAILED',
    details: {
      source: 'admin_panel_ui',
      version: versionInfo.version,
      commit: versionInfo.commit,
      failedStep: result.failedStep || null,
    },
    ipAddress: req.ip,
  }).catch(() => {});

  if (!result.success) {
    return res.status(500).json({
      success: false,
      status: 'error',
      version: versionInfo.version,
      tag: versionInfo.tag,
      time: result.time,
      failedStep: result.failedStep,
      error: result.error,
      logs: result.logs,
    });
  }

  res.json({
    success: true,
    status: 'success',
    version: versionInfo.version,
    tag: versionInfo.tag,
    codename: versionInfo.codename,
    commit: versionInfo.commit,
    time: result.time,
    message: `Update BugScoutWeb ${versionInfo.tag} selesai! Container sedang restart otomatis...`,
    logs: result.logs,
  });

  setTimeout(() => process.exit(0), 1200);
});

function safeKeyEquals(provided, expected) {
  const h1 = crypto.createHash('sha256').update(String(provided || '')).digest();
  const h2 = crypto.createHash('sha256').update(String(expected || '')).digest();
  return crypto.timingSafeEqual(h1, h2);
}

/**
 * GET/POST /api/mss-deploy?key=<DEPLOY_KEY> (Link 1-Klik Bookmark Browser / HP)
 */
router.all('/', deployRateLimiter, async (req, res) => {
  const providedKey = String(req.query.key || req.headers['x-deploy-key'] || '');
  const expectedKey = env.deployKey || 'mss-191204';

  if (!providedKey || !safeKeyEquals(providedKey, expectedKey)) {
    await recordAuditLog({
      userId: null,
      action: 'MSS_AUTO_DEPLOY_UNAUTHORIZED',
      details: { reason: 'Invalid deploy key attempt', method: req.method },
      ipAddress: req.ip,
    }).catch(() => {});
    return res.status(403).json({ success: false, error: 'Unauthorized' });
  }

  const result = await executeMssDeployPipeline();
  const versionInfo = getAppVersionInfo({ fresh: true });

  await recordAuditLog({
    userId: null,
    action: result.success ? 'MSS_AUTO_DEPLOY' : 'MSS_AUTO_DEPLOY_FAILED',
    details: {
      source: 'deploy_url_key',
      version: versionInfo.version,
      commit: versionInfo.commit,
      failedStep: result.failedStep || null,
    },
    ipAddress: req.ip,
  }).catch(() => {});

  const wantsJson = (req.headers.accept || '').includes('application/json');

  if (!result.success) {
    if (wantsJson) {
      return res.status(500).json({
        status: 'error',
        version: versionInfo.version,
        time: result.time,
        failedStep: result.failedStep,
        error: result.error,
        logs: result.logs,
      });
    }
    return res
      .status(500)
      .type('text/html; charset=utf-8')
      .send(renderDeployHtml({ ...result, appName: 'BUGSCOUTWEB', versionInfo }));
  }

  if (wantsJson) {
    res.json({
      status: 'success',
      version: versionInfo.version,
      tag: versionInfo.tag,
      codename: versionInfo.codename,
      commit: versionInfo.commit,
      time: result.time,
      message: `Update BugScoutWeb ${versionInfo.tag} selesai! Container restart otomatis...`,
      logs: result.logs,
    });
  } else {
    res
      .status(200)
      .type('text/html; charset=utf-8')
      .send(renderDeployHtml({ ...result, appName: 'BUGSCOUTWEB', versionInfo }));
  }

  // Docker (restart: always) otomatis menyalakan ulang container dengan kode terbaru
  setTimeout(() => process.exit(0), 1200);
});

export default router;
