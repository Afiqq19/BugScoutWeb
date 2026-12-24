import crypto from 'node:crypto';
import dns from 'node:dns/promises';
import { env } from '../config/env.js';
import { query } from '../config/database.js';
import { assertSafeTargetUrl, safeFetch } from '../utils/ssrfGuard.js';
import { AppError } from '../middleware/errorHandler.js';

export function generateVerificationToken() {
  return `bsw_${crypto.randomBytes(18).toString('hex')}`;
}

export function buildVerificationInstructions(domainUrl, hostname, token) {
  const origin = new URL(domainUrl).origin;
  return {
    token,
    validityDays: env.verificationValidityDays,
    methods: {
      dns_txt: {
        label: 'DNS TXT Record',
        recordType: 'TXT',
        host: hostname,
        value: `bugscout-verify=${token}`,
        guide: `Tambahkan TXT record pada pengaturan DNS domain ${hostname} dengan nilai: bugscout-verify=${token}`,
      },
      meta_tag: {
        label: 'HTML Meta Tag',
        htmlTag: `<meta name="bugscout-verification" content="${token}" />`,
        guide: `Sisipkan tag meta berikut di dalam elemen <head> pada halaman utama ${origin}`,
      },
      file: {
        label: 'Upload File Verifikasi',
        filePath: `/.well-known/bugscout-verify-${token}.txt`,
        fullUrl: `${origin}/.well-known/bugscout-verify-${token}.txt`,
        fileContent: token,
        guide: `Buat file teks di ${origin}/.well-known/bugscout-verify-${token}.txt yang berisi teks persis: ${token}`,
      },
    },
  };
}

export function isTargetVerificationActive(target) {
  if (!target || !target.is_verified || !target.verified_until) {
    return false;
  }
  return new Date(target.verified_until).getTime() > Date.now();
}

async function verifyViaDnsTxt(hostname, token) {
  const expected = `bugscout-verify=${token}`;
  let txtRecords = [];
  try {
    txtRecords = await dns.resolveTxt(hostname);
  } catch {
    return { verified: false, reason: `Tidak ditemukan DNS TXT record pada domain ${hostname}.` };
  }

  const flattened = txtRecords.map((chunks) => chunks.join('').trim());
  const matched = flattened.some((record) => record === expected || record.includes(expected));

  return matched
    ? { verified: true }
    : {
        verified: false,
        reason: `DNS TXT record ditemukan tetapi tidak mengandung '${expected}'.`,
      };
}

async function verifyViaMetaTag(domainUrl, token) {
  const { response } = await safeFetch(domainUrl, { timeoutMs: 10000 });
  if (!response.ok) {
    return { verified: false, reason: `Halaman utama merespons HTTP ${response.status}.` };
  }
  const html = await response.text();
  const metaRegex =
    /<meta\s+[^>]*name=["']bugscout-verification["'][^>]*content=["']([^"']+)["'][^>]*>|<meta\s+[^>]*content=["']([^"']+)["'][^>]*name=["']bugscout-verification["'][^>]*>/i;
  const match = html.match(metaRegex);
  const content = match ? (match[1] || match[2] || '').trim() : null;

  if (content === token) {
    return { verified: true };
  }
  return {
    verified: false,
    reason: 'Meta tag bugscout-verification tidak ditemukan atau token tidak cocok pada HTML halaman utama.',
  };
}

async function verifyViaFile(domainUrl, token) {
  const origin = new URL(domainUrl).origin;
  const verifyUrl = `${origin}/.well-known/bugscout-verify-${token}.txt`;
  const { response } = await safeFetch(verifyUrl, { timeoutMs: 10000 });
  if (!response.ok) {
    return {
      verified: false,
      reason: `File verifikasi tidak dapat diakses di ${verifyUrl} (HTTP ${response.status}).`,
    };
  }
  const body = (await response.text()).trim();
  if (body === token || body.includes(token)) {
    return { verified: true };
  }
  return {
    verified: false,
    reason: 'Isi file verifikasi tidak sesuai dengan token yang diberikan.',
  };
}

export async function runDomainVerification(target, method, options = {}) {
  const { allowAdminDirect = false } = options;

  if (method === 'admin_direct') {
    if (!allowAdminDirect) {
      throw new AppError('Verifikasi langsung hanya diizinkan untuk akun Admin.', 403, 'FORBIDDEN');
    }
    await assertSafeTargetUrl(target.domain_url);

    const verifiedUntil = new Date(
      Date.now() + env.verificationValidityDays * 24 * 60 * 60 * 1000
    );

    await query(
      `UPDATE targets
       SET is_verified = 1, verified_until = ?
       WHERE id = ?`,
      [verifiedUntil, target.id]
    );

    await query(
      `UPDATE target_verifications
       SET verified_at = NOW()
       WHERE target_id = ?
       ORDER BY id DESC LIMIT 1`,
      [target.id]
    );

    return {
      verified: true,
      method: 'admin_direct',
      verifiedUntil: verifiedUntil.toISOString(),
    };
  }

  if (!['dns_txt', 'meta_tag', 'file'].includes(method)) {
    throw new AppError('Metode verifikasi harus salah satu dari: dns_txt, meta_tag, atau file.', 400, 'INVALID_METHOD');
  }

  // Pastikan target lolos proteksi SSRF sebelum melakukan panggilan keluar
  await assertSafeTargetUrl(target.domain_url);

  const verifications = await query(
    `SELECT * FROM target_verifications
     WHERE target_id = ?
     ORDER BY id DESC LIMIT 1`,
    [target.id]
  );

  if (!verifications.length) {
    throw new AppError('Token verifikasi untuk target ini tidak ditemukan.', 404, 'TOKEN_NOT_FOUND');
  }

  const verification = verifications[0];
  let result;

  if (method === 'dns_txt') {
    result = await verifyViaDnsTxt(target.normalized_host, verification.token);
  } else if (method === 'meta_tag') {
    result = await verifyViaMetaTag(target.domain_url, verification.token);
  } else {
    result = await verifyViaFile(target.domain_url, verification.token);
  }

  if (!result.verified) {
    return {
      verified: false,
      method,
      reason: result.reason,
    };
  }

  const verifiedUntil = new Date(
    Date.now() + env.verificationValidityDays * 24 * 60 * 60 * 1000
  );

  await query(
    `UPDATE target_verifications
     SET method = ?, verified_at = NOW()
     WHERE id = ?`,
    [method, verification.id]
  );

  await query(
    `UPDATE targets
     SET is_verified = 1, verified_until = ?
     WHERE id = ?`,
    [verifiedUntil, target.id]
  );

  return {
    verified: true,
    method,
    verifiedUntil: verifiedUntil.toISOString(),
  };
}
