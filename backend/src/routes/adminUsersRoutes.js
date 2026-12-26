import { Router } from 'express';
import { requireAuth, requireRole } from '../middleware/authMiddleware.js';
import {
  adminGetCombinedNotifications,
  adminGetUserChatThread,
  adminGetUsersOverview,
  adminManualActivatePayment,
  adminPostChatMessage,
  adminToggleGlobalChatAi,
  adminToggleThreadAiMode,
  adminUpdateUserCredits,
} from '../controllers/adminUsersController.js';

const router = Router();

router.use(requireAuth, requireRole('admin'));

router.get('/notifications', adminGetCombinedNotifications);
router.get('/overview', adminGetUsersOverview);
router.patch('/:id/credits', adminUpdateUserCredits);
router.post('/:id/manual-payment', adminManualActivatePayment);
router.put('/chat/global-ai', adminToggleGlobalChatAi);
router.get('/chat/:userId', adminGetUserChatThread);
router.post('/chat/:userId/messages', adminPostChatMessage);
router.post('/chat/:userId/ai-mode', adminToggleThreadAiMode);

export default router;
