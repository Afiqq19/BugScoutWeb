import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { query } from '../config/database.js';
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
      `SELECT id, name, username, email, role, scan_quota_daily, telegram_chat_id,
              (face_descriptor_encrypted IS NOT NULL) AS face_enrolled,
              face_registered_at, created_at
       FROM users WHERE id = ? LIMIT 1`,
      [decoded.sub]
    );

    if (!users.length) {
      throw new AppError('Pengguna tidak ditemukan.', 401, 'USER_NOT_FOUND');
    }

    req.user = {
      ...users[0],
      face_enrolled: Boolean(users[0].face_enrolled),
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
