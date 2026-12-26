import { Router } from 'express';
import { requireAuth, requireRole } from '../middleware/authMiddleware.js';
import {
  adminApproveOrder,
  adminClearExpiredOrders,
  adminGetBillingPanel,
  adminGetPendingNotifications,
  adminRejectOrder,
  adminReverifyOrderWithAi,
  adminUpdateBillingSettings,
  cancelPendingOrder,
  clearExpiredOrders,
  confirmPaymentOrder,
  createPaymentOrder,
  getPublicBillingConfig,
  getUserBillingOverview,
  handleGatewayWebhook,
} from '../controllers/billingController.js';

const router = Router();

// Info paket & Google Client ID publik untuk halaman login & etalase
router.get('/public-config', getPublicBillingConfig);

// Webhook otomatis Payment Gateway (jika memakai Midtrans/Tripay/Duitku)
router.post('/webhook/gateway', handleGatewayWebhook);

// Endpoint user login
router.use(requireAuth);
router.get('/overview', getUserBillingOverview);
router.post('/orders', createPaymentOrder);
router.post('/orders/:id/confirm', confirmPaymentOrder);
router.post('/orders/:id/cancel', cancelPendingOrder);
router.delete('/orders/expired', clearExpiredOrders);

// Endpoint khusus Admin (ACC QRIS & pengaturan QRIS/Google)
router.get('/admin/notifications', requireRole('admin'), adminGetPendingNotifications);
router.get('/admin/panel', requireRole('admin'), adminGetBillingPanel);
router.put('/admin/settings', requireRole('admin'), adminUpdateBillingSettings);
router.delete('/admin/orders/expired', requireRole('admin'), adminClearExpiredOrders);
router.post('/admin/orders/:id/approve', requireRole('admin'), adminApproveOrder);
router.post('/admin/orders/:id/reject', requireRole('admin'), adminRejectOrder);
router.post('/admin/orders/:id/ai-verify', requireRole('admin'), adminReverifyOrderWithAi);

export default router;
