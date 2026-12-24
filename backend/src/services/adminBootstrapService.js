import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import bcrypt from 'bcryptjs';
import mysql from 'mysql2/promise';
import { query } from '../config/database.js';
import { env } from '../config/env.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function ensureInitialSchemaLoaded() {
  const tableCheck = await query(
    `SELECT COUNT(*) AS cnt
     FROM INFORMATION_SCHEMA.TABLES
     WHERE TABLE_SCHEMA = ? AND TABLE_NAME = 'users'`,
    [env.db.database]
  );

  if (Number(tableCheck?.[0]?.cnt || 0) > 0) {
    return;
  }

  console.log(`[Bootstrap] Tabel belum ada di '${env.db.database}', menjalankan migrasi otomatis...`);
  const sqlPath = path.resolve(__dirname, '../../../database/migrations/001_initial_schema.sql');
  const sql = await fs.readFile(sqlPath, 'utf8');

  const conn = await mysql.createConnection({
    host: env.db.host,
    port: env.db.port,
    user: env.db.user,
    password: env.db.password,
    database: env.db.database,
    multipleStatements: true,
    charset: 'utf8mb4',
  });

  try {
    await conn.query(sql);
    console.log(`[Bootstrap] Migrasi otomatis 001_initial_schema.sql selesai di '${env.db.database}'.`);
  } finally {
    await conn.end();
  }
}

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
 * Memastikan seluruh skema tabel, kolom Face ID, kolom telemetri bot,
 * dan akun Admin awal tersedia otomatis saat server/Docker mulai berjalan.
 */
export async function ensureAdminAccount() {
  await ensureInitialSchemaLoaded();

  const addedUsername = await ensureUserColumn('username', 'VARCHAR(80) NULL DEFAULT NULL', 'name');
  if (addedUsername) {
    await query('ALTER TABLE `users` ADD UNIQUE KEY `uq_users_username` (`username`)').catch(() => {});
  }

  await ensureUserColumn('face_descriptor_encrypted', 'TEXT NULL DEFAULT NULL', 'telegram_chat_id');
  await ensureUserColumn('face_registered_at', 'DATETIME NULL DEFAULT NULL', 'face_descriptor_encrypted');
  await ensureUserColumn('face_failed_attempts', 'INT UNSIGNED NOT NULL DEFAULT 0', 'face_registered_at');
  await ensureUserColumn('face_locked_until', 'DATETIME NULL DEFAULT NULL', 'face_failed_attempts');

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
