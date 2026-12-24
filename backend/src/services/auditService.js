import { query } from '../config/database.js';

export async function recordAuditLog({
  userId,
  action,
  targetId = null,
  scanJobId = null,
  details = null,
  ipAddress = null,
}) {
  try {
    await query(
      `INSERT INTO audit_logs (user_id, action, target_id, scan_job_id, details_json, ip_address)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [
        userId,
        action,
        targetId,
        scanJobId,
        details ? JSON.stringify(details) : null,
        ipAddress,
      ]
    );
  } catch (err) {
    console.error('[AuditLog] Gagal mencatat audit log:', err.message);
  }
}
