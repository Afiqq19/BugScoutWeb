import { Router } from 'express';
import { requireAuth } from '../middleware/authMiddleware.js';
import {
  createMyBugReport,
  getMyChatThread,
  getMyUnreadChatCount,
  listMyBugReports,
  postMyChatMessage,
} from '../controllers/adminUsersController.js';

const router = Router();

router.use(requireAuth);
router.get('/my', getMyChatThread);
router.get('/unread-count', getMyUnreadChatCount);
router.post('/my/messages', postMyChatMessage);
router.get('/bug-reports', listMyBugReports);
router.post('/bug-reports', createMyBugReport);

export default router;
