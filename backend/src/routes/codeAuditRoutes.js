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
import { requireAuth, requireRole } from '../middleware/authMiddleware.js';

const router = Router();

router.use(requireAuth);
// Hanya Admin pemilik server MSS yang boleh mengakses /var/www server
router.get('/workspaces', requireRole('admin'), getWorkspaces);
router.post('/scan', requireRole('admin'), scanSourceCode);
router.post('/check-cve', checkDependencyCves);
router.post('/save-local', saveLocalCodeAudit);
router.get('/history', listCodeAuditHistory);
router.delete('/history', clearCodeAuditHistory);
router.get('/history/:id', getCodeAuditHistoryDetail);
router.delete('/history/:id', deleteCodeAuditHistory);
router.post('/pdf', exportCodeAuditPdf);

export default router;
