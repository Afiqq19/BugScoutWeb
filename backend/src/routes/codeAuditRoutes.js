import { Router } from 'express';
import {
  exportCodeAuditPdf,
  getWorkspaces,
  scanSourceCode,
} from '../controllers/codeAuditController.js';
import { requireAuth } from '../middleware/authMiddleware.js';

const router = Router();

router.use(requireAuth);
router.get('/workspaces', getWorkspaces);
router.post('/scan', scanSourceCode);
router.post('/pdf', exportCodeAuditPdf);

export default router;
