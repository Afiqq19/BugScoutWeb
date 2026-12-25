import fs from 'node:fs/promises';
import path from 'node:path';
import { query } from '../config/database.js';
import { env } from '../config/env.js';
import { AppError, asyncHandler } from '../middleware/errorHandler.js';
import { assertSafeTargetUrl, parseAndValidateUrlSyntax } from '../utils/ssrfGuard.js';
import { encryptSecret } from '../utils/crypto.js';
import {
  buildVerificationInstructions,
  generateVerificationToken,
  isTargetVerificationActive,
  runDomainVerification,
} from '../services/verificationService.js';
import { recordAuditLog } from '../services/auditService.js';

export const listTargets = asyncHandler(async (req, res) => {
  const rows = await query(
    `SELECT
       t.id, t.domain_url, t.normalized_host, t.is_verified, t.verified_until,
       (t.auth_credentials_encrypted IS NOT NULL) AS has_auth_credentials,
       t.created_at,
       (SELECT tv.token FROM target_verifications tv WHERE tv.target_id = t.id ORDER BY tv.id DESC LIMIT 1) AS verification_token,
       (SELECT tv.method FROM target_verifications tv WHERE tv.target_id = t.id ORDER BY tv.id DESC LIMIT 1) AS verification_method,
       (SELECT sj.security_score FROM scan_jobs sj WHERE sj.target_id = t.id AND sj.status = 'completed' ORDER BY sj.id DESC LIMIT 1) AS latest_score,
       (SELECT sj.security_grade FROM scan_jobs sj WHERE sj.target_id = t.id AND sj.status = 'completed' ORDER BY sj.id DESC LIMIT 1) AS latest_grade,
       (SELECT sj.id FROM scan_jobs sj WHERE sj.target_id = t.id ORDER BY sj.id DESC LIMIT 1) AS latest_scan_id
     FROM targets t
     WHERE t.user_id = ?
     ORDER BY t.created_at DESC`,
    [req.user.id]
  );

  const targets = rows.map((row) => ({
    ...row,
    is_verified: Boolean(row.is_verified),
    is_verification_active: isTargetVerificationActive(row),
    has_auth_credentials: Boolean(row.has_auth_credentials),
    verification_instructions: row.verification_token
      ? buildVerificationInstructions(row.domain_url, row.normalized_host, row.verification_token)
      : null,
  }));

  res.json({ success: true, targets });
});

export const createTarget = asyncHandler(async (req, res) => {
  const { domainUrl, method = 'dns_txt' } = req.body || {};
  if (!domainUrl) {
    throw new AppError('URL domain target wajib diisi.', 400, 'VALIDATION_ERROR');
  }
  if (!['dns_txt', 'meta_tag', 'file'].includes(method)) {
    throw new AppError('Metode verifikasi tidak valid.', 400, 'INVALID_METHOD');
  }

  let parsed;
  try {
    // Validasi sintaks & proteksi SSRF (termasuk cek DNS jika online)
    parsed = await assertSafeTargetUrl(domainUrl);
  } catch (err) {
    throw new AppError(err.message, 400, 'SSRF_OR_INVALID_URL');
  }

  const existing = await query(
    'SELECT id FROM targets WHERE user_id = ? AND normalized_host = ? LIMIT 1',
    [req.user.id, parsed.hostname]
  );
  if (existing.length) {
    throw new AppError(`Domain '${parsed.hostname}' sudah terdaftar pada akun Anda.`, 409, 'TARGET_EXISTS');
  }

  const verifiedUntil = new Date(Date.now() + 365 * 24 * 60 * 60 * 1000);
  const insertTarget = await query(
    `INSERT INTO targets (user_id, domain_url, normalized_host, is_verified, verified_until)
     VALUES (?, ?, ?, 1, ?)`,
    [req.user.id, parsed.normalizedUrl, parsed.hostname, verifiedUntil]
  );

  const targetId = insertTarget.insertId;

  await recordAuditLog({
    userId: req.user.id,
    action: 'TARGET_CREATED',
    targetId,
    details: { domainUrl: parsed.normalizedUrl, host: parsed.hostname },
    ipAddress: req.ip,
  });

  res.status(201).json({
    success: true,
    target: {
      id: targetId,
      domain_url: parsed.normalizedUrl,
      normalized_host: parsed.hostname,
      is_verified: true,
      is_verification_active: true,
      verified_until: verifiedUntil.toISOString(),
      has_auth_credentials: false,
    },
  });
});

export const getTargetDetail = asyncHandler(async (req, res) => {
  const rows = await query(
    `SELECT t.*, (t.auth_credentials_encrypted IS NOT NULL) AS has_auth_credentials
     FROM targets t
     WHERE t.id = ? AND t.user_id = ? LIMIT 1`,
    [req.params.id, req.user.id]
  );
  if (!rows.length) {
    throw new AppError('Target tidak ditemukan.', 404, 'TARGET_NOT_FOUND');
  }
  const target = rows[0];
  const verifications = await query(
    'SELECT id, method, token, verified_at, created_at FROM target_verifications WHERE target_id = ? ORDER BY id DESC LIMIT 1',
    [target.id]
  );

  const { auth_credentials_encrypted: _secret, ...safeTarget } = target;
  const latestToken = verifications[0]?.token;

  res.json({
    success: true,
    target: {
      ...safeTarget,
      is_verified: Boolean(target.is_verified),
      is_verification_active: isTargetVerificationActive(target),
      has_auth_credentials: Boolean(target.has_auth_credentials),
      verification_instructions: latestToken
        ? buildVerificationInstructions(target.domain_url, target.normalized_host, latestToken)
        : null,
    },
  });
});

export const verifyTargetOwnership = asyncHandler(async (req, res) => {
  const { method = 'dns_txt' } = req.body || {};
  const rows = await query(
    'SELECT * FROM targets WHERE id = ? AND user_id = ? LIMIT 1',
    [req.params.id, req.user.id]
  );

  if (!rows.length) {
    throw new AppError('Target tidak ditemukan.', 404, 'TARGET_NOT_FOUND');
  }

  const target = rows[0];
  const result = await runDomainVerification(target, method, {
    allowAdminDirect: req.user.role === 'admin',
  });

  await recordAuditLog({
    userId: req.user.id,
    action: result.verified
      ? method === 'admin_direct'
        ? 'TARGET_ADMIN_VERIFIED'
        : 'TARGET_VERIFIED'
      : 'TARGET_VERIFICATION_FAILED',
    targetId: target.id,
    details: result,
    ipAddress: req.ip,
  });

  if (!result.verified) {
    return res.status(400).json({
      success: false,
      code: 'VERIFICATION_FAILED',
      message: result.reason,
      verification: result,
    });
  }

  res.json({
    success: true,
    message: `Domain ${target.normalized_host} berhasil diverifikasi!`,
    verification: result,
  });
});

export const saveTargetCredentials = asyncHandler(async (req, res) => {
  const {
    loginUrl,
    username,
    password,
    usernameSelector = '',
    passwordSelector = '',
    submitSelector = '',
  } = req.body || {};

  if (!loginUrl || !username || !password) {
    throw new AppError(
      'URL halaman login, username/email, dan password akun uji coba wajib diisi.',
      400,
      'VALIDATION_ERROR'
    );
  }

  const rows = await query(
    'SELECT * FROM targets WHERE id = ? AND user_id = ? LIMIT 1',
    [req.params.id, req.user.id]
  );
  if (!rows.length) {
    throw new AppError('Target tidak ditemukan.', 404, 'TARGET_NOT_FOUND');
  }
  const target = rows[0];

  // Pastikan loginUrl berada di domain yang sama dan lolos SSRF
  const parsedLogin = parseAndValidateUrlSyntax(loginUrl);
  if (parsedLogin.hostname !== target.normalized_host) {
    throw new AppError(
      `URL login harus berada pada domain terverifikasi yang sama (${target.normalized_host}).`,
      400,
      'LOGIN_DOMAIN_MISMATCH'
    );
  }

  const encrypted = encryptSecret({
    loginUrl: parsedLogin.urlObject.toString(),
    username: String(username),
    password: String(password),
    usernameSelector: String(usernameSelector || '').trim(),
    passwordSelector: String(passwordSelector || '').trim(),
    submitSelector: String(submitSelector || '').trim(),
  });

  await query('UPDATE targets SET auth_credentials_encrypted = ? WHERE id = ?', [
    encrypted,
    target.id,
  ]);

  await recordAuditLog({
    userId: req.user.id,
    action: 'TARGET_CREDENTIALS_SAVED',
    targetId: target.id,
    details: { loginUrl: parsedLogin.urlObject.toString() },
    ipAddress: req.ip,
  });

  res.json({
    success: true,
    message: 'Kredensial akun uji coba berhasil disimpan dalam bentuk terenkripsi (AES-256-GCM).',
  });
});

export const deleteTargetCredentials = asyncHandler(async (req, res) => {
  const result = await query(
    'UPDATE targets SET auth_credentials_encrypted = NULL WHERE id = ? AND user_id = ?',
    [req.params.id, req.user.id]
  );
  if (!result.affectedRows) {
    throw new AppError('Target tidak ditemukan.', 404, 'TARGET_NOT_FOUND');
  }

  await recordAuditLog({
    userId: req.user.id,
    action: 'TARGET_CREDENTIALS_DELETED',
    targetId: Number(req.params.id),
    ipAddress: req.ip,
  });

  res.json({ success: true, message: 'Kredensial akun uji coba berhasil dihapus.' });
});

export const deleteTarget = asyncHandler(async (req, res) => {
  const rows = await query(
    'SELECT id, domain_url FROM targets WHERE id = ? AND user_id = ? LIMIT 1',
    [req.params.id, req.user.id]
  );
  if (!rows.length) {
    throw new AppError('Target tidak ditemukan.', 404, 'TARGET_NOT_FOUND');
  }

  // Ambil semua scan_job_id milik target ini sebelum CASCADE hapus agar file screenshot fisiknya di disk ikut terhapus bersih
  const scanRows = await query('SELECT id FROM scan_jobs WHERE target_id = ?', [rows[0].id]);

  await query('DELETE FROM targets WHERE id = ?', [rows[0].id]);

  for (const s of scanRows) {
    const dir = path.join(env.storageDir, 'screenshots', String(s.id));
    await fs.rm(dir, { recursive: true, force: true }).catch(() => {});
  }

  await recordAuditLog({
    userId: req.user.id,
    action: 'TARGET_DELETED',
    details: { domainUrl: rows[0].domain_url, cleanedScanFolders: scanRows.length },
    ipAddress: req.ip,
  });

  res.json({
    success: true,
    message: 'Target beserta seluruh riwayat scan & file screenshot fisiknya di server berhasil dihapus.',
  });
});
