import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { query } from '../config/database.js';
import { syncUserPlanExpiration } from '../services/billingService.js';
import { AppError } from './errorHandler.js';

export async function requireAuth(req, res, next) {
  try {
    const authHeader = req.headers.authorization || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : null;

    if (!token) {
      throw new AppError('Token autentikasi diperlukan.', 401, 'UNAUTHORIZED');
    }

    let decoded;
    try {
      decoded = jwt.verify(token, env.jwt.secret);
    } catch {
      throw new AppError('Token autentikasi tidak valid atau telah kedaluwarsa.', 401, 'INVALID_TOKEN');
    }

    const users = await query(
      `SELECT id, name, username, user_code, email, role, is_suspended, scan_quota_daily, telegram_chat_id,
              google_sub, avatar_url, scan_credits, audit_credits, defense_access,
              active_plan, plan_expires_at, terms_accepted_at, terms_version,
              (face_descriptor_encrypted IS NOT NULL) AS face_enrolled,
              face_registered_at, created_at
       FROM users WHERE id = ? LIMIT 1`,
      [decoded.sub]
    );

    if (!users.length) {
      throw new AppError('Pengguna tidak ditemukan.', 401, 'USER_NOT_FOUND');
    }

    if (users[0].role !== 'admin' && Boolean(users[0].is_suspended)) {
      throw new AppError(
        'Akun Anda sedang dinonaktifkan sementara oleh Admin. Silakan hubungi Admin.',
        403,
        'ACCOUNT_SUSPENDED'
      );
    }

    const row = await syncUserPlanExpiration(users[0]);

    req.user = {
      ...row,
      user_code: row.user_code || null,
      is_suspended: Boolean(row.is_suspended),
      face_enrolled: Boolean(row.face_enrolled),
      defense_access:
        row.role === 'admin' ? true : Boolean(row.defense_access),
      scan_credits: Number(row.scan_credits || 0),
      audit_credits: Number(row.audit_credits || 0),
    };
    next();
  } catch (err) {
    next(err);
  }
}

export function requireRole(...roles) {
  return (req, _res, next) => {
    if (!req.user || !roles.includes(req.user.role)) {
      return next(new AppError('Anda tidak memiliki izin untuk aksi ini.', 403, 'FORBIDDEN'));
    }
    return next();
  };
}
