import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import {
  acceptTerms,
  changePassword,
  enrollFace,
  getFaceAuthStatus,
  getMe,
  getSystemSecurityStatus,
  googleLogin,
  login,
  register,
  removeFace,
  updateProfile,
  verifyFaceLogin,
} from '../controllers/authController.js';
import { requireAuth } from '../middleware/authMiddleware.js';

const router = Router();

// Rate-limiter ketat khusus autentikasi (anti brute-force per IP, berlapis di atas lockout 3x/5m)
const strictAuthLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    code: 'AUTH_RATE_LIMITED',
    message: 'Terlalu banyak percobaan autentikasi dari IP Anda. Silakan coba lagi dalam 15 menit.',
  },
});

router.post('/register', strictAuthLimiter, register);
router.post('/login', strictAuthLimiter, login);
router.post('/google', strictAuthLimiter, googleLogin);

// Biometrik Wajah (Face ID) + Lockout 3x gagal = 5 menit + IP Rate Limit
router.get('/face-status', getFaceAuthStatus);
router.post('/face-verify', strictAuthLimiter, verifyFaceLogin);
router.post('/face-enroll', requireAuth, enrollFace);
router.delete('/face-enroll', requireAuth, removeFace);

router.get('/me', requireAuth, getMe);
router.post('/accept-terms', requireAuth, acceptTerms);
router.patch('/profile', requireAuth, updateProfile);
router.post('/change-password', requireAuth, strictAuthLimiter, changePassword);
router.get('/security-status', requireAuth, getSystemSecurityStatus);

export default router;
