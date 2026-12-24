import { Router } from 'express';
import { getQuotaUsage, listAuditLogs } from '../controllers/auditController.js';
import { requireAuth } from '../middleware/authMiddleware.js';

const router = Router();

router.use(requireAuth);
router.get('/logs', listAuditLogs);
router.get('/quota', getQuotaUsage);

export default router;
