import fs from 'node:fs';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { query, checkDatabaseHealth } from '../config/database.js';
import { env } from '../config/env.js';
import { AppError, asyncHandler } from '../middleware/errorHandler.js';
import { getUserDailyQuotaStatus } from '../middleware/quotaMiddleware.js';
import { recordAuditLog } from '../services/auditService.js';
import { getActiveGoogleClientId, syncUserPlanExpiration } from '../services/billingService.js';
import { generateUniqueUserCode } from '../services/userCodeService.js';
import { decryptSecret, encryptSecret } from '../utils/crypto.js';
import {
  LOCKOUT_DURATION_MS,
  MAX_AUTH_ATTEMPTS,
  compareFaceDescriptors,
  normalizeFaceDescriptor,
} from '../utils/faceMath.js';

function signToken(user) {
  return jwt.sign(
    { sub: user.id, email: user.email, role: user.role },
    env.jwt.secret,
    { expiresIn: env.jwt.expiresIn }
  );
}

function getLockoutState(userRecord) {
  const lockedUntil = userRecord?.face_locked_until ? new Date(userRecord.face_locked_until) : null;
  const now = Date.now();
  if (lockedUntil && lockedUntil.getTime() > now) {
    const remainingSeconds = Math.ceil((lockedUntil.getTime() - now) / 1000);
    return {
      isLocked: true,
      lockedUntil: lockedUntil.toISOString(),
      remainingSeconds,
    };
  }
  return {
    isLocked: false,
    lockedUntil: null,
    remainingSeconds: 0,
  };
}

async function handleFailedAuthAttempt(userRecord, actionPrefix, ipAddress) {
  const nextAttempts = Number(userRecord.face_failed_attempts || 0) + 1;

  if (nextAttempts >= MAX_AUTH_ATTEMPTS) {
    const lockUntil = new Date(Date.now() + LOCKOUT_DURATION_MS);
    await query(
      'UPDATE users SET face_failed_attempts = ?, face_locked_until = ? WHERE id = ?',
      [nextAttempts, lockUntil, userRecord.id]
    );

    await recordAuditLog({
      userId: userRecord.id,
      action: `${actionPrefix}_LOCKED_5M`,
      details: { failedAttempts: nextAttempts, lockedUntil: lockUntil.toISOString() },
      ipAddress,
    });

    throw new AppError(
      `Terlalu banyak percobaan gagal (${MAX_AUTH_ATTEMPTS}x). Akses login dikunci selama 5 menit untuk keamanan.`,
      429,
      'AUTH_LOCKED',
      {
        lockedUntil: lockUntil.toISOString(),
        remainingSeconds: Math.ceil(LOCKOUT_DURATION_MS / 1000),
        failedAttempts: nextAttempts,
        maxAttempts: MAX_AUTH_ATTEMPTS,
      }
    );
  }

  await query('UPDATE users SET face_failed_attempts = ? WHERE id = ?', [
    nextAttempts,
    userRecord.id,
  ]);

  await recordAuditLog({
    userId: userRecord.id,
    action: `${actionPrefix}_FAILED`,
    details: { failedAttempts: nextAttempts },
    ipAddress,
  });

  const remainingAttempts = MAX_AUTH_ATTEMPTS - nextAttempts;
  return { failedAttempts: nextAttempts, remainingAttempts };
}

async function resetAuthLockout(userId) {
  await query('UPDATE users SET face_failed_attempts = 0, face_locked_until = NULL WHERE id = ?', [
    userId,
  ]);
}

async function checkPlaywrightChromiumReady() {
  try {
    const [{ chromium }, { resolveChromiumExecutablePath }] = await Promise.all([
      import('../../../worker/node_modules/playwright/index.mjs'),
      import('../../../worker/src/bot/chromiumLocator.js'),
    ]);
    const exePath = resolveChromiumExecutablePath(chromium);
    return Boolean(exePath && fs.existsSync(exePath));
  } catch {
    return false;
  }
}

export const register = asyncHandler(async (_req, _res) => {
  throw new AppError(
    'Pendaftaran akun biasa dinonaktifkan. Pengguna baru silakan langsung masuk dengan Akun Google.',
    403,
    'REGISTRATION_DISABLED'
  );
});

/**
 * Login Pengguna Publik via Akun Google (Google Identity Services ID Token)
 * - Akun Google otomatis mendapat role 'user' dan ruang folder & kuota terisolasi per user_id.
 * - Akun baru wajib membeli paket via QRIS sebelum menjalankan scan/audit.
 */
export const googleLogin = asyncHandler(async (req, res) => {
  const { credential } = req.body || {};
  if (!credential || typeof credential !== 'string') {
    throw new AppError('Token Google Sign-In wajib dikirim.', 400, 'VALIDATION_ERROR');
  }

  const configuredClientId = await getActiveGoogleClientId();
  if (!configuredClientId) {
    throw new AppError(
      'Login Google belum dikonfigurasi oleh Admin (GOOGLE_CLIENT_ID kosong).',
      503,
      'GOOGLE_OAUTH_NOT_CONFIGURED'
    );
  }

  let tokenInfo;
  try {
    const verifyRes = await fetch(
      `https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(credential)}`
    );
    if (!verifyRes.ok) {
      throw new Error('Token Google ditolak.');
    }
    tokenInfo = await verifyRes.json();
  } catch {
    throw new AppError('Gagal memverifikasi token akun Google Anda. Coba masuk ulang.', 401, 'INVALID_GOOGLE_TOKEN');
  }

  if (
    !tokenInfo?.sub ||
    !tokenInfo?.email ||
    String(tokenInfo.email_verified) !== 'true' ||
    tokenInfo.aud !== configuredClientId
  ) {
    throw new AppError('Token Google tidak valid atau bukan untuk aplikasi ini.', 401, 'INVALID_GOOGLE_AUDIENCE');
  }

  const googleSub = String(tokenInfo.sub);
  const email = String(tokenInfo.email).trim().toLowerCase();
  const displayName = String(tokenInfo.name || email.split('@')[0] || 'Pengguna').slice(0, 110);
  const avatarUrl = tokenInfo.picture ? String(tokenInfo.picture).slice(0, 500) : null;

  const existing = await query(
    `SELECT * FROM users WHERE google_sub = ? OR LOWER(email) = ? LIMIT 1`,
    [googleSub, email]
  );

  let userRecord = existing[0] || null;
  if (userRecord && userRecord.role === 'admin') {
    throw new AppError(
      'Email ini adalah akun Admin utama. Silakan masuk lewat tab Admin (Face ID / Password).',
      403,
      'ADMIN_GOOGLE_BLOCKED'
    );
  }

  if (!userRecord) {
    const randomPwdHash = await bcrypt.hash(googleSub + Date.now(), 10);
    const newUserCode = await generateUniqueUserCode();
    const ins = await query(
      `INSERT INTO users
        (name, username, user_code, email, password_hash, role, scan_quota_daily, google_sub, avatar_url, scan_credits, audit_credits, defense_access)
       VALUES (?, NULL, ?, ?, ?, 'user', 30, ?, ?, 0, 0, 0)`,
      [displayName, newUserCode, email, randomPwdHash, googleSub, avatarUrl]
    );
    const created = await query('SELECT * FROM users WHERE id = ? LIMIT 1', [ins.insertId]);
    userRecord = created[0];
  } else {
    if (Boolean(userRecord.is_suspended)) {
      throw new AppError(
        'Akun Anda sedang dinonaktifkan sementara oleh Admin.',
        403,
        'ACCOUNT_SUSPENDED'
      );
    }
    const assignedCode = userRecord.user_code || (await generateUniqueUserCode());
    await query(
      `UPDATE users SET google_sub = COALESCE(google_sub, ?), user_code = COALESCE(user_code, ?), avatar_url = ?, name = ? WHERE id = ?`,
      [googleSub, assignedCode, avatarUrl, displayName, userRecord.id]
    );
    const refreshed = await query('SELECT * FROM users WHERE id = ? LIMIT 1', [userRecord.id]);
    userRecord = refreshed[0];
  }

  userRecord = await syncUserPlanExpiration(userRecord);

  const user = {
    id: userRecord.id,
    name: userRecord.name,
    username: userRecord.username,
    user_code: userRecord.user_code || null,
    email: userRecord.email,
    role: userRecord.role,
    scan_quota_daily: userRecord.scan_quota_daily,
    avatar_url: userRecord.avatar_url,
    scan_credits: Number(userRecord.scan_credits || 0),
    audit_credits: Number(userRecord.audit_credits || 0),
    defense_access: Boolean(userRecord.defense_access),
    active_plan: userRecord.active_plan || null,
    plan_expires_at: userRecord.plan_expires_at || null,
    terms_accepted_at: userRecord.terms_accepted_at || null,
    terms_version: userRecord.terms_version || null,
    face_enrolled: false,
    created_at: userRecord.created_at,
  };

  const token = signToken(user);
  const quota = await getUserDailyQuotaStatus(user.id, user.scan_quota_daily);

  await recordAuditLog({
    userId: user.id,
    action: 'USER_GOOGLE_LOGIN',
    details: { email: user.email },
    ipAddress: req.ip,
  });

  res.json({
    success: true,
    token,
    user,
    quota,
  });
});

/**
 * Status Face ID & Lockout untuk halaman Login (tidak membocorkan data sensitif).
 */
export const getFaceAuthStatus = asyncHandler(async (_req, res) => {
  const rows = await query(
    `SELECT id, face_descriptor_encrypted, face_registered_at, face_failed_attempts, face_locked_until
     FROM users
     WHERE role = 'admin'
     ORDER BY id ASC
     LIMIT 1`
  );

  if (!rows.length) {
    return res.json({
      success: true,
      faceEnrolled: false,
      isLocked: false,
      lockedUntil: null,
      remainingSeconds: 0,
      failedAttempts: 0,
      maxAttempts: MAX_AUTH_ATTEMPTS,
      lockoutMinutes: 5,
    });
  }

  const admin = rows[0];
  let faceEnrolled = Boolean(admin.face_descriptor_encrypted);
  let reenrollNotice = '';

  // Pastikan data wajah terenkripsi masih valid terhadap ENCRYPTION_KEY saat ini
  if (faceEnrolled) {
    try {
      JSON.parse(decryptSecret(admin.face_descriptor_encrypted));
    } catch {
      await query(
        `UPDATE users
         SET face_descriptor_encrypted = NULL, face_registered_at = NULL,
             face_failed_attempts = 0, face_locked_until = NULL
         WHERE id = ?`,
        [admin.id]
      );
      faceEnrolled = false;
      reenrollNotice =
        'Kunci enkripsi server telah diperbarui sehingga Face ID lama direset demi keamanan. Silakan masuk dengan Password 1x untuk mendaftarkan wajah baru.';
    }
  }

  const lock = getLockoutState(admin);

  // Jika masa lockout 5 menit sudah habis, reset counter gagal otomatis
  let failedAttempts = Number(admin.face_failed_attempts || 0);
  if (!lock.isLocked && admin.face_locked_until) {
    await resetAuthLockout(admin.id);
    failedAttempts = 0;
  }

  res.json({
    success: true,
    faceEnrolled,
    reenrollNotice,
    faceRegisteredAt: faceEnrolled ? admin.face_registered_at : null,
    isLocked: lock.isLocked,
    lockedUntil: lock.lockedUntil,
    remainingSeconds: lock.remainingSeconds,
    failedAttempts,
    remainingAttempts: Math.max(0, MAX_AUTH_ATTEMPTS - failedAttempts),
    maxAttempts: MAX_AUTH_ATTEMPTS,
    lockoutMinutes: 5,
  });
});

/**
 * Login langsung menggunakan Verifikasi Wajah (128-dimensi face descriptor)
 * - Jika cocok -> langsung masuk Beranda (/dashboard) dengan JWT token!
 * - Jika salah 3x -> kunci selama 5 menit di server MariaDB!
 */
export const verifyFaceLogin = asyncHandler(async (req, res) => {
  const { descriptor } = req.body || {};

  const rows = await query(
    `SELECT id, name, username, user_code, email, role, scan_quota_daily, telegram_chat_id,
            face_descriptor_encrypted, face_registered_at, face_failed_attempts, face_locked_until, created_at
     FROM users
     WHERE role = 'admin'
     ORDER BY id ASC
     LIMIT 1`
  );

  if (!rows.length) {
    throw new AppError('Akun Admin belum tersedia.', 404, 'ADMIN_NOT_FOUND');
  }

  const admin = rows[0];

  if (!admin.face_descriptor_encrypted) {
    throw new AppError(
      'Wajah Admin belum terdaftar. Silakan masuk dengan Username & Password terlebih dahulu untuk mendaftarkan wajah Anda.',
      400,
      'FACE_NOT_ENROLLED'
    );
  }

  const lock = getLockoutState(admin);
  if (lock.isLocked) {
    throw new AppError(
      `Verifikasi wajah sedang dikunci selama 5 menit karena 3x gagal. Silakan tunggu ${lock.remainingSeconds} detik lagi.`,
      429,
      'AUTH_LOCKED',
      { ...lock, maxAttempts: MAX_AUTH_ATTEMPTS }
    );
  }

  // Jika sebelumnya terkunci dan sudah lewat 5 menit, reset counter dulu
  if (admin.face_locked_until) {
    await resetAuthLockout(admin.id);
    admin.face_failed_attempts = 0;
  }

  let probeVector;
  try {
    probeVector = normalizeFaceDescriptor(descriptor);
  } catch (err) {
    throw new AppError(err.message, 400, 'INVALID_FACE_DESCRIPTOR');
  }

  let storedVector;
  try {
    storedVector = JSON.parse(decryptSecret(admin.face_descriptor_encrypted));
  } catch {
    await query(
      `UPDATE users
       SET face_descriptor_encrypted = NULL, face_registered_at = NULL,
           face_failed_attempts = 0, face_locked_until = NULL
       WHERE id = ?`,
      [admin.id]
    );
    throw new AppError(
      'Kunci enkripsi server telah diperbarui. Silakan masuk dengan Password 1x lalu daftarkan ulang Face ID Anda.',
      409,
      'FACE_REENROLL_REQUIRED'
    );
  }
  const comparison = compareFaceDescriptors(storedVector, probeVector);

  if (!comparison.matched) {
    const attemptInfo = await handleFailedAuthAttempt(admin, 'FACE_VERIFY', req.ip);
    throw new AppError(
      `Wajah tidak cocok! Sisa percobaan: ${attemptInfo.remainingAttempts} dari ${MAX_AUTH_ATTEMPTS} sebelum dikunci 5 menit.`,
      401,
      'FACE_MISMATCH',
      {
        ...attemptInfo,
        maxAttempts: MAX_AUTH_ATTEMPTS,
        distance: comparison.distance,
      }
    );
  }

  // Wajah cocok -> reset counter, buat JWT, langsung masuk ke Beranda!
  await resetAuthLockout(admin.id);

  const user = {
    id: admin.id,
    name: admin.name,
    username: admin.username,
    user_code: admin.user_code || null,
    email: admin.email,
    role: admin.role,
    scan_quota_daily: admin.scan_quota_daily,
    telegram_chat_id: admin.telegram_chat_id,
    face_enrolled: true,
    face_registered_at: admin.face_registered_at,
    scan_credits: Number(admin.scan_credits || 999),
    audit_credits: Number(admin.audit_credits || 999),
    defense_access: true,
    created_at: admin.created_at,
  };

  const token = signToken(user);
  const quota = await getUserDailyQuotaStatus(user.id, user.scan_quota_daily);

  await recordAuditLog({
    userId: user.id,
    action: 'USER_FACE_LOGIN',
    details: { confidence: comparison.confidence, distance: comparison.distance },
    ipAddress: req.ip,
  });

  res.json({
    success: true,
    message: `Verifikasi wajah berhasil (kecocokan ${comparison.confidence}%). Selamat datang kembali!`,
    matchConfidence: comparison.confidence,
    token,
    user,
    quota,
  });
});

/**
 * Login Username/Email + Password (juga dilindungi 3x gagal = tunggu 5 menit).
 * Jika wajah belum terdaftar, mengembalikan `requiresFaceEnrollment: true`.
 */
export const login = asyncHandler(async (req, res) => {
  const { identifier, email, username, password } = req.body || {};
  const loginId = String(identifier || email || username || '').trim().toLowerCase();

  if (!loginId || !password) {
    throw new AppError('Email atau username dan password wajib diisi.', 400, 'VALIDATION_ERROR');
  }

  const rows = await query(
    `SELECT id, name, username, email, password_hash, role, scan_quota_daily, telegram_chat_id,
            scan_credits, audit_credits, defense_access, active_plan, plan_expires_at,
            face_descriptor_encrypted, face_registered_at, face_failed_attempts, face_locked_until, created_at
     FROM users
     WHERE LOWER(email) = ? OR LOWER(username) = ?
     LIMIT 1`,
    [loginId, loginId]
  );

  if (!rows.length) {
    throw new AppError('Email/username atau password salah.', 401, 'INVALID_CREDENTIALS');
  }

  let userRecord = rows[0];
  const lock = getLockoutState(userRecord);
  if (lock.isLocked) {
    throw new AppError(
      `Login dikunci sementara (3x percobaan gagal). Tunggu ${lock.remainingSeconds} detik lagi.`,
      429,
      'AUTH_LOCKED',
      { ...lock, maxAttempts: MAX_AUTH_ATTEMPTS }
    );
  }

  if (userRecord.face_locked_until) {
    await resetAuthLockout(userRecord.id);
    userRecord.face_failed_attempts = 0;
  }

  const valid = await bcrypt.compare(password, userRecord.password_hash);
  if (!valid) {
    const attemptInfo = await handleFailedAuthAttempt(userRecord, 'PASSWORD_LOGIN', req.ip);
    throw new AppError(
      `Password salah! Sisa percobaan: ${attemptInfo.remainingAttempts} dari ${MAX_AUTH_ATTEMPTS} sebelum dikunci 5 menit.`,
      401,
      'INVALID_CREDENTIALS',
      { ...attemptInfo, maxAttempts: MAX_AUTH_ATTEMPTS }
    );
  }

  await resetAuthLockout(userRecord.id);

  const faceEnrolled = Boolean(userRecord.face_descriptor_encrypted);
  userRecord = await syncUserPlanExpiration(userRecord);

  const user = {
    id: userRecord.id,
    name: userRecord.name,
    username: userRecord.username,
    user_code: userRecord.user_code || null,
    email: userRecord.email,
    role: userRecord.role,
    scan_quota_daily: userRecord.scan_quota_daily,
    telegram_chat_id: userRecord.telegram_chat_id,
    face_enrolled: faceEnrolled,
    face_registered_at: userRecord.face_registered_at,
    scan_credits: Number(userRecord.scan_credits || 0),
    audit_credits: Number(userRecord.audit_credits || 0),
    defense_access: userRecord.role === 'admin' ? true : Boolean(userRecord.defense_access),
    active_plan: userRecord.active_plan || null,
    plan_expires_at: userRecord.plan_expires_at || null,
    terms_accepted_at: userRecord.terms_accepted_at || null,
    terms_version: userRecord.terms_version || null,
    created_at: userRecord.created_at,
  };

  const token = signToken(user);

  await recordAuditLog({
    userId: user.id,
    action: 'USER_LOGIN',
    ipAddress: req.ip,
  });

  const quota = await getUserDailyQuotaStatus(user.id, user.scan_quota_daily);

  res.json({
    success: true,
    token,
    user,
    quota,
    requiresFaceEnrollment: !faceEnrolled,
  });
});

/**
 * Daftarkan / Perbarui Wajah Admin (dienkripsi AES-256-GCM di MariaDB).
 */
export const enrollFace = asyncHandler(async (req, res) => {
  const { descriptor } = req.body || {};

  let vector;
  try {
    vector = normalizeFaceDescriptor(descriptor);
  } catch (err) {
    throw new AppError(err.message, 400, 'INVALID_FACE_DESCRIPTOR');
  }

  const encrypted = encryptSecret(vector);
  await query(
    `UPDATE users
     SET face_descriptor_encrypted = ?, face_registered_at = NOW(),
         face_failed_attempts = 0, face_locked_until = NULL
     WHERE id = ?`,
    [encrypted, req.user.id]
  );

  await recordAuditLog({
    userId: req.user.id,
    action: 'FACE_ENROLLED',
    ipAddress: req.ip,
  });

  res.json({
    success: true,
    message: 'Wajah Admin berhasil didaftarkan dan dienkripsi AES-256-GCM! Login berikutnya otomatis menggunakan verifikasi wajah.',
    faceEnrolled: true,
    faceRegisteredAt: new Date().toISOString(),
  });
});

/**
 * Hapus / Reset Wajah Admin (memerlukan konfirmasi password saat ini agar aman).
 */
export const removeFace = asyncHandler(async (req, res) => {
  const { currentPassword } = req.body || {};
  if (!currentPassword) {
    throw new AppError('Masukkan password Admin Anda untuk menghapus data wajah.', 400, 'VALIDATION_ERROR');
  }

  const rows = await query('SELECT password_hash FROM users WHERE id = ? LIMIT 1', [req.user.id]);
  const valid = rows.length && (await bcrypt.compare(String(currentPassword), rows[0].password_hash));
  if (!valid) {
    throw new AppError('Password tidak sesuai.', 401, 'INVALID_CURRENT_PASSWORD');
  }

  await query(
    `UPDATE users
     SET face_descriptor_encrypted = NULL, face_registered_at = NULL,
         face_failed_attempts = 0, face_locked_until = NULL
     WHERE id = ?`,
    [req.user.id]
  );

  await recordAuditLog({
    userId: req.user.id,
    action: 'FACE_REMOVED',
    ipAddress: req.ip,
  });

  res.json({
    success: true,
    message: 'Data wajah Admin berhasil dihapus.',
    faceEnrolled: false,
  });
});

export const getMe = asyncHandler(async (req, res) => {
  const quota = await getUserDailyQuotaStatus(req.user.id, req.user.scan_quota_daily);
  res.json({
    success: true,
    user: req.user,
    quota,
  });
});

export const acceptTerms = asyncHandler(async (req, res) => {
  const version = '2026-12-v2';
  const ipAddr = String(req.ip || req.headers['x-forwarded-for'] || '').slice(0, 60) || null;
  const userAgent = String(req.headers['user-agent'] || '').slice(0, 250) || null;

  await query(
    `UPDATE users
     SET terms_accepted_at = COALESCE(terms_accepted_at, NOW()),
         terms_version = ?,
         terms_accepted_ip = COALESCE(terms_accepted_ip, ?),
         terms_user_agent = COALESCE(terms_user_agent, ?)
     WHERE id = ?`,
    [version, ipAddr, userAgent, req.user.id]
  );

  await recordAuditLog({
    userId: req.user.id,
    action: 'TERMS_PRIVACY_ACCEPTED',
    details: {
      termsVersion: version,
      userCode: req.user.user_code || null,
      email: req.user.email,
      ipAddress: ipAddr,
      userAgent,
      acceptedAtIso: new Date().toISOString(),
    },
    ipAddress: req.ip,
  });

  const [row] = await query(
    'SELECT terms_accepted_at, terms_version, terms_accepted_ip FROM users WHERE id = ? LIMIT 1',
    [req.user.id]
  );

  res.json({
    success: true,
    message: 'Syarat & Ketentuan serta Kebijakan Privasi berhasil disetujui dan tercatat.',
    terms_accepted_at: row?.terms_accepted_at || new Date().toISOString(),
    terms_version: row?.terms_version || version,
    terms_accepted_ip: row?.terms_accepted_ip || ipAddr,
  });
});

export const updateProfile = asyncHandler(async (req, res) => {
  const { name, username, email, telegramChatId, scanQuotaDaily } = req.body || {};

  const nextName = name ? String(name).trim() : req.user.name;
  const nextUsername =
    username !== undefined ? String(username).trim().toLowerCase() : req.user.username;
  const nextEmail = email ? String(email).trim().toLowerCase() : req.user.email;
  const nextTelegram =
    telegramChatId !== undefined
      ? String(telegramChatId).trim() || null
      : req.user.telegram_chat_id;
  const nextQuota =
    scanQuotaDaily !== undefined
      ? Math.max(1, Math.min(9999, Number(scanQuotaDaily) || req.user.scan_quota_daily))
      : req.user.scan_quota_daily;

  if (!nextName || !nextEmail) {
    throw new AppError('Nama dan email tidak boleh kosong.', 400, 'VALIDATION_ERROR');
  }
  if (nextUsername && !/^[a-z0-9._-]{3,40}$/.test(nextUsername)) {
    throw new AppError(
      'Username hanya boleh huruf kecil, angka, titik, garis bawah, atau strip (3-40 karakter).',
      400,
      'INVALID_USERNAME'
    );
  }

  await query(
    `UPDATE users
     SET name = ?, username = ?, email = ?, telegram_chat_id = ?, scan_quota_daily = ?
     WHERE id = ?`,
    [nextName, nextUsername || null, nextEmail, nextTelegram, nextQuota, req.user.id]
  );

  await recordAuditLog({
    userId: req.user.id,
    action: 'PROFILE_UPDATED',
    details: { name: nextName, username: nextUsername, email: nextEmail, scanQuotaDaily: nextQuota },
    ipAddress: req.ip,
  });

  const quota = await getUserDailyQuotaStatus(req.user.id, nextQuota);

  res.json({
    success: true,
    message: 'Profil Admin berhasil diperbarui.',
    user: {
      ...req.user,
      name: nextName,
      username: nextUsername,
      email: nextEmail,
      telegram_chat_id: nextTelegram,
      scan_quota_daily: nextQuota,
    },
    quota,
  });
});

export const changePassword = asyncHandler(async (req, res) => {
  const { currentPassword, newPassword } = req.body || {};

  if (!currentPassword || !newPassword) {
    throw new AppError('Password lama dan password baru wajib diisi.', 400, 'VALIDATION_ERROR');
  }
  if (String(newPassword).length < 8) {
    throw new AppError('Password baru minimal 8 karakter.', 400, 'WEAK_PASSWORD');
  }

  const rows = await query('SELECT password_hash FROM users WHERE id = ? LIMIT 1', [req.user.id]);
  if (!rows.length) {
    throw new AppError('Pengguna tidak ditemukan.', 404, 'USER_NOT_FOUND');
  }

  const valid = await bcrypt.compare(String(currentPassword), rows[0].password_hash);
  if (!valid) {
    throw new AppError('Password lama tidak sesuai.', 401, 'INVALID_CURRENT_PASSWORD');
  }

  const nextHash = await bcrypt.hash(String(newPassword), 10);
  await query('UPDATE users SET password_hash = ? WHERE id = ?', [nextHash, req.user.id]);

  await recordAuditLog({
    userId: req.user.id,
    action: 'PASSWORD_CHANGED',
    ipAddress: req.ip,
  });

  res.json({
    success: true,
    message: 'Password Admin berhasil diperbarui.',
  });
});

export const getSystemSecurityStatus = asyncHandler(async (req, res) => {
  const [dbOk, playwrightReady, recentLogins, statsRow] = await Promise.all([
    checkDatabaseHealth().catch(() => false),
    checkPlaywrightChromiumReady(),
    query(
      `SELECT id, action, ip_address, created_at
       FROM audit_logs
       WHERE user_id = ?
         AND action IN (
           'USER_LOGIN', 'USER_FACE_LOGIN', 'FACE_ENROLLED', 'FACE_REMOVED',
           'FACE_VERIFY_FAILED', 'FACE_VERIFY_LOCKED_5M', 'PASSWORD_LOGIN_LOCKED_5M',
           'PASSWORD_CHANGED', 'PROFILE_UPDATED'
         )
       ORDER BY created_at DESC
       LIMIT 10`,
      [req.user.id]
    ),
    query(
      `SELECT
         (SELECT COUNT(*) FROM targets WHERE user_id = ?) AS total_targets,
         (SELECT COUNT(*) FROM targets WHERE user_id = ? AND auth_credentials_encrypted IS NOT NULL) AS encrypted_creds_count,
         (SELECT COUNT(*) FROM scan_jobs sj INNER JOIN targets t ON t.id = sj.target_id WHERE t.user_id = ?) AS total_scans`,
      [req.user.id, req.user.id, req.user.id]
    ),
  ]);

  const hasCustomJwt =
    env.jwt.secret && !env.jwt.secret.includes('change_me') && env.jwt.secret.length >= 24;
  const hasCustomEncKey =
    env.encryptionKey &&
    env.encryptionKey !== '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
  const aiConfigured = Boolean(env.ai.geminiApiKey || env.ai.openaiApiKey);

  res.json({
    success: true,
    security: {
      databaseConnected: dbOk,
      playwrightChromiumReady: playwrightReady,
      faceIdEnrolled: Boolean(req.user.face_enrolled),
      faceLockoutPolicy: '3x gagal → kunci otomatis 5 menit',
      scanExecutionMode: env.useRedisQueue ? 'Redis BullMQ' : 'In-Process Engine (Direct)',
      publicRegistrationBlocked: true,
      ssrfGuardActive: true,
      helmetAndRateLimitActive: true,
      aiSensitiveRedactionActive: true,
      credentialEncryptionAlgorithm: 'AES-256-GCM',
      jwtSecretHardened: hasCustomJwt,
      encryptionKeyHardened: hasCustomEncKey,
      aiProvider: aiConfigured
        ? `${env.ai.provider.toUpperCase()} (${
            env.ai.provider === 'openai' ? env.ai.openaiModel : env.ai.geminiModel
          })`
        : 'Fallback Lokal Bahasa Indonesia (API Key belum diisi)',
      smtpConfigured: Boolean(env.smtp.host && env.smtp.user),
      telegramConfigured: Boolean(env.telegram.botToken),
    },
    stats: statsRow[0] || { total_targets: 0, encrypted_creds_count: 0, total_scans: 0 },
    recentSecurityEvents: recentLogins,
  });
});
