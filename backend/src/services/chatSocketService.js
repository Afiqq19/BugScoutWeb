import { Server } from 'socket.io';
import jwt from 'jsonwebtoken';
import { query } from '../config/database.js';
import { env } from '../config/env.js';
import { getAppSetting, setAppSetting } from './billingService.js';
import { generateSupportAiReply } from './chatAiAgentService.js';

let ioInstance = null;
const onlineAdminSockets = new Map(); // socketId -> { adminId, activeRoomUserId: number|null }
const onlineUserSockets = new Map(); // userId -> Set<socketId>
const pendingAiTimers = new Map(); // roomUserId -> NodeJS.Timeout

export function getIo() {
  return ioInstance;
}

export function isAdminOnline() {
  return onlineAdminSockets.size > 0;
}

export function isAdminViewingRoom(roomUserId) {
  const targetId = Number(roomUserId);
  for (const state of onlineAdminSockets.values()) {
    if (Number(state.activeRoomUserId) === targetId) {
      return true;
    }
  }
  return false;
}

export function isUserOnline(userId) {
  const set = onlineUserSockets.get(Number(userId));
  return Boolean(set && set.size > 0);
}

export function cancelPendingAiTimer(roomUserId) {
  const key = Number(roomUserId);
  const t = pendingAiTimers.get(key);
  if (t) {
    clearTimeout(t);
    pendingAiTimers.delete(key);
  }
}

export async function isChatAiGloballyEnabled() {
  const raw = await getAppSetting('chat_ai_enabled', '1');
  return String(raw) !== '0';
}

export async function setChatAiGloballyEnabled(enabled) {
  await setAppSetting('chat_ai_enabled', enabled ? '1' : '0');
  if (ioInstance) {
    ioInstance.emit('chat:presence', {
      adminOnline: isAdminOnline(),
      chatAiGlobalEnabled: Boolean(enabled),
    });
  }
}

export function emitAdminBillingNotification(payload = {}) {
  if (!ioInstance) return;
  ioInstance.to('admins').emit('billing:notification', {
    ...payload,
    timestamp: new Date().toISOString(),
  });
}

export function emitUserCreditsUpdated(userId, creditsPayload = {}) {
  if (!ioInstance) return;
  ioInstance.to(`user:${Number(userId)}`).emit('user:credits_updated', {
    ...creditsPayload,
    timestamp: new Date().toISOString(),
  });
}

async function broadcastPresence() {
  if (!ioInstance) return;
  const globalAi = await isChatAiGloballyEnabled().catch(() => true);
  ioInstance.emit('chat:presence', {
    adminOnline: isAdminOnline(),
    chatAiGlobalEnabled: globalAi,
  });
}

export async function getSupportUnreadCountsForAdmin() {
  const [rows, pendingRows, bugRows] = await Promise.all([
    query(
      `SELECT COUNT(*) AS msgCount, COUNT(DISTINCT room_user_id) AS roomCount
       FROM support_messages
       WHERE sender_role = 'user' AND is_read_by_admin = 0`
    ),
    query(
      `SELECT COUNT(*) AS pendingCount
       FROM payment_orders
       WHERE status = 'waiting_verification'`
    ),
    query(
      `SELECT COUNT(*) AS bugCount
       FROM bug_reports
       WHERE status IN ('open', 'in_progress')`
    ).catch(() => [{ bugCount: 0 }]),
  ]);
  return {
    unreadChatMessages: Number(rows?.[0]?.msgCount || 0),
    unreadChatRooms: Number(rows?.[0]?.roomCount || 0),
    pendingPaymentsCount: Number(pendingRows?.[0]?.pendingCount || 0),
    openBugReportsCount: Number(bugRows?.[0]?.bugCount || 0),
  };
}

async function shouldTriggerAiForRoom(roomUserId) {
  const globalEnabled = await isChatAiGloballyEnabled();
  if (!globalEnabled) {
    return { allow: false, reason: 'global_disabled' };
  }

  if (isAdminViewingRoom(roomUserId)) {
    return { allow: false, reason: 'admin_viewing_room' };
  }

  const threadRows = await query(
    `SELECT ai_paused, last_admin_reply_at
     FROM support_threads
     WHERE user_id = ?
     LIMIT 1`,
    [Number(roomUserId)]
  );

  if (threadRows.length) {
    const t = threadRows[0];
    if (Boolean(t.ai_paused)) {
      return { allow: false, reason: 'ai_paused_for_user' };
    }
    if (t.last_admin_reply_at) {
      const diffMs = Date.now() - new Date(t.last_admin_reply_at).getTime();
      // Jika admin baru membalas dalam 10 menit terakhir, jangan biarkan AI menyela
      if (Number.isFinite(diffMs) && diffMs >= 0 && diffMs < 10 * 60 * 1000) {
        return { allow: false, reason: 'admin_recently_replied' };
      }
    }
  }

  return { allow: true, reason: 'ai_standby' };
}

/**
 * Simpan & kirim pesan chat secara real-time + atur balasan Agen AI saat Admin offline/belum aktif.
 */
export async function saveAndBroadcastSupportMessage({
  roomUserId,
  senderId = null,
  senderRole,
  senderName,
  message = '',
  attachmentImage = null,
  relatedOrderCode = null,
}) {
  const targetUserId = Number(roomUserId);
  const cleanMsg = String(message || '').trim().slice(0, 4000);
  const cleanImg =
    attachmentImage &&
    /^data:image\/(?:png|jpeg|jpg|webp);base64,/i.test(String(attachmentImage)) &&
    String(attachmentImage).length <= 1600000
      ? String(attachmentImage)
      : null;
  const cleanOrderCode = relatedOrderCode ? String(relatedOrderCode).trim().slice(0, 48) : null;

  if (!cleanMsg && !cleanImg) {
    throw new Error('Pesan atau lampiran gambar wajib diisi.');
  }

  const isFromUser = senderRole === 'user';
  const isFromAdmin = senderRole === 'admin';
  const adminCurrentlyInRoom = isAdminViewingRoom(targetUserId);
  const userCurrentlyOnline = isUserOnline(targetUserId);

  const ins = await query(
    `INSERT INTO support_messages
      (room_user_id, sender_id, sender_role, sender_name, message, attachment_image, related_order_code, is_read_by_admin, is_read_by_user)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      targetUserId,
      senderId,
      senderRole,
      String(senderName || 'Pengguna').slice(0, 120),
      cleanMsg || null,
      cleanImg,
      cleanOrderCode,
      isFromUser ? (adminCurrentlyInRoom ? 1 : 0) : 1,
      isFromUser ? 1 : userCurrentlyOnline ? 1 : 0,
    ]
  );

  // Perbarui metadata thread (Admin membalas -> AI otomatis mundur/pause untuk room ini!)
  if (isFromAdmin) {
    cancelPendingAiTimer(targetUserId);
    await query(
      `INSERT INTO support_threads (user_id, ai_paused, last_admin_reply_at, last_message_at)
       VALUES (?, 1, NOW(), NOW())
       ON DUPLICATE KEY UPDATE
         ai_paused = 1,
         last_admin_reply_at = NOW(),
         last_message_at = NOW()`,
      [targetUserId]
    );
  } else {
    await query(
      `INSERT INTO support_threads (user_id, ai_paused, last_message_at)
       VALUES (?, 0, NOW())
       ON DUPLICATE KEY UPDATE
         last_message_at = NOW()`,
      [targetUserId]
    );
  }

  const [savedRow] = await query(
    `SELECT id, room_user_id, sender_id, sender_role, sender_name, message,
            attachment_image, related_order_code, is_read_by_admin, is_read_by_user, created_at
     FROM support_messages WHERE id = ? LIMIT 1`,
    [ins.insertId]
  );

  if (ioInstance && savedRow) {
    ioInstance.to(`user:${targetUserId}`).emit('chat:message', savedRow);
    ioInstance.to('admins').emit('chat:message', savedRow);

    if (isFromAdmin) {
      ioInstance.to('admins').emit('chat:thread_updated', {
        userId: targetUserId,
        aiPaused: true,
        lastAdminReplyAt: new Date().toISOString(),
      });
    }

    const counts = await getSupportUnreadCountsForAdmin().catch(() => null);
    if (counts) {
      ioInstance.to('admins').emit('chat:unread_update', counts);
    }
  }

  // Jika pesan berasal dari User -> cek apakah Agen AI perlu bantu menjawab
  if (isFromUser) {
    const decision = await shouldTriggerAiForRoom(targetUserId);
    if (decision.allow) {
      cancelPendingAiTimer(targetUserId);
      const waitMs = isAdminOnline() ? 4500 : 1200;

      const timer = setTimeout(async () => {
        pendingAiTimers.delete(targetUserId);
        try {
          const recheck = await shouldTriggerAiForRoom(targetUserId);
          if (!recheck.allow) return;

          if (ioInstance) {
            ioInstance.to(`user:${targetUserId}`).emit('chat:typing', {
              roomUserId: targetUserId,
              senderRole: 'ai',
              senderName: 'Agen AI BugScout',
              isTyping: true,
            });
          }

          const aiText = await generateSupportAiReply({
            userId: targetUserId,
            userMessage: cleanMsg,
            attachmentImage: cleanImg,
            relatedOrderCode: cleanOrderCode,
          });

          if (ioInstance) {
            ioInstance.to(`user:${targetUserId}`).emit('chat:typing', {
              roomUserId: targetUserId,
              senderRole: 'ai',
              isTyping: false,
            });
          }

          // Cek sekali lagi sebelum kirim agar tidak tabrakan jika Admin barusan membalas selama AI berpikir
          const finalCheck = await shouldTriggerAiForRoom(targetUserId);
          if (!finalCheck.allow) return;

          await saveAndBroadcastSupportMessage({
            roomUserId: targetUserId,
            senderId: null,
            senderRole: 'ai',
            senderName: 'Agen AI BugScout',
            message: aiText,
            relatedOrderCode: cleanOrderCode,
          });
        } catch {
          if (ioInstance) {
            ioInstance.to(`user:${targetUserId}`).emit('chat:typing', {
              roomUserId: targetUserId,
              senderRole: 'ai',
              isTyping: false,
            });
          }
        }
      }, waitMs);

      pendingAiTimers.set(targetUserId, timer);
    }
  }

  return savedRow;
}

export function initSocketServer(httpServer) {
  const allowedOrigins = [
    ...String(env.frontendUrl || '')
      .split(',')
      .map((s) => s.trim().replace(/\/$/, ''))
      .filter(Boolean),
    'https://bugscout.xie.my.id',
    'http://192.168.1.100:5001',
    'http://localhost:5173',
    'http://localhost:5001',
  ];

  const io = new Server(httpServer, {
    path: '/socket.io',
    cors: {
      origin(origin, callback) {
        if (!origin) return callback(null, true);
        if (allowedOrigins.includes(origin.replace(/\/$/, ''))) return callback(null, true);
        return callback(null, false);
      },
      credentials: true,
    },
    maxHttpBufferSize: 2 * 1024 * 1024, // 2MB untuk gambar bukti transfer terkompresi
  });

  io.use(async (socket, next) => {
    try {
      const rawToken =
        socket.handshake.auth?.token ||
        (socket.handshake.headers?.authorization || '').replace(/^Bearer\s+/i, '').trim();
      if (!rawToken) {
        return next(new Error('Token autentikasi Socket.IO diperlukan.'));
      }
      const decoded = jwt.verify(rawToken, env.jwt.secret);
      const users = await query(
        `SELECT id, name, email, role, user_code, is_suspended
         FROM users WHERE id = ? LIMIT 1`,
        [decoded.sub]
      );
      if (!users.length) return next(new Error('Pengguna tidak ditemukan.'));
      if (users[0].role !== 'admin' && Boolean(users[0].is_suspended)) {
        return next(new Error('Akun dinonaktifkan sementara oleh Admin.'));
      }
      socket.user = users[0];
      return next();
    } catch {
      return next(new Error('Autentikasi Socket.IO tidak valid.'));
    }
  });

  io.on('connection', async (socket) => {
    const user = socket.user;
    const isAdmin = user.role === 'admin';

    if (isAdmin) {
      socket.join('admins');
      onlineAdminSockets.set(socket.id, { adminId: user.id, activeRoomUserId: null });
    } else {
      socket.join(`user:${user.id}`);
      if (!onlineUserSockets.has(user.id)) {
        onlineUserSockets.set(user.id, new Set());
      }
      onlineUserSockets.get(user.id).add(socket.id);
    }

    await broadcastPresence();

    socket.on('chat:join_room', async ({ roomUserId } = {}) => {
      if (!isAdmin) return;
      const targetId = roomUserId ? Number(roomUserId) : null;
      const state = onlineAdminSockets.get(socket.id);
      if (state) {
        state.activeRoomUserId = targetId;
      }
      if (targetId) {
        cancelPendingAiTimer(targetId);
        await query(
          `UPDATE support_messages SET is_read_by_admin = 1
           WHERE room_user_id = ? AND sender_role = 'user' AND is_read_by_admin = 0`,
          [targetId]
        ).catch(() => {});
        const counts = await getSupportUnreadCountsForAdmin().catch(() => null);
        if (counts) {
          io.to('admins').emit('chat:unread_update', counts);
        }
      }
    });

    socket.on('chat:typing', ({ roomUserId, isTyping } = {}) => {
      const targetId = isAdmin ? Number(roomUserId || 0) : Number(user.id);
      if (!targetId) return;
      if (isAdmin && isTyping) {
        cancelPendingAiTimer(targetId);
      }
      const payload = {
        roomUserId: targetId,
        senderRole: isAdmin ? 'admin' : 'user',
        senderName: isAdmin ? 'Admin BugScoutWeb' : user.name,
        isTyping: Boolean(isTyping),
      };
      if (isAdmin) {
        io.to(`user:${targetId}`).emit('chat:typing', payload);
      } else {
        io.to('admins').emit('chat:typing', payload);
      }
    });

    socket.on('chat:send', async (payload = {}, ack) => {
      try {
        const targetId = isAdmin ? Number(payload.roomUserId || 0) : Number(user.id);
        if (!targetId) {
          if (typeof ack === 'function') ack({ success: false, message: 'Room user tidak valid.' });
          return;
        }
        const saved = await saveAndBroadcastSupportMessage({
          roomUserId: targetId,
          senderId: user.id,
          senderRole: isAdmin ? 'admin' : 'user',
          senderName: isAdmin ? user.name || 'Admin BugScoutWeb' : user.name,
          message: payload.message || '',
          attachmentImage: payload.attachmentImage || null,
          relatedOrderCode: payload.relatedOrderCode || null,
        });
        if (typeof ack === 'function') ack({ success: true, message: saved });
      } catch (err) {
        if (typeof ack === 'function') ack({ success: false, message: err.message });
      }
    });

    socket.on('disconnect', async () => {
      if (isAdmin) {
        onlineAdminSockets.delete(socket.id);
      } else {
        const set = onlineUserSockets.get(user.id);
        if (set) {
          set.delete(socket.id);
          if (set.size === 0) onlineUserSockets.delete(user.id);
        }
      }
      await broadcastPresence();
    });
  });

  ioInstance = io;
  return io;
}
