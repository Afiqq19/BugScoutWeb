import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { env } from '../config/env.js';
import { executeMssDeployPipeline } from './deployService.js';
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

router.all('/', deployRateLimiter, async (req, res) => {
  const providedKey = String(req.query.key || req.headers['x-deploy-key'] || '');
  const expectedKey = env.deployKey || 'mss-191204';

  if (!providedKey || providedKey !== expectedKey) {
    return res.status(403).json({ success: false, error: 'Unauthorized' });
  }

  const result = await executeMssDeployPipeline();
  const wantsJson = (req.headers.accept || '').includes('application/json');

  if (!result.success) {
    if (wantsJson) {
      return res.status(500).json({
        status: 'error',
        time: result.time,
        failedStep: result.failedStep,
        error: result.error,
        logs: result.logs,
      });
    }
    return res
      .status(500)
      .type('text/html; charset=utf-8')
      .send(renderDeployHtml({ ...result, appName: 'BUGSCOUTWEB' }));
  }

  if (wantsJson) {
    res.json({
      status: 'success',
      time: result.time,
      message: 'Update BugScoutWeb selesai! Container restart otomatis...',
      logs: result.logs,
    });
  } else {
    res
      .status(200)
      .type('text/html; charset=utf-8')
      .send(renderDeployHtml({ ...result, appName: 'BUGSCOUTWEB' }));
  }

  // Docker (restart: always) otomatis menyalakan ulang container dengan kode terbaru
  setTimeout(() => process.exit(0), 1200);
});

export default router;
