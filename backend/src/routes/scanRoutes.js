import { Router } from 'express';
import {
  cancelScan,
  compareScan,
  createScan,
  exportScanPdf,
  getScanDetail,
  listScans,
} from '../controllers/scanController.js';
import { requireAuth } from '../middleware/authMiddleware.js';
import { enforceDailyScanQuota } from '../middleware/quotaMiddleware.js';

const router = Router();

router.use(requireAuth);
router.get('/', listScans);
router.post('/', enforceDailyScanQuota, createScan);
router.get('/:id', getScanDetail);
router.get('/:id/compare', compareScan);
router.post('/:id/cancel', cancelScan);
router.get('/:id/pdf', exportScanPdf);

export default router;
