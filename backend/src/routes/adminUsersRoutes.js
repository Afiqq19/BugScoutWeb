import { Router } from 'express';
import { requireAuth, requireRole } from '../middleware/authMiddleware.js';
import {
  adminDownloadUserTermsProofPdf,
  adminGetCombinedNotifications,
  adminGetUserChatThread,
  adminGetUsersOverview,
  adminGetUserTermsProof,
  adminManualActivatePayment,
  adminPostChatMessage,
  adminToggleGlobalChatAi,
  adminToggleThreadAiMode,
  adminUpdateBugReport,
  adminUpdateUserCredits,
} from '../controllers/adminUsersController.js';

const router = Router();

router.use(requireAuth, requireRole('admin'));

router.get('/notifications', adminGetCombinedNotifications);
router.get('/overview', adminGetUsersOverview);
router.get('/:id/terms-proof', adminGetUserTermsProof);
router.get('/:id/terms-proof/pdf', adminDownloadUserTermsProofPdf);
router.patch('/:id/credits', adminUpdateUserCredits);
router.post('/:id/manual-payment', adminManualActivatePayment);
router.patch('/bug-reports/:id', adminUpdateBugReport);
router.put('/chat/global-ai', adminToggleGlobalChatAi);
router.get('/chat/:userId', adminGetUserChatThread);
router.post('/chat/:userId/messages', adminPostChatMessage);
router.post('/chat/:userId/ai-mode', adminToggleThreadAiMode);

export default router;
