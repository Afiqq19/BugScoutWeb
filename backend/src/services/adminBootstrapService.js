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

  // Pastikan tabel riwayat Audit Kodingan (SAST + CVE) tersedia otomatis di MariaDB
  await query(
    `CREATE TABLE IF NOT EXISTS \`code_audit_runs\` (
      \`id\` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
      \`user_id\` BIGINT UNSIGNED NOT NULL,
      \`source_type\` VARCHAR(32) NOT NULL DEFAULT 'server_mss',
      \`project_name\` VARCHAR(160) NOT NULL,
      \`project_path\` VARCHAR(500) NOT NULL,
      \`files_scanned\` INT UNSIGNED NOT NULL DEFAULT 0,
      \`skipped_compiled_files\` INT UNSIGNED NOT NULL DEFAULT 0,
      \`lines_scanned\` INT UNSIGNED NOT NULL DEFAULT 0,
      \`total_findings\` INT UNSIGNED NOT NULL DEFAULT 0,
      \`cve_count\` INT UNSIGNED NOT NULL DEFAULT 0,
      \`score\` TINYINT UNSIGNED NOT NULL DEFAULT 100,
      \`grade\` VARCHAR(4) NOT NULL DEFAULT 'A',
      \`summary_json\` MEDIUMTEXT NULL,
      \`findings_json\` MEDIUMTEXT NULL,
      \`cve_audit_json\` MEDIUMTEXT NULL,
      \`comparison_json\` TEXT NULL,
      \`ai_fix_prompt\` MEDIUMTEXT NULL,
      \`created_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (\`id\`),
      KEY \`idx_car_user_created\` (\`user_id\`, \`created_at\`),
      KEY \`idx_car_user_proj\` (\`user_id\`, \`project_name\`, \`id\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`
  );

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
