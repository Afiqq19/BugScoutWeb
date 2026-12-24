import { Router } from 'express';
import {
  changePassword,
  enrollFace,
  getFaceAuthStatus,
  getMe,
  getSystemSecurityStatus,
  login,
  register,
  removeFace,
  updateProfile,
  verifyFaceLogin,
} from '../controllers/authController.js';
import { requireAuth } from '../middleware/authMiddleware.js';

const router = Router();

router.post('/register', register);
router.post('/login', login);

// Biometrik Wajah (Face ID) + Lockout 3x gagal = 5 menit
router.get('/face-status', getFaceAuthStatus);
router.post('/face-verify', verifyFaceLogin);
router.post('/face-enroll', requireAuth, enrollFace);
router.delete('/face-enroll', requireAuth, removeFace);

router.get('/me', requireAuth, getMe);
router.patch('/profile', requireAuth, updateProfile);
router.post('/change-password', requireAuth, changePassword);
router.get('/security-status', requireAuth, getSystemSecurityStatus);

export default router;
