import crypto from 'node:crypto';
import { query } from '../config/database.js';
import { env } from '../config/env.js';
import { AppError, asyncHandler } from '../middleware/errorHandler.js';
import { recordAuditLog } from '../services/auditService.js';
import {
  generateOrderCode,
  getEffectivePlanById,
  getEffectivePlans,
  syncUserPlanExpiration,
} from '../services/billingService.js';
import {
  cancelPendingAiTimer,
  emitAdminBillingNotification,
  emitUserCreditsUpdated,
  getIo,
  getSupportUnreadCountsForAdmin,
  isAdminOnline,
  isChatAiGloballyEnabled,
  isUserOnline,
  saveAndBroadcastSupportMessage,
  setChatAiGloballyEnabled,
} from '../services/chatSocketService.js';
import { generateUniqueUserCode } from '../services/userCodeService.js';
import { generateTermsProofPdfBuffer } from '../services/termsProofPdfService.js';

// ================= ENDPOINT MEMBER (LIVE CHAT & NP) =================

export const getMyChatThread = asyncHandler(async (req, res) => {
  const userId = req.user.id;
  await query(
    `UPDATE support_messages SET is_read_by_user = 1
     WHERE room_user_id = ? AND sender_role IN ('admin', 'ai', 'system') AND is_read_by_user = 0`,
    [userId]
  );

  const [messages, orders, threadRows, chatAiGlobalEnabled] = await Promise.all([
    query(
      `SELECT id, room_user_id, sender_id, sender_role, sender_name, message,
              attachment_image, related_order_code, is_read_by_admin, is_read_by_user, created_at
       FROM support_messages
       WHERE room_user_id = ?
       ORDER BY id ASC
       LIMIT 100`,
      [userId]
    ),
    query(
      `SELECT id, order_code, plan_name, total_amount, status, payment_method, paid_at, created_at
       FROM payment_orders
       WHERE user_id = ?
       ORDER BY id DESC
       LIMIT 10`,
      [userId]
    ),
    query(`SELECT ai_paused, last_admin_reply_at FROM support_threads WHERE user_id = ? LIMIT 1`, [
      userId,
    ]),
    isChatAiGloballyEnabled(),
  ]);

  res.json({
    success: true,
    userCode: req.user.user_code || null,
    adminOnline: isAdminOnline(),
    chatAiGlobalEnabled,
    aiPaused: Boolean(threadRows?.[0]?.ai_paused),
    recentOrders: orders,
    messages,
  });
});

export const postMyChatMessage = asyncHandler(async (req, res) => {
  const { message = '', attachmentImage = null, relatedOrderCode = null } = req.body || {};
  if (!String(message).trim() && !attachmentImage) {
    throw new AppError('Tulis pesan atau pilih gambar bukti bayar terlebih dahulu.', 400, 'EMPTY_MESSAGE');
  }

  const saved = await saveAndBroadcastSupportMessage({
    roomUserId: req.user.id,
    senderId: req.user.id,
    senderRole: 'user',
    senderName: req.user.name || req.user.email,
    message,
    attachmentImage,
    relatedOrderCode,
  });

  res.status(201).json({
    success: true,
    message: saved,
  });
});

export const getMyUnreadChatCount = asyncHandler(async (req, res) => {
  const rows = await query(
    `SELECT COUNT(*) AS cnt
     FROM support_messages
     WHERE room_user_id = ? AND sender_role IN ('admin', 'ai', 'system') AND is_read_by_user = 0`,
    [req.user.id]
  );
  res.json({
    success: true,
    unreadCount: Number(rows?.[0]?.cnt || 0),
    adminOnline: isAdminOnline(),
  });
});

// ================= ENDPOINT ADMIN (PENGGUNA, NP, PEMBAYAR TERAKHIR & CHAT) =================

export const adminGetCombinedNotifications = asyncHandler(async (_req, res) => {
  const counts = await getSupportUnreadCountsForAdmin();
  res.json({
    success: true,
    ...counts,
  });
});

export const adminGetUsersOverview = asyncHandler(async (req, res) => {
  const search = String(req.query.search || '').trim().toLowerCase();
  const [
    rawUsers,
    recentPayments,
    bugReports,
    threadRows,
    unreadRows,
    lastMsgRows,
    plans,
    chatAiGlobalEnabled,
    unreadSummary,
  ] = await Promise.all([
    query(
      `SELECT id, name, username, user_code, email, role, is_suspended, avatar_url,
              scan_credits, audit_credits, defense_access, active_plan, plan_expires_at,
              terms_accepted_at, terms_version, terms_accepted_ip, terms_user_agent,
              scan_quota_daily, created_at
       FROM users
       WHERE role != 'admin'
       ORDER BY id DESC
       LIMIT 200`
    ),
    query(
      `SELECT po.id, po.order_code, po.user_id, po.plan_id, po.plan_name,
              po.base_amount, po.unique_code, po.total_amount, po.payment_method,
              po.status, po.payer_note, po.admin_note, po.proof_submitted_at, po.paid_at, po.created_at,
              po.proof_image_data, po.ai_verdict, po.ai_score, po.ai_summary,
              u.user_code, u.name AS user_name, u.email AS user_email
       FROM payment_orders po
       INNER JOIN users u ON u.id = po.user_id
       ORDER BY FIELD(po.status, 'waiting_verification', 'paid', 'pending', 'rejected', 'expired'),
                COALESCE(po.paid_at, po.proof_submitted_at, po.created_at) DESC, po.id DESC
       LIMIT 50`
    ),
    query(
      `SELECT br.*, u.user_code, u.name AS user_name, u.email AS user_email
       FROM bug_reports br
       INNER JOIN users u ON u.id = br.user_id
       ORDER BY FIELD(br.status, 'open', 'in_progress', 'resolved', 'rejected'), br.id DESC
       LIMIT 60`
    ).catch(() => []),
    query(`SELECT user_id, ai_paused, last_admin_reply_at, last_message_at FROM support_threads`),
    query(
      `SELECT room_user_id, COUNT(*) AS cnt
       FROM support_messages
       WHERE sender_role = 'user' AND is_read_by_admin = 0
       GROUP BY room_user_id`
    ),
    query(
      `SELECT sm.room_user_id, sm.sender_role, sm.message, sm.attachment_image, sm.related_order_code, sm.created_at
       FROM support_messages sm
       INNER JOIN (
         SELECT room_user_id, MAX(id) AS max_id
         FROM support_messages
         GROUP BY room_user_id
       ) latest ON latest.max_id = sm.id`
    ),
    getEffectivePlans(),
    isChatAiGloballyEnabled(),
    getSupportUnreadCountsForAdmin(),
  ]);

  // Order terakhir tiap user untuk pencocokan cepat
  const latestOrdersRows = await query(
    `SELECT po.user_id, po.id, po.order_code, po.plan_name, po.total_amount, po.status, po.payment_method, po.paid_at, po.created_at
     FROM payment_orders po
     INNER JOIN (
       SELECT user_id, MAX(id) AS max_id
       FROM payment_orders
       GROUP BY user_id
     ) lo ON lo.max_id = po.id`
  );

  const threadMap = new Map(threadRows.map((t) => [Number(t.user_id), t]));
  const unreadMap = new Map(unreadRows.map((r) => [Number(r.room_user_id), Number(r.cnt || 0)]));
  const lastMsgMap = new Map(lastMsgRows.map((m) => [Number(m.room_user_id), m]));
  const lastOrderMap = new Map(latestOrdersRows.map((o) => [Number(o.user_id), o]));

  let users = await Promise.all(
    rawUsers.map(async (u) => {
      const synced = await syncUserPlanExpiration(u);
      const t = threadMap.get(Number(u.id));
      const lm = lastMsgMap.get(Number(u.id));
      const lo = lastOrderMap.get(Number(u.id)) || null;
      return {
        id: synced.id,
        user_code: synced.user_code || null,
        name: synced.name,
        email: synced.email,
        avatar_url: synced.avatar_url || null,
        is_suspended: Boolean(synced.is_suspended),
        scan_credits: Number(synced.scan_credits || 0),
        audit_credits: Number(synced.audit_credits || 0),
        defense_access: Boolean(synced.defense_access),
        active_plan: synced.active_plan || null,
        plan_expires_at: synced.plan_expires_at || null,
        terms_accepted_at: synced.terms_accepted_at || null,
        terms_version: synced.terms_version || null,
        terms_accepted_ip: synced.terms_accepted_ip || null,
        terms_user_agent: synced.terms_user_agent || null,
        scan_quota_daily: Number(synced.scan_quota_daily || 30),
        created_at: synced.created_at,
        unread_count: unreadMap.get(Number(u.id)) || 0,
        ai_paused: Boolean(t?.ai_paused),
        last_admin_reply_at: t?.last_admin_reply_at || null,
        last_message: lm
          ? lm.message || (lm.attachment_image ? '[Mengirim gambar]' : '')
          : null,
        last_message_role: lm?.sender_role || null,
        last_message_at: lm?.created_at || t?.last_message_at || null,
        last_order: lo,
        is_online: isUserOnline(u.id),
      };
    })
  );

  if (search) {
    users = users.filter(
      (u) =>
        String(u.user_code || '').toLowerCase().includes(search) ||
        String(u.name || '').toLowerCase().includes(search) ||
        String(u.email || '').toLowerCase().includes(search) ||
        String(u.last_order?.order_code || '').toLowerCase().includes(search)
    );
  }

  // Urutkan user: yang punya pesan belum dibaca / chat terbaru di atas, sisanya terbaru mendaftar
  users.sort((a, b) => {
    if (b.unread_count !== a.unread_count) return b.unread_count - a.unread_count;
    const at = a.last_message_at ? new Date(a.last_message_at).getTime() : 0;
    const bt = b.last_message_at ? new Date(b.last_message_at).getTime() : 0;
    if (bt !== at) return bt - at;
    return b.id - a.id;
  });

  res.json({
    success: true,
    users,
    recentPayments,
    bugReports,
    plans,
    chatAiGlobalEnabled,
    adminOnline: isAdminOnline(),
    unreadSummary,
  });
});

export const adminUpdateUserCredits = asyncHandler(async (req, res) => {
  const targetUserId = Number(req.params.id);
  const {
    scanCredits,
    auditCredits,
    defenseAccess,
    activePlan,
    durationDays,
    clearExpiry,
    isSuspended,
  } = req.body || {};

  const rows = await query('SELECT * FROM users WHERE id = ? AND role != "admin" LIMIT 1', [
    targetUserId,
  ]);
  if (!rows.length) {
    throw new AppError('Pengguna tidak ditemukan.', 404, 'USER_NOT_FOUND');
  }
  const existing = rows[0];

  const nextScan =
    scanCredits !== undefined ? Math.max(0, Math.round(Number(scanCredits))) : Number(existing.scan_credits || 0);
  const nextAudit =
    auditCredits !== undefined ? Math.max(0, Math.round(Number(auditCredits))) : Number(existing.audit_credits || 0);
  const nextDefense =
    defenseAccess !== undefined ? (defenseAccess ? 1 : 0) : existing.defense_access ? 1 : 0;
  const nextSuspended =
    isSuspended !== undefined ? (isSuspended ? 1 : 0) : existing.is_suspended ? 1 : 0;
  const nextPlan =
    activePlan !== undefined ? (activePlan ? String(activePlan).slice(0, 64) : null) : existing.active_plan;

  let nextExpiresAt = existing.plan_expires_at;
  if (clearExpiry) {
    nextExpiresAt = null;
  } else if (durationDays !== undefined && Number(durationDays) > 0) {
    nextExpiresAt = new Date(Date.now() + Number(durationDays) * 24 * 60 * 60 * 1000);
  }

  // Nomor Pengguna (NP) bersifat permanen demi jejak audit hukum & transaksi — tidak boleh ditukar setelah terbit.
  let nextUserCode = existing.user_code;
  if (!nextUserCode) {
    nextUserCode = await generateUniqueUserCode();
  }

  await query(
    `UPDATE users
     SET scan_credits = ?, audit_credits = ?, defense_access = ?,
         active_plan = ?, plan_expires_at = ?, is_suspended = ?, user_code = ?
     WHERE id = ?`,
    [
      nextScan,
      nextAudit,
      nextDefense,
      nextPlan,
      nextExpiresAt,
      nextSuspended,
      nextUserCode,
      targetUserId,
    ]
  );

  emitUserCreditsUpdated(targetUserId, {
    scanCredits: nextScan,
    auditCredits: nextAudit,
    defenseAccess: Boolean(nextDefense),
    activePlan: nextPlan,
    planExpiresAt: nextExpiresAt,
    isSuspended: Boolean(nextSuspended),
    userCode: nextUserCode,
    reason: 'Admin memperbarui kuota/status akun Anda.',
  });

  await recordAuditLog({
    userId: req.user.id,
    action: 'ADMIN_USER_CREDITS_UPDATED',
    details: {
      targetUserId,
      userCode: nextUserCode,
      scanCredits: nextScan,
      auditCredits: nextAudit,
      defenseAccess: Boolean(nextDefense),
      isSuspended: Boolean(nextSuspended),
    },
    ipAddress: req.ip,
  });

  const [updated] = await query(
    `SELECT id, name, user_code, email, is_suspended, scan_credits, audit_credits,
            defense_access, active_plan, plan_expires_at
     FROM users WHERE id = ? LIMIT 1`,
    [targetUserId]
  );

  res.json({
    success: true,
    message: `Pengaturan pengguna NP ${updated.user_code} (${updated.name}) berhasil diperbarui.`,
    user: updated,
  });
});

/**
 * POST /api/admin/users/:id/manual-payment
 * Dipakai Admin saat dana user SUDAH masuk ke rekening/QRIS tapi belum tercatat otomatis oleh sistem.
 * - Membuat No. Registrasi Pembayaran resmi (#BSW-...) bertatus PAID (`manual_admin`)
 * - Menambah kuota scan/audit/defense & masa aktif user
 * - Mengirim notifikasi real-time & pesan sistem di chat member!
 */
export const adminManualActivatePayment = asyncHandler(async (req, res) => {
  const targetUserId = Number(req.params.id);
  const {
    planId = 'custom',
    scanCredits = 0,
    auditCredits = 0,
    unlockDefense = false,
    durationDays = 0,
    amountPaid = 0,
    paymentNote = 'Aktivasi manual Admin (dana terkonfirmasi masuk)',
    sendChatReceipt = true,
  } = req.body || {};

  const rows = await query('SELECT * FROM users WHERE id = ? AND role != "admin" LIMIT 1', [
    targetUserId,
  ]);
  if (!rows.length) {
    throw new AppError('Pengguna tidak ditemukan.', 404, 'USER_NOT_FOUND');
  }

  let userRow = await syncUserPlanExpiration(rows[0]);
  if (!userRow.user_code) {
    const newCode = await generateUniqueUserCode();
    await query('UPDATE users SET user_code = ? WHERE id = ?', [newCode, userRow.id]);
    userRow.user_code = newCode;
  }

  let addScan = Math.max(0, Math.round(Number(scanCredits || 0)));
  let addAudit = Math.max(0, Math.round(Number(auditCredits || 0)));
  let grantDefense = Boolean(unlockDefense);
  let addDays = Math.max(0, Math.round(Number(durationDays || 0)));
  let finalAmount = Math.max(0, Math.round(Number(amountPaid || 0)));
  let planNameLabel = 'Topup / Aktivasi Manual Admin';
  let finalPlanId = 'manual_custom';

  if (planId && planId !== 'custom') {
    const plan = await getEffectivePlanById(planId);
    if (!plan) {
      throw new AppError('Paket yang dipilih tidak valid.', 400, 'INVALID_PLAN');
    }
    finalPlanId = plan.id;
    planNameLabel = plan.name;
    addScan = Number(plan.scanCredits || 0);
    addAudit = Number(plan.auditCredits || 0);
    grantDefense = Boolean(plan.unlockDefense);
    addDays = Number(plan.durationDays || 0);
    if (!amountPaid) {
      finalAmount = Number(plan.price || 0);
    }
  } else {
    if (addScan === 0 && addAudit === 0 && !grantDefense && addDays === 0) {
      throw new AppError(
        'Masukkan minimal 1 kuota Scan, Audit SAST, Akses Defense, atau pilih Paket.',
        400,
        'VALIDATION_ERROR'
      );
    }
  }

  const nextScan = Number(userRow.scan_credits || 0) + addScan;
  const nextAudit = Number(userRow.audit_credits || 0) + addAudit;
  const nextDefense = userRow.defense_access || grantDefense ? 1 : 0;
  const nextActivePlan = finalPlanId !== 'manual_custom' ? finalPlanId : userRow.active_plan;

  let nextExpiresAt = userRow.plan_expires_at ? new Date(userRow.plan_expires_at) : null;
  if (addDays > 0) {
    const baseMs =
      nextExpiresAt && nextExpiresAt.getTime() > Date.now() ? nextExpiresAt.getTime() : Date.now();
    nextExpiresAt = new Date(baseMs + addDays * 24 * 60 * 60 * 1000);
  }

  await query(
    `UPDATE users
     SET scan_credits = ?, audit_credits = ?, defense_access = ?,
         active_plan = ?, plan_expires_at = ?, scan_quota_daily = GREATEST(scan_quota_daily, 30)
     WHERE id = ?`,
    [nextScan, nextAudit, nextDefense, nextActivePlan, nextExpiresAt, userRow.id]
  );

  const orderCode = generateOrderCode();
  const cleanNote = String(paymentNote || 'Aktivasi manual Admin').trim().slice(0, 240);

  const ins = await query(
    `INSERT INTO payment_orders
      (order_code, user_id, plan_id, plan_name, base_amount, unique_code, total_amount,
       payment_method, status, payer_note, admin_note, approved_by, paid_at, expires_at)
     VALUES (?, ?, ?, ?, ?, 0, ?, 'manual_admin', 'paid', ?, ?, ?, NOW(), NOW())`,
    [orderCode, userRow.id, finalPlanId, planNameLabel, finalAmount, finalAmount, cleanNote, cleanNote, req.user.id]
  );

  const [createdOrder] = await query('SELECT * FROM payment_orders WHERE id = ? LIMIT 1', [
    ins.insertId,
  ]);

  emitUserCreditsUpdated(userRow.id, {
    scanCredits: nextScan,
    auditCredits: nextAudit,
    defenseAccess: Boolean(nextDefense),
    activePlan: nextActivePlan,
    planExpiresAt: nextExpiresAt,
    orderCode,
    reason: `Admin mengaktifkan ${planNameLabel} (No. Reg: #${orderCode}).`,
  });

  emitAdminBillingNotification({
    type: 'manual_activation',
    orderCode,
    userId: userRow.id,
    userCode: userRow.user_code,
  });

  if (sendChatReceipt) {
    await saveAndBroadcastSupportMessage({
      roomUserId: userRow.id,
      senderId: req.user.id,
      senderRole: 'system',
      senderName: 'Sistem Pembayaran BugScoutWeb',
      message: `✅ Pembayaran Anda telah dikonfirmasi dan diaktifkan oleh Admin!\n• Nomor Pengguna (NP): ${userRow.user_code}\n• No. Reg Pembayaran: #${orderCode}\n• Paket / Kuota: ${planNameLabel} (+${addScan} Scan, +${addAudit} Audit${
        grantDefense ? ', +Penanganan Celah' : ''
      })\n• Catatan: ${cleanNote}`,
      relatedOrderCode: orderCode,
    }).catch(() => {});
  }

  await recordAuditLog({
    userId: req.user.id,
    action: 'ADMIN_MANUAL_PAYMENT_ACTIVATED',
    details: {
      targetUserId: userRow.id,
      userCode: userRow.user_code,
      orderCode,
      planId: finalPlanId,
      addScan,
      addAudit,
      finalAmount,
    },
    ipAddress: req.ip,
  });

  res.status(201).json({
    success: true,
    message: `Berhasil! Kuota NP ${userRow.user_code} (${userRow.name}) aktif dengan No. Reg #${orderCode}.`,
    order: createdOrder,
  });
});

export const adminGetUserChatThread = asyncHandler(async (req, res) => {
  const roomUserId = Number(req.params.userId);
  cancelPendingAiTimer(roomUserId);

  const userRows = await query(
    `SELECT id, user_code, name, email, avatar_url, is_suspended,
            scan_credits, audit_credits, defense_access, active_plan, plan_expires_at, created_at
     FROM users WHERE id = ? AND role != 'admin' LIMIT 1`,
    [roomUserId]
  );
  if (!userRows.length) {
    throw new AppError('Pengguna tidak ditemukan.', 404, 'USER_NOT_FOUND');
  }

  await query(
    `UPDATE support_messages SET is_read_by_admin = 1
     WHERE room_user_id = ? AND sender_role = 'user' AND is_read_by_admin = 0`,
    [roomUserId]
  );

  const [messages, orders, threadRows, chatAiGlobalEnabled] = await Promise.all([
    query(
      `SELECT id, room_user_id, sender_id, sender_role, sender_name, message,
              attachment_image, related_order_code, is_read_by_admin, is_read_by_user, created_at
       FROM support_messages
       WHERE room_user_id = ?
       ORDER BY id ASC
       LIMIT 150`,
      [roomUserId]
    ),
    query(
      `SELECT id, order_code, plan_name, total_amount, status, payment_method, paid_at, created_at
       FROM payment_orders
       WHERE user_id = ?
       ORDER BY id DESC
       LIMIT 10`,
      [roomUserId]
    ),
    query(`SELECT ai_paused, last_admin_reply_at FROM support_threads WHERE user_id = ? LIMIT 1`, [
      roomUserId,
    ]),
    isChatAiGloballyEnabled(),
  ]);

  const counts = await getSupportUnreadCountsForAdmin().catch(() => null);
  const io = getIo();
  if (io && counts) {
    io.to('admins').emit('chat:unread_update', counts);
  }

  res.json({
    success: true,
    user: {
      ...userRows[0],
      defense_access: Boolean(userRows[0].defense_access),
      is_suspended: Boolean(userRows[0].is_suspended),
      is_online: isUserOnline(roomUserId),
    },
    orders,
    aiPaused: Boolean(threadRows?.[0]?.ai_paused),
    lastAdminReplyAt: threadRows?.[0]?.last_admin_reply_at || null,
    chatAiGlobalEnabled,
    messages,
  });
});

export const adminPostChatMessage = asyncHandler(async (req, res) => {
  const roomUserId = Number(req.params.userId);
  const { message = '', attachmentImage = null, relatedOrderCode = null } = req.body || {};

  if (!String(message).trim() && !attachmentImage) {
    throw new AppError('Pesan tidak boleh kosong.', 400, 'EMPTY_MESSAGE');
  }

  const saved = await saveAndBroadcastSupportMessage({
    roomUserId,
    senderId: req.user.id,
    senderRole: 'admin',
    senderName: req.user.name || 'Admin BugScoutWeb',
    message,
    attachmentImage,
    relatedOrderCode,
  });

  res.status(201).json({
    success: true,
    message: saved,
  });
});

export const adminToggleThreadAiMode = asyncHandler(async (req, res) => {
  const roomUserId = Number(req.params.userId);
  const { aiPaused } = req.body || {};
  const nextPaused = Boolean(aiPaused) ? 1 : 0;

  if (nextPaused) {
    cancelPendingAiTimer(roomUserId);
  }

  await query(
    `INSERT INTO support_threads (user_id, ai_paused)
     VALUES (?, ?)
     ON DUPLICATE KEY UPDATE ai_paused = VALUES(ai_paused)`,
    [roomUserId, nextPaused]
  );

  const io = getIo();
  if (io) {
    io.to('admins').emit('chat:thread_updated', {
      userId: roomUserId,
      aiPaused: Boolean(nextPaused),
    });
    io.to(`user:${roomUserId}`).emit('chat:thread_updated', {
      userId: roomUserId,
      aiPaused: Boolean(nextPaused),
    });
  }

  res.json({
    success: true,
    aiPaused: Boolean(nextPaused),
    message: nextPaused
      ? 'Agen AI dijeda untuk chat ini — Admin mengambil alih penuh.'
      : 'Agen AI kembali siaga membantu jika Admin offline / belum aktif.',
  });
});

export const adminToggleGlobalChatAi = asyncHandler(async (req, res) => {
  const { enabled } = req.body || {};
  const nextEnabled = Boolean(enabled);
  await setChatAiGloballyEnabled(nextEnabled);
  res.json({
    success: true,
    chatAiGlobalEnabled: nextEnabled,
    message: nextEnabled
      ? 'Agen AI Chat diaktifkan (hanya membantu menjawab saat Admin offline / belum mengambil alih).'
      : 'Agen AI Chat dinonaktifkan secara global (semua chat dijawab Admin).',
  });
});

// ================= LAPORAN BUG / ERROR SISTEM (MEMBER -> ADMIN) =================

export const listMyBugReports = asyncHandler(async (req, res) => {
  const rows = await query(
    `SELECT id, report_code, category, title, page_url, description, screenshot_data,
            status, admin_reply, resolved_at, created_at, updated_at
     FROM bug_reports
     WHERE user_id = ?
     ORDER BY id DESC
     LIMIT 30`,
    [req.user.id]
  );
  res.json({
    success: true,
    reports: rows,
  });
});

export const createMyBugReport = asyncHandler(async (req, res) => {
  const { category = 'error_sistem', title, pageUrl = '', description, screenshotData = null } =
    req.body || {};

  const cleanTitle = String(title || '').trim().slice(0, 175);
  const cleanDesc = String(description || '').trim().slice(0, 4000);
  if (cleanTitle.length < 4 || cleanDesc.length < 10) {
    throw new AppError(
      'Judul laporan (min 4 karakter) dan deskripsi kendala/error (min 10 karakter) wajib diisi.',
      400,
      'VALIDATION_ERROR'
    );
  }

  let cleanImg = null;
  if (screenshotData) {
    const str = String(screenshotData).trim();
    if (!/^data:image\/(?:png|jpeg|jpg|webp);base64,/i.test(str) || str.length > 1600000) {
      throw new AppError('Format screenshot harus PNG/JPG/WEBP maksimal 1MB.', 400, 'INVALID_IMAGE');
    }
    cleanImg = str;
  }

  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  const reportCode = `BUG-${y}${m}${d}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;

  const ins = await query(
    `INSERT INTO bug_reports
      (report_code, user_id, category, title, page_url, description, screenshot_data, status)
     VALUES (?, ?, ?, ?, ?, ?, ?, 'open')`,
    [
      reportCode,
      req.user.id,
      String(category || 'error_sistem').slice(0, 60),
      cleanTitle,
      String(pageUrl || '').trim().slice(0, 250) || null,
      cleanDesc,
      cleanImg,
    ]
  );

  const [created] = await query('SELECT * FROM bug_reports WHERE id = ? LIMIT 1', [ins.insertId]);

  const io = getIo();
  const counts = await getSupportUnreadCountsForAdmin().catch(() => null);
  if (io && counts) {
    io.to('admins').emit('chat:unread_update', counts);
  }
  emitAdminBillingNotification({
    type: 'bug_report',
    reportCode,
    userId: req.user.id,
    userCode: req.user.user_code || null,
  });

  if (env.telegram.botToken && env.telegram.defaultChatId) {
    fetch(`https://api.telegram.org/bot${env.telegram.botToken}/sendMessage`, {
      method: 'POST',
      signal: AbortSignal.timeout(4000),
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: env.telegram.defaultChatId,
        text: `🐞 *Laporan Bug Baru Masuk!*\nKode: \`${reportCode}\`\nPelapor: ${req.user.name} (NP: ${
          req.user.user_code || '-'
        })\nKategori: ${category}\nJudul: *${cleanTitle}*\nHalaman: ${
          pageUrl || '-'
        }\n\nBuka BugScoutWeb → Pengguna & Live Chat → Tab Laporan Bug.`,
        parse_mode: 'Markdown',
      }),
    }).catch(() => {});
  }

  await recordAuditLog({
    userId: req.user.id,
    action: 'BUG_REPORT_SUBMITTED',
    details: { reportCode, category, title: cleanTitle },
    ipAddress: req.ip,
  });

  res.status(201).json({
    success: true,
    message: `Laporan bug #${reportCode} berhasil dikirim dan masuk ke panel Admin!`,
    report: created,
  });
});

export const adminUpdateBugReport = asyncHandler(async (req, res) => {
  const reportId = Number(req.params.id);
  const { status, adminReply = '' } = req.body || {};

  const allowedStatus = ['open', 'in_progress', 'resolved', 'rejected'];
  if (!allowedStatus.includes(status)) {
    throw new AppError('Status laporan tidak valid.', 400, 'INVALID_STATUS');
  }

  const rows = await query('SELECT * FROM bug_reports WHERE id = ? LIMIT 1', [reportId]);
  if (!rows.length) {
    throw new AppError('Laporan bug tidak ditemukan.', 404, 'REPORT_NOT_FOUND');
  }
  const existing = rows[0];

  await query(
    `UPDATE bug_reports
     SET status = ?,
         admin_reply = ?,
         resolved_by = CASE WHEN ? IN ('resolved', 'rejected') THEN ? ELSE resolved_by END,
         resolved_at = CASE WHEN ? IN ('resolved', 'rejected') THEN NOW() ELSE NULL END
     WHERE id = ?`,
    [
      status,
      String(adminReply || '').trim().slice(0, 490) || null,
      status,
      req.user.id,
      status,
      reportId,
    ]
  );

  const [updated] = await query('SELECT * FROM bug_reports WHERE id = ? LIMIT 1', [reportId]);
  const io = getIo();
  const counts = await getSupportUnreadCountsForAdmin().catch(() => null);
  if (io) {
    io.to(`user:${existing.user_id}`).emit('bug_report:updated', updated);
    if (counts) io.to('admins').emit('chat:unread_update', counts);
  }

  res.json({
    success: true,
    message: `Laporan #${existing.report_code} diperbarui menjadi "${status.toUpperCase()}".`,
    report: updated,
  });
});

// ================= BUKTI HUKUM PERSETUJUAN S&K PENGGUNA (ADMIN AUDIT) =================

async function fetchUserTermsProofData(targetUserId) {
  const userRows = await query(
    `SELECT id, name, user_code, email, role, is_suspended, google_sub,
            terms_accepted_at, terms_version, terms_accepted_ip, terms_user_agent, created_at
     FROM users
     WHERE id = ? AND role != 'admin'
     LIMIT 1`,
    [Number(targetUserId)]
  );
  if (!userRows.length) {
    throw new AppError('Pengguna tidak ditemukan.', 404, 'USER_NOT_FOUND');
  }
  const user = {
    ...userRows[0],
    is_suspended: Boolean(userRows[0].is_suspended),
    has_google_sub: Boolean(userRows[0].google_sub),
  };
  delete user.google_sub;

  const [auditRows, scanRows] = await Promise.all([
    query(
      `SELECT id, action, details_json, ip_address, created_at
       FROM audit_logs
       WHERE user_id = ? AND action = 'TERMS_PRIVACY_ACCEPTED'
       ORDER BY id DESC
       LIMIT 1`,
      [user.id]
    ),
    query(
      `SELECT sj.id, t.domain_url, sj.scan_mode, sj.status, sj.created_at
       FROM scan_jobs sj
       INNER JOIN targets t ON t.id = sj.target_id
       WHERE t.user_id = ?
       ORDER BY sj.id DESC
       LIMIT 20`,
      [user.id]
    ).catch(() => []),
  ]);

  const auditLog = auditRows[0] || null;
  const acceptedIso = user.terms_accepted_at
    ? new Date(user.terms_accepted_at).toISOString()
    : 'NOT_ACCEPTED';
  const proofHash = crypto
    .createHash('sha256')
    .update(
      `${user.id}|${user.user_code || ''}|${user.email}|${user.terms_version || ''}|${acceptedIso}|${
        user.terms_accepted_ip || ''
      }`
    )
    .digest('hex')
    .toUpperCase();

  return {
    user,
    auditLog,
    recentScans: scanRows,
    proofHash,
  };
}

export const adminGetUserTermsProof = asyncHandler(async (req, res) => {
  const data = await fetchUserTermsProofData(req.params.id);
  res.json({
    success: true,
    ...data,
  });
});

export const adminDownloadUserTermsProofPdf = asyncHandler(async (req, res) => {
  const data = await fetchUserTermsProofData(req.params.id);
  const pdfBuffer = await generateTermsProofPdfBuffer(data);
  const fileCode = data.user.user_code || data.user.id;
  const filename = `BugScoutWeb-Bukti-Persetujuan-NP-${fileCode}.pdf`;

  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  res.send(pdfBuffer);
});
