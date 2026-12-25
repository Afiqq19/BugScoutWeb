import { Router } from 'express';
import {
  cancelScan,
  cleanupScans,
  compareScan,
  createScan,
  deleteScan,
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
router.delete('/cleanup', cleanupScans);
router.get('/:id', getScanDetail);
router.delete('/:id', deleteScan);
router.get('/:id/compare', compareScan);
router.post('/:id/cancel', cancelScan);
router.get('/:id/pdf', exportScanPdf);

export default router;
