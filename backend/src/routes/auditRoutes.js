import { Router } from 'express';
import {
  clearAuditLogs,
  deleteAuditLogItem,
  getQuotaUsage,
  listAuditLogs,
} from '../controllers/auditController.js';
import { requireAuth } from '../middleware/authMiddleware.js';

const router = Router();

router.use(requireAuth);
router.get('/logs', listAuditLogs);
router.delete('/logs', clearAuditLogs);
router.delete('/logs/:id', deleteAuditLogItem);
router.get('/quota', getQuotaUsage);

export default router;
