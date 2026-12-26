import { Router } from 'express';
import { requireAuth } from '../middleware/authMiddleware.js';
import {
  getMyChatThread,
  getMyUnreadChatCount,
  postMyChatMessage,
} from '../controllers/adminUsersController.js';

const router = Router();

router.use(requireAuth);
router.get('/my', getMyChatThread);
router.get('/unread-count', getMyUnreadChatCount);
router.post('/my/messages', postMyChatMessage);

export default router;
