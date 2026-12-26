import crypto from 'node:crypto';
import { query } from '../config/database.js';
import { env } from '../config/env.js';
import { AppError, asyncHandler } from '../middleware/errorHandler.js';
import { recordAuditLog } from '../services/auditService.js';
import {
  activatePaidOrder,
  attachDynamicQrToOrder,
  generateOrderCode,
  getActiveGoogleClientId,
  getAiVerificationSettings,
  getEffectivePlanById,
  getEffectivePlans,
  getPublicQrisConfig,
  setAppSetting,
} from '../services/billingService.js';
import { quickCheckProofHashAndDup, verifyQrisProof } from '../services/qrisAiVerifierService.js';
import { emitAdminBillingNotification, emitUserCreditsUpdated } from '../services/chatSocketService.js';
import { decodeQrisFromDataUrl } from '../utils/qrisDynamic.js';

async function notifyAdminViaTelegram(text) {
  if (!env.telegram.botToken || !env.telegram.defaultChatId) return;
  try {
    await fetch(`https://api.telegram.org/bot${env.telegram.botToken}/sendMessage`, {
      method: 'POST',
      signal: AbortSignal.timeout(4000),
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: env.telegram.defaultChatId,
        text,
        parse_mode: 'Markdown',
      }),
    });
  } catch {
    // abaikan gagal kirim telegram
  }
}

export const getPublicBillingConfig = asyncHandler(async (_req, res) => {
  const [googleClientId, qris, plans] = await Promise.all([
    getActiveGoogleClientId(),
    getPublicQrisConfig(),
    getEffectivePlans(),
  ]);
  res.json({
    success: true,
    plans,
    googleClientId,
    qrisConfigured: qris.configured,
    dynamicQrisSupported: qris.dynamicQrisSupported,
    gatewayConfigured: Boolean(env.paymentGatewayWebhookSecret),
  });
});

async function expireStalePendingOrders(userId = null) {
  if (userId) {
    await query(
      `UPDATE payment_orders
       SET status = 'expired'
       WHERE user_id = ? AND status = 'pending'
         AND ((expires_at IS NOT NULL AND expires_at <= NOW()) OR created_at <= DATE_SUB(NOW(), INTERVAL 5 MINUTE))`,
      [userId]
    );
  } else {
    await query(
      `UPDATE payment_orders
       SET status = 'expired'
       WHERE status = 'pending'
         AND ((expires_at IS NOT NULL AND expires_at <= NOW()) OR created_at <= DATE_SUB(NOW(), INTERVAL 5 MINUTE))`
    );
  }
}

export const getUserBillingOverview = asyncHandler(async (req, res) => {
  await expireStalePendingOrders(req.user.id);
  const [rawOrders, qris, plans, userRows] = await Promise.all([
    query(
      `SELECT id, order_code, plan_id, plan_name, base_amount, unique_code, total_amount,
              payment_method, status, payer_note, admin_note,
              proof_submitted_at, paid_at, expires_at, created_at
       FROM payment_orders
       WHERE user_id = ?
       ORDER BY id DESC
       LIMIT 30`,
      [req.user.id]
    ),
    getPublicQrisConfig(),
    getEffectivePlans(),
    query(
      `SELECT user_code, scan_credits, audit_credits, defense_access, active_plan, plan_expires_at
       FROM users WHERE id = ? LIMIT 1`,
      [req.user.id]
    ),
  ]);

  const orders = await Promise.all(
    rawOrders.map((ord) => (ord.status === 'pending' ? attachDynamicQrToOrder(ord) : ord))
  );

  const u = userRows[0] || {};
  res.json({
    success: true,
    plans,
    credits: {
      userCode: u.user_code || req.user.user_code || null,
      scanCredits: Number(u.scan_credits || 0),
      auditCredits: Number(u.audit_credits || 0),
      defenseAccess: Boolean(u.defense_access) || req.user.role === 'admin',
      activePlan: u.active_plan || null,
      planExpiresAt: u.plan_expires_at || null,
    },
    qris,
    orders,
  });
});

export const createPaymentOrder = asyncHandler(async (req, res) => {
  const { planId } = req.body || {};
  const plan = await getEffectivePlanById(planId);
  if (!plan) {
    throw new AppError('Paket yang dipilih tidak valid.', 400, 'INVALID_PLAN');
  }

  await expireStalePendingOrders(req.user.id);

  // 1. Jika ada pembayaran yang sudah diupload & sedang menunggu ACC Admin -> tahan dulu
  const waitingRows = await query(
    `SELECT id, order_code, plan_name
     FROM payment_orders
     WHERE user_id = ? AND status = 'waiting_verification'
     ORDER BY id DESC
     LIMIT 1`,
    [req.user.id]
  );
  if (waitingRows.length) {
    throw new AppError(
      `Pembayaran Anda (#${waitingRows[0].order_code} - ${waitingRows[0].plan_name}) sedang diverifikasi Admin. Tunggu verifikasi selesai sebelum memesan lagi.`,
      409,
      'ORDER_IN_VERIFICATION'
    );
  }

  // 2. Jika masih ada tagihan pending yang belum kedaluwarsa (< 5 menit)
  const pendingRows = await query(
    `SELECT *
     FROM payment_orders
     WHERE user_id = ? AND status = 'pending'
     ORDER BY id DESC
     LIMIT 1`,
    [req.user.id]
  );
  if (pendingRows.length) {
    const activePending = pendingRows[0];
    if (activePending.plan_id === plan.id) {
      const reusedOrder = await attachDynamicQrToOrder(activePending);
      return res.json({
        success: true,
        reused: true,
        message: `Melanjutkan tagihan QRIS Anda yang sedang berlangsung (#${activePending.order_code}).`,
        order: reusedOrder,
        qris: await getPublicQrisConfig(),
      });
    }
    throw new AppError(
      `Anda masih memiliki tagihan aktif #${activePending.order_code} (${activePending.plan_name}). Selesaikan pembayarannya atau klik "Batalkan Tagihan" terlebih dahulu untuk memilih paket lain.`,
      409,
      'ACTIVE_ORDER_EXISTS',
      { activeOrderId: activePending.id }
    );
  }

  // 3. Anti-spam klik berlebihan: maksimal 3 tagihan baru dalam 10 menit per akun
  const recentCountRows = await query(
    `SELECT COUNT(*) AS cnt
     FROM payment_orders
     WHERE user_id = ? AND created_at >= DATE_SUB(NOW(), INTERVAL 10 MINUTE)`,
    [req.user.id]
  );
  if (Number(recentCountRows?.[0]?.cnt || 0) >= 3) {
    throw new AppError(
      'Terlalu banyak membuat tagihan baru dalam 10 menit terakhir. Mohon tunggu beberapa menit sebelum membuat tagihan QRIS lagi.',
      429,
      'ORDER_RATE_LIMITED'
    );
  }

  // Harga persis (tanpa tambahan kode unik) agar saat discan QRIS Dinamis langsung terkunci persis!
  const uniqueCode = 0;
  const totalAmount = plan.price;
  const orderCode = generateOrderCode();
  // Batas waktu bayar QRIS: 5 menit
  const expiresAt = new Date(Date.now() + 5 * 60 * 1000);

  const ins = await query(
    `INSERT INTO payment_orders
      (order_code, user_id, plan_id, plan_name, base_amount, unique_code, total_amount,
       payment_method, status, expires_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, 'qris_dynamic', 'pending', ?)`,
    [orderCode, req.user.id, plan.id, plan.name, plan.price, uniqueCode, totalAmount, expiresAt]
  );

  const [rawOrder] = await query('SELECT * FROM payment_orders WHERE id = ? LIMIT 1', [ins.insertId]);
  const order = await attachDynamicQrToOrder(rawOrder);

  await recordAuditLog({
    userId: req.user.id,
    action: 'PAYMENT_ORDER_CREATED',
    details: { orderCode, planId: plan.id, totalAmount, isDynamicQris: Boolean(order?.is_dynamic_qris) },
    ipAddress: req.ip,
  });

  res.status(201).json({
    success: true,
    order,
    qris: await getPublicQrisConfig(),
  });
});

export const confirmPaymentOrder = asyncHandler(async (req, res) => {
  const { proofImageData = '', payerNote = '' } = req.body || {};
  const rows = await query(
    'SELECT * FROM payment_orders WHERE id = ? AND user_id = ? LIMIT 1',
    [Number(req.params.id), req.user.id]
  );
  if (!rows.length) {
    throw new AppError('Tagihan pembayaran tidak ditemukan.', 404, 'ORDER_NOT_FOUND');
  }
  const order = rows[0];
  if (order.status === 'paid') {
    throw new AppError('Tagihan ini sudah lunas dan aktif.', 400, 'ALREADY_PAID');
  }
  const orderCreatedMs = new Date(order.created_at).getTime();
  const orderExpiresMs = order.expires_at
    ? Math.min(new Date(order.expires_at).getTime(), orderCreatedMs + 5 * 60 * 1000)
    : orderCreatedMs + 5 * 60 * 1000;
  if (order.status === 'expired' || Date.now() > orderExpiresMs) {
    await query("UPDATE payment_orders SET status = 'expired' WHERE id = ? AND status = 'pending'", [
      order.id,
    ]);
    throw new AppError(
      'Batas waktu tagihan QRIS (5 menit) sudah habis / kedaluwarsa. Silakan klik Pilih & Bayar QRIS ulang.',
      400,
      'ORDER_EXPIRED'
    );
  }

  const cleanProof = String(proofImageData || '').trim();
  if (!cleanProof) {
    throw new AppError(
      'Wajib mengunggah screenshot bukti transfer QRIS agar sistem AI dapat memverifikasi pembayaran Anda.',
      400,
      'PROOF_REQUIRED'
    );
  }
  if (!/^data:image\/(?:png|jpeg|jpg|webp);base64,/i.test(cleanProof)) {
    throw new AppError('Bukti transfer harus berupa file gambar PNG/JPG/WEBP.', 400, 'INVALID_PROOF');
  }
  if (cleanProof.length > 900000) {
    throw new AppError('Ukuran gambar bukti transfer terlalu besar (maks ~650KB).', 400, 'PROOF_TOO_LARGE');
  }

  const [qris, aiCfg, hashCheck] = await Promise.all([
    getPublicQrisConfig(),
    getAiVerificationSettings(),
    quickCheckProofHashAndDup(order.id, cleanProof),
  ]);

  if (hashCheck.hardReject) {
    await recordAuditLog({
      userId: req.user.id,
      action: 'PAYMENT_PROOF_REJECTED_DUPLICATE',
      details: { orderCode: order.order_code, code: hashCheck.code, reason: hashCheck.message },
      ipAddress: req.ip,
    });
    throw new AppError(hashCheck.message, 400, hashCheck.code || 'DUPLICATE_PROOF');
  }

  // Mode 'ai_assist' (default): simpan bukti cepat (< 0.2 detik) lalu jalankan AI Vision + Telegram di latar belakang agar UI pembeli TIDAK loading lama!
  if (aiCfg.verificationMode !== 'ai_auto') {
    await query(
      `UPDATE payment_orders
       SET status = 'waiting_verification',
           proof_image_data = ?,
           proof_submitted_at = NOW(),
           proof_sha256 = ?,
           ai_verdict = 'review',
           ai_score = 50,
           ai_summary = 'Sedang dipindai AI di latar belakang... klik Refresh beberapa detik lagi.',
           payer_note = ?
       WHERE id = ?`,
      [cleanProof, hashCheck.proofSha256, String(payerNote || '').slice(0, 240) || null, order.id]
    );

    await recordAuditLog({
      userId: req.user.id,
      action: 'PAYMENT_PROOF_SUBMITTED',
      details: { orderCode: order.order_code, totalAmount: order.total_amount, mode: 'ai_assist_async' },
      ipAddress: req.ip,
    });

    const [updated] = await query(
      `SELECT id, order_code, plan_id, plan_name, base_amount, unique_code, total_amount,
              payment_method, status, payer_note, admin_note,
              proof_submitted_at, paid_at, expires_at, created_at
       FROM payment_orders WHERE id = ? LIMIT 1`,
      [order.id]
    );

    emitAdminBillingNotification({
      type: 'proof_submitted',
      orderCode: order.order_code,
      userId: req.user.id,
      userCode: req.user.user_code || null,
      totalAmount: order.total_amount,
    });

    res.json({
      success: true,
      autoApproved: false,
      message: 'Konfirmasi pembayaran dikirim! Pesanan Anda sedang diverifikasi dan akan segera aktif.',
      order: updated,
    });

    // Proses AI Vision & notifikasi Telegram tanpa menahan respons browser pembeli
    setImmediate(async () => {
      try {
        const aiResult = await verifyQrisProof({
          order,
          proofDataUrl: cleanProof,
          merchantName: qris.merchantName,
          geminiApiKey: aiCfg.geminiApiKey,
        });
        await query(
          `UPDATE payment_orders
           SET ai_verdict = ?,
               ai_score = ?,
               ai_summary = ?,
               ai_details_json = ?,
               ai_reference_no = COALESCE(?, ai_reference_no)
           WHERE id = ?`,
          [
            aiResult.hardReject ? 'reject' : aiResult.verdict,
            aiResult.score ?? 0,
            aiResult.hardReject ? aiResult.message : aiResult.summary,
            JSON.stringify(aiResult.details || {}),
            aiResult.referenceNo || null,
            order.id,
          ]
        );
        const aiEmoji =
          aiResult.verdict === 'pass'
            ? '🟢 LOLOS AI (Siap ACC)'
            : aiResult.hardReject || aiResult.verdict === 'reject'
            ? '🔴 DITOLAK AI'
            : '🟡 PERLU CEK MANUAL';
        await notifyAdminViaTelegram(
          `💳 *Konfirmasi QRIS Baru*\nOrder: \`${order.order_code}\`\nMember: ${req.user.name} (${req.user.email})\nPaket: ${order.plan_name}\nNominal: *Rp ${Number(order.total_amount).toLocaleString('id-ID')}*\nStatus AI: *${aiEmoji}*\nCatatan AI: ${aiResult.summary}\n\nBuka BugScoutWeb → Pengaturan → QRIS & Pembayaran.`
        );
      } catch {
        // abaikan gagal background
      }
    });
    return;
  }

  // Mode AI Otomatis ('ai_auto'): jalankan AI Vision cepat dengan batas timeout ketat
  const aiResult = await verifyQrisProof({
    order,
    proofDataUrl: cleanProof,
    merchantName: qris.merchantName,
    geminiApiKey: aiCfg.geminiApiKey,
  });

  // Jika gambar/nomor referensi QRIS sudah pernah dipakai sebelumnya -> TOLAK OTOMATIS!
  if (aiResult.hardReject) {
    await recordAuditLog({
      userId: req.user.id,
      action: 'PAYMENT_PROOF_REJECTED_DUPLICATE',
      details: { orderCode: order.order_code, code: aiResult.code, reason: aiResult.message },
      ipAddress: req.ip,
    });
    throw new AppError(
      'Bukti pembayaran ini sudah pernah digunakan sebelumnya. Gunakan bukti transaksi baru yang sah.',
      400,
      aiResult.code || 'DUPLICATE_PROOF'
    );
  }

  await query(
    `UPDATE payment_orders
     SET status = 'waiting_verification',
         proof_image_data = ?,
         proof_submitted_at = NOW(),
         proof_sha256 = ?,
         ai_verdict = ?,
         ai_score = ?,
         ai_summary = ?,
         ai_details_json = ?,
         ai_reference_no = ?,
         payer_note = ?
     WHERE id = ?`,
    [
      cleanProof,
      aiResult.proofSha256,
      aiResult.verdict,
      aiResult.score,
      aiResult.summary,
      JSON.stringify(aiResult.details || {}),
      aiResult.referenceNo,
      String(payerNote || '').slice(0, 240) || null,
      order.id,
    ]
  );

  // Mode AI Otomatis (ai_auto): jika AI menyatakan PASS 100%, aktifkan paket langsung!
  if (aiResult.verdict === 'pass') {
    await activatePaidOrder(order.id, null, `ACC Otomatis AI: ${aiResult.summary}`);

    await recordAuditLog({
      userId: req.user.id,
      action: 'PAYMENT_ORDER_AUTO_APPROVED_AI',
      details: {
        orderCode: order.order_code,
        totalAmount: order.total_amount,
        aiScore: aiResult.score,
        referenceNo: aiResult.referenceNo,
      },
      ipAddress: req.ip,
    });

    notifyAdminViaTelegram(
      `🤖✅ *AI Auto-ACC QRIS Berhasil!*\nOrder: \`${order.order_code}\`\nMember: ${req.user.name} (${req.user.email})\nPaket: ${order.plan_name}\nNominal: *Rp ${Number(order.total_amount).toLocaleString('id-ID')}*\nHasil AI: ${aiResult.summary}`
    ).catch(() => {});

    const [updatedPaid] = await query(
      `SELECT id, order_code, plan_id, plan_name, base_amount, unique_code, total_amount,
              payment_method, status, payer_note, admin_note,
              paid_at, expires_at, created_at
       FROM payment_orders WHERE id = ? LIMIT 1`,
      [order.id]
    );

    return res.json({
      success: true,
      autoApproved: true,
      message: 'Pembayaran berhasil dikonfirmasi! Paket & kuota Anda langsung aktif sekarang.',
      order: updatedPaid,
    });
  }

  await recordAuditLog({
    userId: req.user.id,
    action: 'PAYMENT_PROOF_SUBMITTED',
    details: {
      orderCode: order.order_code,
      totalAmount: order.total_amount,
      aiVerdict: aiResult.verdict,
      aiScore: aiResult.score,
    },
    ipAddress: req.ip,
  });

  const aiEmoji =
    aiResult.verdict === 'pass' ? '🟢 LOLOS AI (Siap ACC)' : aiResult.verdict === 'reject' ? '🔴 DITOLAK AI' : '🟡 PERLU CEK MANUAL';

  notifyAdminViaTelegram(
    `💳 *Konfirmasi QRIS Baru*\nOrder: \`${order.order_code}\`\nMember: ${req.user.name} (${req.user.email})\nPaket: ${order.plan_name}\nNominal: *Rp ${Number(order.total_amount).toLocaleString('id-ID')}*\nStatus AI: *${aiEmoji}*\nCatatan AI: ${aiResult.summary}\n\nBuka BugScoutWeb → Pengaturan → QRIS & Pembayaran.`
  ).catch(() => {});

  const [updated] = await query(
    `SELECT id, order_code, plan_id, plan_name, base_amount, unique_code, total_amount,
            payment_method, status, payer_note, admin_note,
            paid_at, expires_at, created_at
     FROM payment_orders WHERE id = ? LIMIT 1`,
    [order.id]
  );

  res.json({
    success: true,
    autoApproved: false,
    message: 'Konfirmasi pembayaran dikirim! Pesanan Anda sedang diverifikasi dan akan segera aktif.',
    order: updated,
  });
});

export const cancelPendingOrder = asyncHandler(async (req, res) => {
  const result = await query(
    `UPDATE payment_orders
     SET status = 'expired', admin_note = 'Dibatalkan pengguna'
     WHERE id = ? AND user_id = ? AND status = 'pending'`,
    [Number(req.params.id), req.user.id]
  );
  if (!result.affectedRows) {
    throw new AppError('Tagihan aktif tidak ditemukan.', 404, 'ORDER_NOT_FOUND');
  }
  res.json({ success: true, message: 'Tagihan dibatalkan.' });
});

export const clearExpiredOrders = asyncHandler(async (req, res) => {
  const result = await query(
    `DELETE FROM payment_orders
     WHERE user_id = ? AND status IN ('expired', 'rejected')`,
    [req.user.id]
  );
  res.json({
    success: true,
    deleted: Number(result.affectedRows || 0),
    message: 'Riwayat tagihan kedaluwarsa/ditolak berhasil dibersihkan.',
  });
});

// ================= ADMIN ENDPOINTS =================

export const adminGetPendingNotifications = asyncHandler(async (_req, res) => {
  await expireStalePendingOrders(null);
  const rows = await query(
    `SELECT po.id, po.order_code, po.plan_name, po.total_amount, po.status,
            po.ai_verdict, po.ai_score, po.ai_summary, po.created_at,
            u.user_code, u.name AS user_name, u.email AS user_email
     FROM payment_orders po
     INNER JOIN users u ON u.id = po.user_id
     WHERE po.status = 'waiting_verification'
     ORDER BY po.id DESC
     LIMIT 15`
  );
  res.json({
    success: true,
    count: rows.length,
    items: rows,
  });
});

export const adminGetBillingPanel = asyncHandler(async (_req, res) => {
  await expireStalePendingOrders(null);
  const [orders, qris, googleClientId, aiCfg, plans] = await Promise.all([
    query(
      `SELECT po.*, u.user_code, u.name AS user_name, u.email AS user_email
       FROM payment_orders po
       INNER JOIN users u ON u.id = po.user_id
       ORDER BY FIELD(po.status, 'waiting_verification', 'pending', 'paid', 'rejected', 'expired'), po.id DESC
       LIMIT 60`
    ),
    getPublicQrisConfig(),
    getActiveGoogleClientId(),
    getAiVerificationSettings(),
    getEffectivePlans(),
  ]);

  res.json({
    success: true,
    orders,
    plans,
    settings: {
      qrisImage: qris.qrisImage,
      dynamicQrisSupported: qris.dynamicQrisSupported,
      qrisFormatMode: qris.qrisFormatMode,
      merchantName: qris.merchantName,
      instructions: qris.instructions,
      googleClientId,
      verificationMode: aiCfg.verificationMode,
      hasAiVisionKey: aiCfg.hasAiVisionKey,
      aiKeySource: aiCfg.aiKeySource,
      gatewayConfigured: Boolean(env.paymentGatewayWebhookSecret),
    },
  });
});

export const adminUpdateBillingSettings = asyncHandler(async (req, res) => {
  const {
    qrisImage,
    merchantName,
    instructions,
    googleClientId,
    verificationMode,
    qrisFormatMode,
    geminiApiKey,
    clearGeminiApiKey,
    planPricing,
  } = req.body || {};

  let decodedStaticPayload = null;
  if (qrisImage !== undefined) {
    const cleanImg = String(qrisImage || '').trim();
    if (cleanImg && !/^data:image\/(?:png|jpeg|jpg|webp|svg\+xml);base64,/i.test(cleanImg)) {
      throw new AppError('Gambar QRIS harus berupa PNG, JPG, atau WEBP yang valid.', 400, 'INVALID_QRIS');
    }
    if (cleanImg.length > 1500000) {
      throw new AppError('Ukuran file gambar QRIS maksimal 1MB.', 400, 'QRIS_TOO_LARGE');
    }
    await setAppSetting('qris_image_data', cleanImg);
    if (cleanImg) {
      decodedStaticPayload = await decodeQrisFromDataUrl(cleanImg);
      await setAppSetting('qris_static_payload', decodedStaticPayload || '');
    } else {
      await setAppSetting('qris_static_payload', '');
    }
  }
  if (merchantName !== undefined) {
    await setAppSetting('qris_merchant_name', String(merchantName).trim().slice(0, 120));
  }
  if (instructions !== undefined) {
    await setAppSetting('qris_instructions', String(instructions).trim().slice(0, 600));
  }
  if (googleClientId !== undefined) {
    await setAppSetting('google_client_id', String(googleClientId).trim().slice(0, 240));
  }
  if (verificationMode !== undefined) {
    await setAppSetting(
      'qris_verification_mode',
      verificationMode === 'ai_auto' ? 'ai_auto' : 'ai_assist'
    );
  }
  if (qrisFormatMode !== undefined) {
    const validMode = ['dynamic_010212', 'static_with_amount', 'static_clean_barcode'].includes(
      qrisFormatMode
    )
      ? qrisFormatMode
      : 'dynamic_010212';
    await setAppSetting('qris_format_mode', validMode);
  }
  if (clearGeminiApiKey) {
    await setAppSetting('ai_gemini_api_key', '');
  } else if (typeof geminiApiKey === 'string' && geminiApiKey.trim()) {
    await setAppSetting('ai_gemini_api_key', geminiApiKey.trim().slice(0, 240));
  }

  if (planPricing && typeof planPricing === 'object') {
    const sanitized = {};
    for (const [planId, cfg] of Object.entries(planPricing)) {
      if (!cfg || typeof cfg !== 'object') continue;
      const price = Math.max(1, Math.round(Number(cfg.price || 0)));
      const orig = cfg.originalPrice !== undefined ? Math.round(Number(cfg.originalPrice || 0)) : 0;
      sanitized[planId] = {
        price,
        originalPrice: orig > price ? orig : 0,
        promoLabel: String(cfg.promoLabel || '').trim().slice(0, 40),
      };
    }
    await setAppSetting('billing_plans_override', JSON.stringify(sanitized));
  }

  await recordAuditLog({
    userId: req.user.id,
    action: 'BILLING_SETTINGS_UPDATED',
    details: {
      hasQrisImage: Boolean(qrisImage),
      decodedDynamicQris: Boolean(decodedStaticPayload),
      hasGoogleClientId: Boolean(googleClientId),
      hasPlanPricing: Boolean(planPricing),
      verificationMode,
    },
    ipAddress: req.ip,
  });

  res.json({
    success: true,
    dynamicQrisDetected: decodedStaticPayload ? true : undefined,
    message: decodedStaticPayload
      ? 'Pengaturan disimpan! Barcode QRIS terdeteksi — nominal otomatis aktif untuk tiap transaksi.'
      : 'Pengaturan QRIS, Harga Paket, AI & Google Login berhasil disimpan!',
  });
});

export const adminReverifyOrderWithAi = asyncHandler(async (req, res) => {
  const rows = await query('SELECT * FROM payment_orders WHERE id = ? LIMIT 1', [
    Number(req.params.id),
  ]);
  if (!rows.length) {
    throw new AppError('Order tidak ditemukan.', 404, 'ORDER_NOT_FOUND');
  }
  const order = rows[0];
  if (!order.proof_image_data) {
    throw new AppError('Order ini belum memiliki gambar bukti pembayaran.', 400, 'NO_PROOF_IMAGE');
  }

  const [qris, aiCfg] = await Promise.all([getPublicQrisConfig(), getAiVerificationSettings()]);
  const aiResult = await verifyQrisProof({
    order,
    proofDataUrl: order.proof_image_data,
    merchantName: qris.merchantName,
    geminiApiKey: aiCfg.geminiApiKey,
  });

  await query(
    `UPDATE payment_orders
     SET proof_sha256 = COALESCE(?, proof_sha256),
         ai_verdict = ?,
         ai_score = ?,
         ai_summary = ?,
         ai_details_json = ?,
         ai_reference_no = COALESCE(?, ai_reference_no)
     WHERE id = ?`,
    [
      aiResult.proofSha256,
      aiResult.verdict,
      aiResult.score,
      aiResult.summary,
      JSON.stringify(aiResult.details || {}),
      aiResult.referenceNo,
      order.id,
    ]
  );

  res.json({
    success: true,
    message: aiResult.summary,
    aiVerification: aiResult,
  });
});

export const adminClearExpiredOrders = asyncHandler(async (_req, res) => {
  const result = await query(
    `DELETE FROM payment_orders
     WHERE status = 'expired'`
  );
  res.json({
    success: true,
    deleted: Number(result.affectedRows || 0),
    message: `${Number(result.affectedRows || 0)} tagihan kedaluwarsa (expired) berhasil dibersihkan dari antrean Admin.`,
  });
});

export const adminApproveOrder = asyncHandler(async (req, res) => {
  const { adminNote = 'Pembayaran QRIS terverifikasi Admin' } = req.body || {};
  const updated = await activatePaidOrder(req.params.id, req.user.id, adminNote);

  emitUserCreditsUpdated(updated.user_id, {
    orderCode: updated.order_code,
    reason: `Order #${updated.order_code} (${updated.plan_name}) telah di-ACC Admin!`,
  });
  emitAdminBillingNotification({
    type: 'order_approved',
    orderCode: updated.order_code,
  });

  await recordAuditLog({
    userId: req.user.id,
    action: 'PAYMENT_ORDER_APPROVED',
    details: { orderId: updated.id, orderCode: updated.order_code, targetUserId: updated.user_id },
    ipAddress: req.ip,
  });

  res.json({
    success: true,
    message: `Order ${updated.order_code} disetujui! Paket & kuota user langsung aktif.`,
    order: updated,
  });
});

export const adminRejectOrder = asyncHandler(async (req, res) => {
  const { adminNote = 'Bukti pembayaran tidak valid atau nominal tidak sesuai.' } = req.body || {};
  const rows = await query('SELECT * FROM payment_orders WHERE id = ? LIMIT 1', [
    Number(req.params.id),
  ]);
  if (!rows.length) {
    throw new AppError('Order tidak ditemukan.', 404, 'ORDER_NOT_FOUND');
  }
  if (rows[0].status === 'paid') {
    throw new AppError('Order yang sudah lunas tidak dapat ditolak.', 400, 'ALREADY_PAID');
  }

  await query("UPDATE payment_orders SET status = 'rejected', admin_note = ? WHERE id = ?", [
    String(adminNote).slice(0, 250),
    rows[0].id,
  ]);

  res.json({ success: true, message: `Order ${rows[0].order_code} ditolak.` });
});

/**
 * POST /api/billing/webhook/gateway
 * Endpoint webhook otomatis untuk Payment Gateway QRIS Dinamis (Midtrans / Tripay / Duitku)
 * apabila PAYMENT_GATEWAY_WEBHOOK_SECRET sudah diatur di .env.
 */
export const handleGatewayWebhook = asyncHandler(async (req, res) => {
  if (!env.paymentGatewayWebhookSecret) {
    return res.status(503).json({
      success: false,
      message: 'Payment Gateway webhook belum dikonfigurasi pada server.',
    });
  }

  const providedSig = String(
    req.headers['x-callback-signature'] || req.headers['x-signature'] || ''
  );
  const expectedSig = crypto
    .createHmac('sha256', env.paymentGatewayWebhookSecret)
    .update(JSON.stringify(req.body || {}))
    .digest('hex');

  const a = Buffer.from(providedSig, 'utf8');
  const b = Buffer.from(expectedSig, 'utf8');
  if (!providedSig || a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return res.status(403).json({ success: false, message: 'Invalid webhook signature' });
  }

  const orderCode = String(req.body?.order_code || req.body?.merchant_ref || '').trim();
  const txStatus = String(req.body?.status || req.body?.transaction_status || '').toUpperCase();
  if (!orderCode || !['PAID', 'SETTLEMENT', 'CAPTURE'].includes(txStatus)) {
    return res.json({ success: true, ignored: true });
  }

  const rows = await query('SELECT id FROM payment_orders WHERE order_code = ? LIMIT 1', [
    orderCode,
  ]);
  if (!rows.length) {
    return res.status(404).json({ success: false, message: 'Order not found' });
  }

  const updated = await activatePaidOrder(rows[0].id, null, 'Otomatis lunas via Payment Gateway Webhook');
  res.json({ success: true, order: updated });
});
