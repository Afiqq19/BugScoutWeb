import { Router } from 'express';
import {
  checkDependencyCves,
  clearCodeAuditHistory,
  deleteCodeAuditHistory,
  exportCodeAuditPdf,
  getCodeAuditHistoryDetail,
  getWorkspaces,
  listCodeAuditHistory,
  saveLocalCodeAudit,
  scanSourceCode,
} from '../controllers/codeAuditController.js';
import { requireAuth } from '../middleware/authMiddleware.js';

const router = Router();

router.use(requireAuth);
router.get('/workspaces', getWorkspaces);
router.post('/scan', scanSourceCode);
router.post('/check-cve', checkDependencyCves);
router.post('/save-local', saveLocalCodeAudit);
router.get('/history', listCodeAuditHistory);
router.delete('/history', clearCodeAuditHistory);
router.get('/history/:id', getCodeAuditHistoryDetail);
router.delete('/history/:id', deleteCodeAuditHistory);
router.post('/pdf', exportCodeAuditPdf);

export default router;
