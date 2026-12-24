-- =============================================================================
-- BugScoutWeb — Seed Data Opsional untuk Pengujian Lokal
-- Catatan: password hash di bawah ini adalah bcrypt untuk "BugScout123!"
-- =============================================================================

USE `bugscoutweb`;

INSERT IGNORE INTO `users` (`id`, `name`, `email`, `password_hash`, `role`, `scan_quota_daily`)
VALUES (
  1,
  'Admin Keamanan',
  'admin@bugscoutweb.local',
  '$2a$10$2b2c8b0f0f8f0f8f0f8f0uK5K5K5K5K5K5K5K5K5K5K5K5K5K5K5K',
  'admin',
  50
);
