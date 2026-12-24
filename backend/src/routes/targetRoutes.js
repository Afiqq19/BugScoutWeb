import { Router } from 'express';
import {
  createTarget,
  deleteTarget,
  deleteTargetCredentials,
  getTargetDetail,
  listTargets,
  saveTargetCredentials,
  verifyTargetOwnership,
} from '../controllers/targetController.js';
import { requireAuth } from '../middleware/authMiddleware.js';

const router = Router();

router.use(requireAuth);
router.get('/', listTargets);
router.post('/', createTarget);
router.get('/:id', getTargetDetail);
router.post('/:id/verify', verifyTargetOwnership);
router.put('/:id/credentials', saveTargetCredentials);
router.delete('/:id/credentials', deleteTargetCredentials);
router.delete('/:id', deleteTarget);

export default router;
