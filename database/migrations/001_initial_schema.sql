-- =============================================================================
-- BugScoutWeb — Skema Database Lengkap untuk MariaDB v10.5+ (utf8mb4)
-- Migration: 001_initial_schema.sql
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Tabel users
-- Menyimpan akun pengguna, peran (role), dan batas kuota scan harian
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `users` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `name` VARCHAR(120) NOT NULL,
  `username` VARCHAR(80) NULL DEFAULT NULL,
  `email` VARCHAR(191) NOT NULL,
  `password_hash` VARCHAR(255) NOT NULL,
  `role` ENUM('user', 'admin') NOT NULL DEFAULT 'user',
  `scan_quota_daily` INT UNSIGNED NOT NULL DEFAULT 10,
  `telegram_chat_id` VARCHAR(64) NULL DEFAULT NULL,
  `face_descriptor_encrypted` TEXT NULL DEFAULT NULL,
  `face_registered_at` DATETIME NULL DEFAULT NULL,
  `face_failed_attempts` INT UNSIGNED NOT NULL DEFAULT 0,
  `face_locked_until` DATETIME NULL DEFAULT NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_users_username` (`username`),
  UNIQUE KEY `uq_users_email` (`email`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- -----------------------------------------------------------------------------
-- 2. Tabel targets
-- Menyimpan target domain yang didaftarkan, status verifikasi + masa berlaku,
-- serta kredensial akun uji coba dalam bentuk terenkripsi (AES-256-GCM)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `targets` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `user_id` BIGINT UNSIGNED NOT NULL,
  `domain_url` VARCHAR(512) NOT NULL,
  `normalized_host` VARCHAR(255) NOT NULL,
  `is_verified` TINYINT(1) NOT NULL DEFAULT 0,
  `verified_until` DATETIME NULL DEFAULT NULL,
  `auth_credentials_encrypted` TEXT NULL DEFAULT NULL COMMENT 'AES-256-GCM JSON terenkripsi: {loginUrl, username, password, usernameSelector, passwordSelector, submitSelector}',
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_targets_user_id` (`user_id`),
  KEY `idx_targets_host` (`normalized_host`),
  KEY `idx_targets_verified` (`is_verified`, `verified_until`),
  CONSTRAINT `fk_targets_user`
    FOREIGN KEY (`user_id`) REFERENCES `users` (`id`)
    ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- -----------------------------------------------------------------------------
-- 3. Tabel target_verifications
-- Menyimpan token & metode verifikasi kepemilikan domain (DNS TXT / Meta Tag / File)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `target_verifications` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `target_id` BIGINT UNSIGNED NOT NULL,
  `method` ENUM('dns_txt', 'meta_tag', 'file') NOT NULL,
  `token` VARCHAR(128) NOT NULL,
  `verified_at` DATETIME NULL DEFAULT NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_target_verifications_token` (`token`),
  KEY `idx_target_verifications_target` (`target_id`, `method`),
  CONSTRAINT `fk_target_verifications_target`
    FOREIGN KEY (`target_id`) REFERENCES `targets` (`id`)
    ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- -----------------------------------------------------------------------------
-- 4. Tabel scan_jobs
-- Menyimpan antrean, konfigurasi, status, skor A-F, dan rincian skor kategori
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `scan_jobs` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `target_id` BIGINT UNSIGNED NOT NULL,
  `scan_mode` ENUM('quick', 'deep') NOT NULL DEFAULT 'quick',
  `status` ENUM('queued', 'running', 'completed', 'failed', 'cancelled') NOT NULL DEFAULT 'queued',
  `progress_percent` TINYINT UNSIGNED NOT NULL DEFAULT 0,
  `progress_message` VARCHAR(255) NULL DEFAULT NULL,
  `estimated_seconds` INT UNSIGNED NULL DEFAULT NULL,
  `use_auth_bot` TINYINT(1) NOT NULL DEFAULT 0,
  `rate_limit_ms` INT UNSIGNED NOT NULL DEFAULT 500,
  `timeout_ms` INT UNSIGNED NOT NULL DEFAULT 10000,
  `max_pages` INT UNSIGNED NOT NULL DEFAULT 10,
  `security_score` TINYINT UNSIGNED NULL DEFAULT NULL,
  `security_grade` ENUM('A', 'B', 'C', 'D', 'E', 'F') NULL DEFAULT NULL,
  `category_scores_json` LONGTEXT NULL DEFAULT NULL COMMENT 'JSON rincian skor per kategori keamanan',
  `tech_stack_json` LONGTEXT NULL DEFAULT NULL COMMENT 'JSON hasil deteksi tech stack',
  `error_message` TEXT NULL DEFAULT NULL,
  `started_at` DATETIME NULL DEFAULT NULL,
  `finished_at` DATETIME NULL DEFAULT NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_scan_jobs_target` (`target_id`, `created_at`),
  KEY `idx_scan_jobs_status` (`status`),
  CONSTRAINT `fk_scan_jobs_target`
    FOREIGN KEY (`target_id`) REFERENCES `targets` (`id`)
    ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- -----------------------------------------------------------------------------
-- 5. Tabel findings
-- Menyimpan temuan per scan, mapping OWASP Top 10, snippet perbaikan, dan status diff
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `findings` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `scan_job_id` BIGINT UNSIGNED NOT NULL,
  `fingerprint` VARCHAR(64) NOT NULL COMMENT 'SHA-256 hash untuk perbandingan temuan antar scan',
  `category` VARCHAR(64) NOT NULL,
  `title` VARCHAR(255) NOT NULL,
  `severity` ENUM('low', 'medium', 'high', 'critical') NOT NULL,
  `owasp_category` VARCHAR(120) NOT NULL,
  `url_affected` VARCHAR(1024) NOT NULL,
  `evidence_summary` TEXT NOT NULL,
  `remediation` TEXT NOT NULL,
  `config_snippet` TEXT NULL DEFAULT NULL,
  `status` ENUM('new', 'existing', 'resolved') NOT NULL DEFAULT 'new',
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_findings_scan_job` (`scan_job_id`, `severity`),
  KEY `idx_findings_fingerprint` (`fingerprint`),
  CONSTRAINT `fk_findings_scan_job`
    FOREIGN KEY (`scan_job_id`) REFERENCES `scan_jobs` (`id`)
    ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- -----------------------------------------------------------------------------
-- 6. Tabel ai_reports
-- Menyimpan ringkasan eksekutif & panduan rekomendasi berbahasa Indonesia dari LLM
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `ai_reports` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `scan_job_id` BIGINT UNSIGNED NOT NULL,
  `executive_summary` TEXT NOT NULL,
  `recommendations_md` LONGTEXT NOT NULL,
  `model_used` VARCHAR(80) NULL DEFAULT NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_ai_reports_scan_job` (`scan_job_id`),
  CONSTRAINT `fk_ai_reports_scan_job`
    FOREIGN KEY (`scan_job_id`) REFERENCES `scan_jobs` (`id`)
    ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- -----------------------------------------------------------------------------
-- 7. Tabel scan_schedules
-- Menyimpan penjadwalan scan berkala (harian/mingguan) & kanal notifikasi
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `scan_schedules` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `target_id` BIGINT UNSIGNED NOT NULL,
  `scan_mode` ENUM('quick', 'deep') NOT NULL DEFAULT 'quick',
  `frequency` ENUM('daily', 'weekly') NOT NULL DEFAULT 'weekly',
  `notify_channel` ENUM('email', 'telegram') NOT NULL DEFAULT 'email',
  `is_active` TINYINT(1) NOT NULL DEFAULT 1,
  `last_run_at` DATETIME NULL DEFAULT NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_scan_schedules_active` (`is_active`, `frequency`),
  KEY `idx_scan_schedules_target` (`target_id`),
  CONSTRAINT `fk_scan_schedules_target`
    FOREIGN KEY (`target_id`) REFERENCES `targets` (`id`)
    ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- -----------------------------------------------------------------------------
-- 8. Tabel audit_logs
-- Mencatat jejak audit: siapa melakukan apa, pada target/scan mana, dan kapan
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `audit_logs` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `user_id` BIGINT UNSIGNED NOT NULL,
  `action` VARCHAR(100) NOT NULL,
  `target_id` BIGINT UNSIGNED NULL DEFAULT NULL,
  `scan_job_id` BIGINT UNSIGNED NULL DEFAULT NULL,
  `details_json` TEXT NULL DEFAULT NULL,
  `ip_address` VARCHAR(64) NULL DEFAULT NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_audit_logs_user` (`user_id`, `created_at`),
  KEY `idx_audit_logs_target` (`target_id`),
  KEY `idx_audit_logs_scan_job` (`scan_job_id`),
  CONSTRAINT `fk_audit_logs_user`
    FOREIGN KEY (`user_id`) REFERENCES `users` (`id`)
    ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `fk_audit_logs_target`
    FOREIGN KEY (`target_id`) REFERENCES `targets` (`id`)
    ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT `fk_audit_logs_scan_job`
    FOREIGN KEY (`scan_job_id`) REFERENCES `scan_jobs` (`id`)
    ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- -----------------------------------------------------------------------------
-- 9. Tabel ai_chat_messages
-- Menyimpan riwayat chat tanya-jawab AI per temuan spesifik
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `ai_chat_messages` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `finding_id` BIGINT UNSIGNED NOT NULL,
  `user_id` BIGINT UNSIGNED NOT NULL,
  `role` ENUM('user', 'ai') NOT NULL,
  `message` TEXT NOT NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_ai_chat_finding_user` (`finding_id`, `user_id`, `created_at`),
  CONSTRAINT `fk_ai_chat_finding`
    FOREIGN KEY (`finding_id`) REFERENCES `findings` (`id`)
    ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `fk_ai_chat_user`
    FOREIGN KEY (`user_id`) REFERENCES `users` (`id`)
    ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- -----------------------------------------------------------------------------
-- 10. Tabel scan_screenshots (Pendukung Fitur Bot Playwright)
-- Menyimpan metadata dan path screenshot halaman yang dikunjungi bot
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `scan_screenshots` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `scan_job_id` BIGINT UNSIGNED NOT NULL,
  `page_url` VARCHAR(1024) NOT NULL,
  `page_title` VARCHAR(255) NULL DEFAULT NULL,
  `http_status` SMALLINT UNSIGNED NULL DEFAULT NULL,
  `load_time_ms` INT UNSIGNED NULL DEFAULT NULL,
  `console_errors_count` INT UNSIGNED NOT NULL DEFAULT 0,
  `console_errors_json` TEXT NULL DEFAULT NULL,
  `page_metrics_json` TEXT NULL DEFAULT NULL,
  `file_path` VARCHAR(512) NOT NULL,
  `captured_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_scan_screenshots_job` (`scan_job_id`),
  CONSTRAINT `fk_scan_screenshots_job`
    FOREIGN KEY (`scan_job_id`) REFERENCES `scan_jobs` (`id`)
    ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
