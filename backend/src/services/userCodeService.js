import crypto from 'node:crypto';
import { query } from '../config/database.js';

/**
 * Menghasilkan Kode Pengguna / NP unik tepat 5 digit angka (10000 - 99999)
 * agar mudah dikenali Admin & Member saat verifikasi pembayaran atau live chat.
 */
export async function generateUniqueUserCode() {
  for (let attempt = 0; attempt < 40; attempt += 1) {
    const num = 10000 + crypto.randomInt(0, 90000);
    const candidate = String(num);
    const existing = await query('SELECT id FROM users WHERE user_code = ? LIMIT 1', [candidate]);
    if (!existing.length) {
      return candidate;
    }
  }

  // Fallback jika hampir semua slot acak padat
  for (let fallback = 10000; fallback <= 99999; fallback += 1) {
    const candidate = String(fallback);
    const existing = await query('SELECT id FROM users WHERE user_code = ? LIMIT 1', [candidate]);
    if (!existing.length) {
      return candidate;
    }
  }
  return String(Math.floor(10000 + (Date.now() % 90000)));
}

/**
 * Pastikan seluruh akun (admin & user lama) memiliki Kode Pengguna (NP) 5 digit angka.
 */
export async function ensureAllUsersHaveCode() {
  const missing = await query(
    `SELECT id, role FROM users WHERE user_code IS NULL OR user_code = '' ORDER BY id ASC`
  );
  if (!missing.length) return;

  for (const row of missing) {
    const code = await generateUniqueUserCode();
    await query('UPDATE users SET user_code = ? WHERE id = ? AND (user_code IS NULL OR user_code = "")', [
      code,
      row.id,
    ]).catch(() => {});
  }
}
