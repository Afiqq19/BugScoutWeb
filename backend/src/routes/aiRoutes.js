import { Router } from 'express';
import {
  askFindingChat,
  getFindingChatHistory,
  regenerateScanAiReport,
} from '../controllers/aiController.js';
import { requireAuth } from '../middleware/authMiddleware.js';

const router = Router();

router.use(requireAuth);
router.get('/findings/:findingId/chat', getFindingChatHistory);
router.post('/findings/:findingId/chat', askFindingChat);
router.post('/scans/:scanId/regenerate', regenerateScanAiReport);

export default router;
