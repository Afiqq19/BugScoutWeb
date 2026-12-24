import bcrypt from 'bcryptjs';
import { query } from '../config/database.js';
import { env } from '../config/env.js';

async function ensureUserColumn(columnName, definitionSql, afterColumn) {
  const colCheck = await query(
    `SELECT COUNT(*) AS cnt
     FROM INFORMATION_SCHEMA.COLUMNS
     WHERE TABLE_SCHEMA = ? AND TABLE_NAME = 'users' AND COLUMN_NAME = ?`,
    [env.db.database, columnName]
  );

  if (Number(colCheck?.[0]?.cnt || 0) === 0) {
    await query(
      `ALTER TABLE \`users\` ADD COLUMN \`${columnName}\` ${definitionSql} AFTER \`${afterColumn}\``
    );
    return true;
  }
  return false;
}

/**
 * Memastikan kolom `username` dan kolom Face ID tersedia di tabel `users`,
 * serta akun Admin awal sudah ada tanpa menimpa perubahan profil/password dari UI.
 */
export async function ensureAdminAccount() {
  const addedUsername = await ensureUserColumn('username', 'VARCHAR(80) NULL DEFAULT NULL', 'name');
  if (addedUsername) {
    await query('ALTER TABLE `users` ADD UNIQUE KEY `uq_users_username` (`username`)').catch(() => {});
  }

  await ensureUserColumn('face_descriptor_encrypted', 'TEXT NULL DEFAULT NULL', 'telegram_chat_id');
  await ensureUserColumn('face_registered_at', 'DATETIME NULL DEFAULT NULL', 'face_descriptor_encrypted');
  await ensureUserColumn('face_failed_attempts', 'INT UNSIGNED NOT NULL DEFAULT 0', 'face_registered_at');
  await ensureUserColumn('face_locked_until', 'DATETIME NULL DEFAULT NULL', 'face_failed_attempts');

  // Pastikan kolom progress real-time ada di tabel scan_jobs
  for (const [col, def, afterCol] of [
    ['progress_percent', 'TINYINT UNSIGNED NOT NULL DEFAULT 0', 'status'],
    ['progress_message', 'VARCHAR(255) NULL DEFAULT NULL', 'progress_percent'],
    ['estimated_seconds', 'INT UNSIGNED NULL DEFAULT NULL', 'progress_message'],
  ]) {
    const check = await query(
      `SELECT COUNT(*) AS cnt FROM INFORMATION_SCHEMA.COLUMNS
       WHERE TABLE_SCHEMA = ? AND TABLE_NAME = 'scan_jobs' AND COLUMN_NAME = ?`,
      [env.db.database, col]
    );
    if (Number(check?.[0]?.cnt || 0) === 0) {
      await query(`ALTER TABLE \`scan_jobs\` ADD COLUMN \`${col}\` ${def} AFTER \`${afterCol}\``);
    }
  }

  // Pastikan kolom telemetri bot ada di tabel scan_screenshots
  for (const [col, def, afterCol] of [
    ['load_time_ms', 'INT UNSIGNED NULL DEFAULT NULL', 'http_status'],
    ['console_errors_json', 'TEXT NULL DEFAULT NULL', 'console_errors_count'],
    ['page_metrics_json', 'TEXT NULL DEFAULT NULL', 'console_errors_json'],
  ]) {
    const shotCol = await query(
      `SELECT COUNT(*) AS cnt FROM INFORMATION_SCHEMA.COLUMNS
       WHERE TABLE_SCHEMA = ? AND TABLE_NAME = 'scan_screenshots' AND COLUMN_NAME = ?`,
      [env.db.database, col]
    );
    if (Number(shotCol?.[0]?.cnt || 0) === 0) {
      await query(`ALTER TABLE \`scan_screenshots\` ADD COLUMN \`${col}\` ${def} AFTER \`${afterCol}\``);
    }
  }

  const existingAdmin = await query(
    "SELECT id, username, email FROM users WHERE role = 'admin' ORDER BY id ASC LIMIT 1"
  );

  if (existingAdmin.length) {
    console.log(
      `[Auth] Akun Admin aktif: ${existingAdmin[0].username || '-'} / ${existingAdmin[0].email}`
    );
    return existingAdmin[0].id;
  }

  const passwordHash = await bcrypt.hash(env.admin.password, 10);
  const inserted = await query(
    `INSERT INTO users (name, username, email, password_hash, role, scan_quota_daily)
     VALUES (?, ?, ?, ?, 'admin', ?)`,
    [env.admin.name, env.admin.username, env.admin.email, passwordHash, env.admin.dailyQuota]
  );

  console.log(`[Auth] Akun Admin awal dibuat: ${env.admin.username} / ${env.admin.email}`);
  return inserted.insertId;
}
