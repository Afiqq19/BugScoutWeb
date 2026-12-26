import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import bcrypt from 'bcryptjs';
import mysql from 'mysql2/promise';
import { query } from '../config/database.js';
import { env } from '../config/env.js';
import { ensureAllUsersHaveCode, generateUniqueUserCode } from './userCodeService.js';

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

  // Kolom Multi-User Google Login & Kuota Paket Berbayar (QRIS)
  const addedGoogleSub = await ensureUserColumn('google_sub', 'VARCHAR(128) NULL DEFAULT NULL', 'face_locked_until');
  if (addedGoogleSub) {
    await query('ALTER TABLE `users` ADD UNIQUE KEY `uq_users_google_sub` (`google_sub`)').catch(() => {});
  }
  await ensureUserColumn('avatar_url', 'VARCHAR(512) NULL DEFAULT NULL', 'google_sub');
  await ensureUserColumn('scan_credits', 'INT UNSIGNED NOT NULL DEFAULT 0', 'avatar_url');
  await ensureUserColumn('audit_credits', 'INT UNSIGNED NOT NULL DEFAULT 0', 'scan_credits');
  await ensureUserColumn('defense_access', 'TINYINT(1) NOT NULL DEFAULT 0', 'audit_credits');
  await ensureUserColumn('active_plan', 'VARCHAR(64) NULL DEFAULT NULL', 'defense_access');
  await ensureUserColumn('plan_expires_at', 'DATETIME NULL DEFAULT NULL', 'active_plan');

  const addedUserCode = await ensureUserColumn('user_code', 'VARCHAR(10) NULL DEFAULT NULL', 'username');
  if (addedUserCode) {
    await query('ALTER TABLE `users` ADD UNIQUE KEY `uq_users_user_code` (`user_code`)').catch(() => {});
  }
  await ensureUserColumn('is_suspended', 'TINYINT(1) NOT NULL DEFAULT 0', 'role');
  await ensureUserColumn('terms_accepted_at', 'DATETIME NULL DEFAULT NULL', 'plan_expires_at');
  await ensureUserColumn('terms_version', 'VARCHAR(24) NULL DEFAULT NULL', 'terms_accepted_at');
  await ensureUserColumn('terms_accepted_ip', 'VARCHAR(64) NULL DEFAULT NULL', 'terms_version');
  await ensureUserColumn('terms_user_agent', 'VARCHAR(255) NULL DEFAULT NULL', 'terms_accepted_ip');

  // Tabel Laporan Bug / Error Sistem dari Pengguna
  await query(
    `CREATE TABLE IF NOT EXISTS \`bug_reports\` (
      \`id\` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
      \`report_code\` VARCHAR(32) NOT NULL,
      \`user_id\` BIGINT UNSIGNED NOT NULL,
      \`category\` VARCHAR(64) NOT NULL DEFAULT 'error_sistem',
      \`title\` VARCHAR(180) NOT NULL,
      \`page_url\` VARCHAR(255) NULL DEFAULT NULL,
      \`description\` TEXT NOT NULL,
      \`screenshot_data\` MEDIUMTEXT NULL,
      \`status\` ENUM('open', 'in_progress', 'resolved', 'rejected') NOT NULL DEFAULT 'open',
      \`admin_reply\` VARCHAR(500) NULL DEFAULT NULL,
      \`resolved_by\` BIGINT UNSIGNED NULL DEFAULT NULL,
      \`resolved_at\` DATETIME NULL DEFAULT NULL,
      \`created_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      \`updated_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (\`id\`),
      UNIQUE KEY \`uq_bug_reports_code\` (\`report_code\`),
      KEY \`idx_bug_reports_user\` (\`user_id\`, \`created_at\`),
      KEY \`idx_bug_reports_status\` (\`status\`, \`created_at\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`
  );

  // Tabel Live Chat Member <-> Admin (Socket.IO) & Thread Kontrol Agen AI
  await query(
    `CREATE TABLE IF NOT EXISTS \`support_messages\` (
      \`id\` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
      \`room_user_id\` BIGINT UNSIGNED NOT NULL,
      \`sender_id\` BIGINT UNSIGNED NULL DEFAULT NULL,
      \`sender_role\` ENUM('user', 'admin', 'ai', 'system') NOT NULL,
      \`sender_name\` VARCHAR(120) NOT NULL,
      \`message\` TEXT NULL,
      \`attachment_image\` MEDIUMTEXT NULL,
      \`related_order_code\` VARCHAR(48) NULL DEFAULT NULL,
      \`is_read_by_admin\` TINYINT(1) NOT NULL DEFAULT 0,
      \`is_read_by_user\` TINYINT(1) NOT NULL DEFAULT 0,
      \`created_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (\`id\`),
      KEY \`idx_support_room_created\` (\`room_user_id\`, \`created_at\`),
      KEY \`idx_support_unread_admin\` (\`is_read_by_admin\`, \`room_user_id\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`
  );

  await query(
    `CREATE TABLE IF NOT EXISTS \`support_threads\` (
      \`user_id\` BIGINT UNSIGNED NOT NULL,
      \`ai_paused\` TINYINT(1) NOT NULL DEFAULT 0,
      \`last_admin_reply_at\` DATETIME NULL DEFAULT NULL,
      \`last_message_at\` DATETIME NULL DEFAULT NULL,
      \`updated_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (\`user_id\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`
  );

  // Tabel konfigurasi aplikasi dinamis (QRIS Image, Merchant Info, Google Client ID)
  await query(
    `CREATE TABLE IF NOT EXISTS \`app_settings\` (
      \`setting_key\` VARCHAR(100) NOT NULL,
      \`setting_value\` MEDIUMTEXT NULL,
      \`updated_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (\`setting_key\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`
  );

  // Tabel transaksi pembayaran QRIS pengguna
  await query(
    `CREATE TABLE IF NOT EXISTS \`payment_orders\` (
      \`id\` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
      \`order_code\` VARCHAR(48) NOT NULL,
      \`user_id\` BIGINT UNSIGNED NOT NULL,
      \`plan_id\` VARCHAR(48) NOT NULL,
      \`plan_name\` VARCHAR(120) NOT NULL,
      \`base_amount\` INT UNSIGNED NOT NULL,
      \`unique_code\` SMALLINT UNSIGNED NOT NULL DEFAULT 0,
      \`total_amount\` INT UNSIGNED NOT NULL,
      \`payment_method\` VARCHAR(32) NOT NULL DEFAULT 'qris_manual',
      \`status\` ENUM('pending', 'waiting_verification', 'paid', 'rejected', 'expired') NOT NULL DEFAULT 'pending',
      \`proof_image_data\` MEDIUMTEXT NULL,
      \`payer_note\` VARCHAR(255) NULL DEFAULT NULL,
      \`admin_note\` VARCHAR(255) NULL DEFAULT NULL,
      \`approved_by\` BIGINT UNSIGNED NULL DEFAULT NULL,
      \`paid_at\` DATETIME NULL DEFAULT NULL,
      \`expires_at\` DATETIME NULL DEFAULT NULL,
      \`created_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (\`id\`),
      UNIQUE KEY \`uq_payment_orders_code\` (\`order_code\`),
      KEY \`idx_payment_orders_user\` (\`user_id\`, \`created_at\`),
      KEY \`idx_payment_orders_status\` (\`status\`, \`created_at\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`
  );

  // Tambahan kolom AI Verification & Anti-Duplikat Bukti pada payment_orders (idempotent)
  for (const [col, def, afterCol] of [
    ['proof_submitted_at', 'DATETIME NULL DEFAULT NULL', 'proof_image_data'],
    ['proof_sha256', 'VARCHAR(64) NULL DEFAULT NULL', 'proof_submitted_at'],
    ['ai_verdict', 'VARCHAR(24) NULL DEFAULT NULL', 'proof_sha256'],
    ['ai_score', 'TINYINT UNSIGNED NULL DEFAULT NULL', 'ai_verdict'],
    ['ai_summary', 'VARCHAR(500) NULL DEFAULT NULL', 'ai_score'],
    ['ai_details_json', 'TEXT NULL DEFAULT NULL', 'ai_summary'],
    ['ai_reference_no', 'VARCHAR(120) NULL DEFAULT NULL', 'ai_details_json'],
  ]) {
    const poCol = await query(
      `SELECT COUNT(*) AS cnt FROM INFORMATION_SCHEMA.COLUMNS
       WHERE TABLE_SCHEMA = ? AND TABLE_NAME = 'payment_orders' AND COLUMN_NAME = ?`,
      [env.db.database, col]
    );
    if (Number(poCol?.[0]?.cnt || 0) === 0) {
      await query(`ALTER TABLE \`payment_orders\` ADD COLUMN \`${col}\` ${def} AFTER \`${afterCol}\``);
    }
  }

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

  // Tambahan kolom AI Verification & Anti-Duplikat Bukti pada payment_orders (idempotent)
  for (const [col, def, afterCol] of [
    ['proof_submitted_at', 'DATETIME NULL DEFAULT NULL', 'proof_image_data'],
    ['proof_sha256', 'VARCHAR(64) NULL DEFAULT NULL', 'proof_submitted_at'],
    ['ai_verdict', 'VARCHAR(24) NULL DEFAULT NULL', 'proof_sha256'],
    ['ai_score', 'TINYINT UNSIGNED NULL DEFAULT NULL', 'ai_verdict'],
    ['ai_summary', 'VARCHAR(500) NULL DEFAULT NULL', 'ai_score'],
    ['ai_details_json', 'TEXT NULL DEFAULT NULL', 'ai_summary'],
    ['ai_reference_no', 'VARCHAR(120) NULL DEFAULT NULL', 'ai_details_json'],
  ]) {
    const poCol = await query(
      `SELECT COUNT(*) AS cnt FROM INFORMATION_SCHEMA.COLUMNS
       WHERE TABLE_SCHEMA = ? AND TABLE_NAME = 'payment_orders' AND COLUMN_NAME = ?`,
      [env.db.database, col]
    );
    if (Number(poCol?.[0]?.cnt || 0) === 0) {
      await query(`ALTER TABLE \`payment_orders\` ADD COLUMN \`${col}\` ${def} AFTER \`${afterCol}\``);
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
    await ensureAllUsersHaveCode();
    console.log(
      `[Auth] Akun Admin aktif: ${existingAdmin[0].username || '-'} / ${existingAdmin[0].email}`
    );
    return existingAdmin[0].id;
  }

  const passwordHash = await bcrypt.hash(env.admin.password, 10);
  const adminCode = await generateUniqueUserCode();
  const inserted = await query(
    `INSERT INTO users (name, username, user_code, email, password_hash, role, scan_quota_daily)
     VALUES (?, ?, ?, ?, ?, 'admin', ?)`,
    [env.admin.name, env.admin.username, adminCode, env.admin.email, passwordHash, env.admin.dailyQuota]
  );

  await ensureAllUsersHaveCode();
  console.log(`[Auth] Akun Admin awal dibuat: ${env.admin.username} / ${env.admin.email}`);
  return inserted.insertId;
}
