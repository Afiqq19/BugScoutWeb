import crypto from 'node:crypto';
import { query } from '../config/database.js';
import { env } from '../config/env.js';
import {
  decodeQrisFromDataUrl,
  generateDynamicQrisBarcode,
  isValidQrisPayload,
  renderQrBarcodeDataUrl,
} from '../utils/qrisDynamic.js';

export const BILLING_PLANS = [
  {
    id: 'scan_single',
    name: 'Paket Scan Website (1x)',
    shortName: 'Scan Website 1x',
    badge: 'Eceran',
    billingType: 'one_time',
    price: 5000,
    originalPrice: 15000,
    promoLabel: 'Promo Launching',
    scanCredits: 1,
    auditCredits: 0,
    unlockDefense: false,
    durationDays: 0,
    description: '1x Scan Website lengkap (Quick/Deep Scan + Peta Pintu Masuk + Download PDF & Prompt AI scan tersebut).',
    features: [
      '1x Kuota Scan Keamanan Website (URL)',
      'Cek Header, SSL/TLS, Cookie, CORS & Peta Pintu Masuk',
      'Download Laporan PDF & Prompt AI Perbaikan',
    ],
  },
  {
    id: 'sast_single',
    name: 'Paket Audit Kodingan (1x)',
    shortName: 'Audit Kodingan 1x',
    badge: 'Eceran',
    billingType: 'one_time',
    price: 10000,
    originalPrice: 25000,
    promoLabel: 'Hemat 60%',
    scanCredits: 0,
    auditCredits: 1,
    unlockDefense: false,
    durationDays: 0,
    description: '1x Audit Celah Kodingan (SAST 44 aturan OWASP) langsung dari folder laptop Anda + cek CVE resmi OSV.dev.',
    features: [
      '1x Kuota Audit Kodingan Lokal (SAST 44 Aturan)',
      'Deteksi Paket Rentan CVE (npm & Composer OSV.dev)',
      'Laporan Baris Kode + Download PDF & Master Prompt AI',
    ],
  },
  {
    id: 'complete_single',
    name: 'Paket Komplit (Sekali Pakai)',
    shortName: 'Komplit 1 Proyek',
    badge: 'Best Value',
    billingType: 'one_time',
    price: 15000,
    originalPrice: 39000,
    promoLabel: 'Paket Hemat',
    scanCredits: 1,
    auditCredits: 1,
    unlockDefense: true,
    durationDays: 0,
    description: 'Paket lengkap 1 proyek: 1x Scan Website + 1x Audit Kodingan + Akses Penuh Penanganan Celah & PDF Gabungan.',
    features: [
      '1x Scan Website (URL) + 1x Audit Kodingan SAST & CVE',
      'Akses Penuh Menu Penanganan Celah (11 Panduan & Kode Aman)',
      'Download PDF Ringkasan Semua Website + Prompt AI Gabungan',
    ],
  },
  {
    id: 'complete_monthly',
    name: 'Paket Komplit Pro (Bulanan)',
    shortName: 'Komplit Pro 30 Hari',
    badge: 'Member Pro',
    billingType: 'monthly',
    price: 49000,
    originalPrice: 99000,
    promoLabel: 'Diskon 51%',
    scanCredits: 30,
    auditCredits: 30,
    unlockDefense: true,
    durationDays: 30,
    description: 'Untuk developer & agensi: maksimal 30x Scan Website + 30x Audit Kodingan + Unlimited Penanganan Celah. Masa aktif tepat 30 hari (seluruh sisa kuota hangus setelah 1 bulan meski baru 1x scan).',
    features: [
      'Status ★ MEMBER PRO selama 30 Hari penuh',
      'Hingga 30x Scan Website & 30x Audit Kodingan SAST/CVE',
      'Masa aktif tepat 30 hari (sisa kuota otomatis hangus saat habis bulan)',
    ],
  },
];

export async function getEffectivePlans() {
  let overrides = {};
  try {
    const raw = await getAppSetting('billing_plans_override', '');
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') overrides = parsed;
    }
  } catch {
    overrides = {};
  }

  return BILLING_PLANS.map((plan) => {
    const ov = overrides[plan.id] || {};
    const price = Math.max(1, Math.round(Number(ov.price ?? plan.price)));
    const rawOriginal = ov.originalPrice !== undefined ? Number(ov.originalPrice) : plan.originalPrice;
    const originalPrice =
      Number.isFinite(rawOriginal) && rawOriginal > price ? Math.round(rawOriginal) : 0;
    const discountPercent =
      originalPrice > price ? Math.round(((originalPrice - price) / originalPrice) * 100) : 0;
    const promoLabel =
      ov.promoLabel !== undefined ? String(ov.promoLabel).trim() : plan.promoLabel;

    return {
      ...plan,
      price,
      originalPrice,
      discountPercent,
      promoLabel,
    };
  });
}

export async function getEffectivePlanById(planId) {
  const plans = await getEffectivePlans();
  return plans.find((p) => p.id === planId) || null;
}

export function getPlanById(planId) {
  return BILLING_PLANS.find((p) => p.id === planId) || null;
}

export async function getAppSetting(key, fallback = '') {
  try {
    const rows = await query(
      'SELECT setting_value FROM app_settings WHERE setting_key = ? LIMIT 1',
      [key]
    );
    return rows.length && rows[0].setting_value !== null ? rows[0].setting_value : fallback;
  } catch {
    return fallback;
  }
}

export async function setAppSetting(key, value) {
  await query(
    `INSERT INTO app_settings (setting_key, setting_value)
     VALUES (?, ?)
     ON DUPLICATE KEY UPDATE setting_value = VALUES(setting_value)`,
    [key, value ?? '']
  );
}

export async function getActiveGoogleClientId() {
  const fromDb = String((await getAppSetting('google_client_id', '')) || '').trim();
  return fromDb || env.googleClientId || '';
}

export async function getActiveStaticQrisPayload() {
  const savedPayload = String((await getAppSetting('qris_static_payload', '')) || '').trim();
  if (savedPayload && isValidQrisPayload(savedPayload)) {
    return savedPayload;
  }
  const rawImg = await getAppSetting('qris_image_data', '');
  if (!rawImg) return '';
  const decoded = await decodeQrisFromDataUrl(rawImg);
  if (decoded) {
    await setAppSetting('qris_static_payload', decoded).catch(() => {});
    return decoded;
  }
  return '';
}

export async function getPublicQrisConfig() {
  const [qrisImage, merchantName, instructions, verificationMode, formatModeRaw, staticPayload] = await Promise.all([
    getAppSetting('qris_image_data', ''),
    getAppSetting('qris_merchant_name', 'BugScoutWeb Official'),
    getAppSetting(
      'qris_instructions',
      'Scan barcode QRIS di atas dengan DANA / GoPay / OVO / ShopeePay / Mobile Banking (nominal otomatis terisi pas sesuai harga paket), lalu unggah screenshot bukti bayar.'
    ),
    getAppSetting('qris_verification_mode', 'ai_assist'),
    getAppSetting('qris_format_mode', 'dynamic_010212'),
    getActiveStaticQrisPayload(),
  ]);

  const qrisFormatMode = ['dynamic_010212', 'static_with_amount', 'static_clean_barcode'].includes(formatModeRaw)
    ? formatModeRaw
    : 'dynamic_010212';

  let cleanBarcodeImage = qrisImage;
  if (staticPayload) {
    cleanBarcodeImage = await renderQrBarcodeDataUrl(staticPayload).catch(() => qrisImage);
  }

  const cleanInstructions = String(instructions || '').includes('termasuk 3 digit kode unik')
    ? qrisFormatMode === 'static_clean_barcode'
      ? 'Scan barcode QRIS di samping dengan DANA / GoPay / OVO / ShopeePay / Mobile Banking, masukkan nominal persis sesuai tagihan, lalu unggah screenshot bukti bayar.'
      : 'Scan barcode QRIS di samping dengan DANA / GoPay / OVO / ShopeePay / Mobile Banking (nominal otomatis terisi pas sesuai harga paket), lalu unggah screenshot bukti bayar.'
    : instructions;

  return {
    configured: Boolean(qrisImage || staticPayload),
    dynamicQrisSupported: Boolean(staticPayload) && qrisFormatMode !== 'static_clean_barcode',
    qrisFormatMode,
    qrisImage: cleanBarcodeImage,
    merchantName: merchantName || 'BugScoutWeb Official',
    instructions: cleanInstructions,
    verificationMode: verificationMode === 'ai_auto' ? 'ai_auto' : 'ai_assist',
  };
}

export async function attachDynamicQrToOrder(order) {
  if (!order) return order;
  if (order.status === 'paid' || order.status === 'rejected' || order.status === 'expired') {
    return order;
  }
  const [staticPayload, rawImg, formatModeRaw] = await Promise.all([
    getActiveStaticQrisPayload(),
    getAppSetting('qris_image_data', ''),
    getAppSetting('qris_format_mode', 'dynamic_010212'),
  ]);
  const formatMode = ['dynamic_010212', 'static_with_amount', 'static_clean_barcode'].includes(formatModeRaw)
    ? formatModeRaw
    : 'dynamic_010212';
  const [res, fallbackStaticBarcode] = await Promise.all([
    generateDynamicQrisBarcode({
      staticPayload,
      rawQrisImageDataUrl: rawImg,
      amount: order.total_amount,
      formatMode,
    }),
    staticPayload ? renderQrBarcodeDataUrl(staticPayload).catch(() => rawImg || '') : Promise.resolve(rawImg || ''),
  ]);
  return {
    ...order,
    qr_barcode_image: res.barcodeImage,
    qr_fallback_static_image: fallbackStaticBarcode || rawImg || '',
    is_dynamic_qris: res.isDynamic,
  };
}

export async function getAiVerificationSettings() {
  const [modeRaw, dbGeminiKey] = await Promise.all([
    getAppSetting('qris_verification_mode', 'ai_assist'),
    getAppSetting('ai_gemini_api_key', ''),
  ]);
  const cleanDbKey = String(dbGeminiKey || '').trim();
  const hasGemini = Boolean(cleanDbKey || env.ai.geminiApiKey);
  const hasOpenAi = Boolean(env.ai.openaiApiKey);
  return {
    verificationMode: modeRaw === 'ai_auto' ? 'ai_auto' : 'ai_assist',
    geminiApiKey: cleanDbKey,
    hasAiVisionKey: hasGemini || hasOpenAi,
    aiKeySource: cleanDbKey
      ? 'admin_panel'
      : env.ai.geminiApiKey
      ? 'server_env_gemini'
      : hasOpenAi
      ? 'server_env_openai'
      : 'none',
  };
}

export function generateOrderCode() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  const rnd = crypto.randomBytes(2).toString('hex').toUpperCase();
  return `BSW-${y}${m}${d}-${rnd}`;
}

/**
 * Sinkronisasi masa aktif paket (terutama Paket Bulanan 30 hari):
 * Jika plan_expires_at sudah lewat, SELURUH sisa kuota & status Member langsung hangus (0)
 * meskipun paket baru dipakai 1x scan.
 */
export async function syncUserPlanExpiration(userRecord) {
  if (!userRecord || userRecord.role === 'admin') return userRecord;
  if (!userRecord.plan_expires_at) return userRecord;

  const expiresMs = new Date(userRecord.plan_expires_at).getTime();
  if (Number.isNaN(expiresMs) || expiresMs > Date.now()) {
    return userRecord;
  }

  await query(
    `UPDATE users
     SET scan_credits = 0,
         audit_credits = 0,
         defense_access = 0,
         active_plan = NULL,
         plan_expires_at = NULL
     WHERE id = ?`,
    [userRecord.id]
  );

  return {
    ...userRecord,
    scan_credits: 0,
    audit_credits: 0,
    defense_access: 0,
    active_plan: null,
    plan_expires_at: null,
  };
}

/**
 * Mengaktifkan paket yang telah dibayar (dipanggil oleh ACC Admin atau Webhook Payment Gateway)
 */
export async function activatePaidOrder(orderId, approvedByUserId = null, adminNote = '') {
  const rows = await query('SELECT * FROM payment_orders WHERE id = ? LIMIT 1', [Number(orderId)]);
  if (!rows.length) {
    throw new Error('Order pembayaran tidak ditemukan.');
  }
  const order = rows[0];
  if (order.status === 'paid') {
    return order;
  }

  const plan = await getEffectivePlanById(order.plan_id);
  if (!plan) {
    throw new Error('Paket pada order tidak valid.');
  }

  const [rawUserRow] = await query(
    'SELECT id, role, scan_credits, audit_credits, defense_access, active_plan, plan_expires_at FROM users WHERE id = ? LIMIT 1',
    [order.user_id]
  );
  if (!rawUserRow) {
    throw new Error('Akun pengguna pemilik order tidak ditemukan.');
  }
  const userRow = await syncUserPlanExpiration(rawUserRow);

  const nextScanCredits = Number(userRow.scan_credits || 0) + Number(plan.scanCredits || 0);
  const nextAuditCredits = Number(userRow.audit_credits || 0) + Number(plan.auditCredits || 0);
  const nextDefense = userRow.defense_access || plan.unlockDefense ? 1 : 0;

  let nextExpiresAt = userRow.plan_expires_at ? new Date(userRow.plan_expires_at) : null;
  if (plan.durationDays > 0) {
    const baseTime =
      nextExpiresAt && nextExpiresAt.getTime() > Date.now() ? nextExpiresAt.getTime() : Date.now();
    nextExpiresAt = new Date(baseTime + plan.durationDays * 24 * 60 * 60 * 1000);
  }

  await query(
    `UPDATE users
     SET scan_credits = ?, audit_credits = ?, defense_access = ?,
         active_plan = ?, plan_expires_at = ?, scan_quota_daily = GREATEST(scan_quota_daily, 30)
     WHERE id = ?`,
    [
      nextScanCredits,
      nextAuditCredits,
      nextDefense,
      plan.id,
      nextExpiresAt,
      userRow.id,
    ]
  );

  await query(
    `UPDATE payment_orders
     SET status = 'paid', paid_at = NOW(), approved_by = ?, admin_note = ?
     WHERE id = ?`,
    [approvedByUserId, String(adminNote || '').slice(0, 250) || null, order.id]
  );

  const [updated] = await query('SELECT * FROM payment_orders WHERE id = ? LIMIT 1', [order.id]);
  return updated;
}
