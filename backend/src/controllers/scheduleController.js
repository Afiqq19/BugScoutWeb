import { query } from '../config/database.js';
import { AppError, asyncHandler } from '../middleware/errorHandler.js';
import { recordAuditLog } from '../services/auditService.js';

export const listSchedules = asyncHandler(async (req, res) => {
  const schedules = await query(
    `SELECT ss.*, t.domain_url, t.normalized_host, t.is_verified, t.verified_until
     FROM scan_schedules ss
     INNER JOIN targets t ON t.id = ss.target_id
     WHERE t.user_id = ?
     ORDER BY ss.created_at DESC`,
    [req.user.id]
  );

  res.json({
    success: true,
    schedules: schedules.map((s) => ({
      ...s,
      is_active: Boolean(s.is_active),
      is_verified: Boolean(s.is_verified),
    })),
  });
});

export const createSchedule = asyncHandler(async (req, res) => {
  const {
    targetId,
    scanMode = 'quick',
    frequency = 'weekly',
    notifyChannel = 'email',
  } = req.body || {};

  if (!targetId) {
    throw new AppError('targetId wajib diisi.', 400, 'VALIDATION_ERROR');
  }
  if (!['daily', 'weekly'].includes(frequency)) {
    throw new AppError('Frekuensi jadwal harus daily atau weekly.', 400, 'INVALID_FREQUENCY');
  }
  if (!['email', 'telegram'].includes(notifyChannel)) {
    throw new AppError('Kanal notifikasi harus email atau telegram.', 400, 'INVALID_CHANNEL');
  }
  if (!['quick', 'deep'].includes(scanMode)) {
    throw new AppError('Mode scan harus quick atau deep.', 400, 'INVALID_SCAN_MODE');
  }

  const targets = await query(
    'SELECT id, domain_url FROM targets WHERE id = ? AND user_id = ? LIMIT 1',
    [Number(targetId), req.user.id]
  );
  if (!targets.length) {
    throw new AppError('Target domain tidak ditemukan.', 404, 'TARGET_NOT_FOUND');
  }

  const insert = await query(
    `INSERT INTO scan_schedules (target_id, scan_mode, frequency, notify_channel, is_active)
     VALUES (?, ?, ?, ?, 1)`,
    [Number(targetId), scanMode, frequency, notifyChannel]
  );

  await recordAuditLog({
    userId: req.user.id,
    action: 'SCHEDULE_CREATED',
    targetId: Number(targetId),
    details: { frequency, scanMode, notifyChannel },
    ipAddress: req.ip,
  });

  res.status(201).json({
    success: true,
    schedule: {
      id: insert.insertId,
      target_id: Number(targetId),
      domain_url: targets[0].domain_url,
      scan_mode: scanMode,
      frequency,
      notify_channel: notifyChannel,
      is_active: true,
    },
  });
});

export const updateSchedule = asyncHandler(async (req, res) => {
  const { isActive, frequency, notifyChannel, scanMode } = req.body || {};

  const existing = await query(
    `SELECT ss.*
     FROM scan_schedules ss
     INNER JOIN targets t ON t.id = ss.target_id
     WHERE ss.id = ? AND t.user_id = ? LIMIT 1`,
    [Number(req.params.id), req.user.id]
  );

  if (!existing.length) {
    throw new AppError('Jadwal tidak ditemukan.', 404, 'SCHEDULE_NOT_FOUND');
  }

  const current = existing[0];
  const nextActive = isActive !== undefined ? (isActive ? 1 : 0) : current.is_active;
  const nextFreq = frequency || current.frequency;
  const nextChannel = notifyChannel || current.notify_channel;
  const nextMode = scanMode || current.scan_mode;

  await query(
    `UPDATE scan_schedules
     SET is_active = ?, frequency = ?, notify_channel = ?, scan_mode = ?
     WHERE id = ?`,
    [nextActive, nextFreq, nextChannel, nextMode, current.id]
  );

  res.json({
    success: true,
    schedule: {
      ...current,
      is_active: Boolean(nextActive),
      frequency: nextFreq,
      notify_channel: nextChannel,
      scan_mode: nextMode,
    },
  });
});

export const deleteSchedule = asyncHandler(async (req, res) => {
  const existing = await query(
    `SELECT ss.id, ss.target_id
     FROM scan_schedules ss
     INNER JOIN targets t ON t.id = ss.target_id
     WHERE ss.id = ? AND t.user_id = ? LIMIT 1`,
    [Number(req.params.id), req.user.id]
  );
  if (!existing.length) {
    throw new AppError('Jadwal tidak ditemukan.', 404, 'SCHEDULE_NOT_FOUND');
  }

  await query('DELETE FROM scan_schedules WHERE id = ?', [existing[0].id]);

  await recordAuditLog({
    userId: req.user.id,
    action: 'SCHEDULE_DELETED',
    targetId: existing[0].target_id,
    ipAddress: req.ip,
  });

  res.json({ success: true, message: 'Jadwal scan berhasil dihapus.' });
});
