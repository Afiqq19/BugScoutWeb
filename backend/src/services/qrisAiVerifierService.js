import crypto from 'node:crypto';
import { query } from '../config/database.js';
import { env } from '../config/env.js';

const JAKARTA_TZ = 'Asia/Jakarta';

function formatJakartaDate(dateInput) {
  const d = dateInput instanceof Date ? dateInput : new Date(dateInput);
  if (Number.isNaN(d.getTime())) return null;
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: JAKARTA_TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(d);
  const map = Object.fromEntries(parts.map((p) => [p.type, p.value]));
  return `${map.year}-${map.month}-${map.day}`;
}

function formatJakartaDateTime(dateInput) {
  const d = dateInput instanceof Date ? dateInput : new Date(dateInput);
  if (Number.isNaN(d.getTime())) return '-';
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: JAKARTA_TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).formatToParts(d);
  const map = Object.fromEntries(parts.map((p) => [p.type, p.value]));
  const hour = map.hour === '24' ? '00' : map.hour;
  return `${map.year}-${map.month}-${map.day} ${hour}:${map.minute}:${map.second} WIB`;
}

function normalizeDateString(raw) {
  const s = String(raw || '').trim();
  if (!s) return null;
  const iso = s.match(/\b(20\d{2})[-/](\d{1,2})[-/](\d{1,2})\b/);
  if (iso) {
    return `${iso[1]}-${iso[2].padStart(2, '0')}-${iso[3].padStart(2, '0')}`;
  }
  const dmy = s.match(/\b(\d{1,2})[-/](\d{1,2})[-/](20\d{2})\b/);
  if (dmy) {
    return `${dmy[3]}-${dmy[2].padStart(2, '0')}-${dmy[1].padStart(2, '0')}`;
  }
  return null;
}

function normalizeTimeString(raw) {
  const s = String(raw || '').trim().replace(/\./g, ':');
  const m = s.match(/\b(\d{1,2}):(\d{2})(?::(\d{2}))?\b/);
  if (!m) return null;
  const hh = Number(m[1]);
  const mm = Number(m[2]);
  const ss = Number(m[3] || 0);
  if (hh > 23 || mm > 59 || ss > 59) return null;
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}`;
}

function normalizeAmountInt(raw) {
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    return Math.round(raw);
  }
  const str = String(raw || '').trim();
  if (!str) return null;
  // Hilangkan desimal ",00" atau ".00" di belakang sebelum strip non-digit
  const withoutDecimals = str.replace(/[,.]00\b/, '');
  const digits = withoutDecimals.replace(/[^\d]/g, '');
  if (!digits) return null;
  const n = Number(digits);
  return Number.isFinite(n) && n > 0 ? n : null;
}

function parseDataUrlImage(dataUrl) {
  const m = String(dataUrl || '').trim().match(/^data:(image\/(?:png|jpeg|jpg|webp));base64,(.+)$/i);
  if (!m) return null;
  const mimeType = m[1].toLowerCase() === 'image/jpg' ? 'image/jpeg' : m[1].toLowerCase();
  const base64Data = m[2];
  const buffer = Buffer.from(base64Data, 'base64');
  const sha256 = crypto.createHash('sha256').update(buffer).digest('hex');
  return { mimeType, base64Data, buffer, sha256 };
}

function extractJsonObject(text) {
  const raw = String(text || '').trim();
  if (!raw) return null;
  const stripped = raw
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/```\s*$/i, '')
    .trim();
  try {
    return JSON.parse(stripped);
  } catch {
    const match = stripped.match(/\{[\s\S]*\}/);
    if (!match) return null;
    try {
      return JSON.parse(match[0]);
    } catch {
      return null;
    }
  }
}

const GEMINI_VISION_MODELS = [
  'gemini-3.5-flash-lite',
  'gemini-3.8-flash',
  'gemini-3.6-flash',
  'gemini-2.5-flash',
];

function getGeminiVisionCandidates() {
  const configured = String(env.ai.geminiModel || '').trim();
  const list =
    configured && !configured.startsWith('gemini-2.0-flash')
      ? [configured, ...GEMINI_VISION_MODELS]
      : [...GEMINI_VISION_MODELS];
  return [...new Set(list)].slice(0, 3);
}

async function analyzeWithGeminiVision({ apiKey, mimeType, base64Data, prompt }) {
  const candidates = getGeminiVisionCandidates();
  let lastError = null;

  for (const model of candidates) {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      model
    )}:generateContent`;

    let res;
    try {
      res = await fetch(endpoint, {
        method: 'POST',
        signal: AbortSignal.timeout(9000),
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey,
        },
        body: JSON.stringify({
          contents: [
            {
              role: 'user',
              parts: [
                { text: prompt },
                { inline_data: { mime_type: mimeType, data: base64Data } },
              ],
            },
          ],
          generationConfig: {
            temperature: 0.1,
            maxOutputTokens: 700,
            responseMimeType: 'application/json',
          },
        }),
      });
    } catch (fetchErr) {
      lastError = new Error(`Gemini Vision (${model}) timeout/jaringan: ${fetchErr.message}`);
      continue;
    }

    if (res.ok) {
      const data = await res.json();
      return { text: data?.candidates?.[0]?.content?.parts?.[0]?.text || '', model };
    }

    const errText = await res.text().catch(() => '');
    lastError = new Error(`Gemini Vision (${model}) HTTP ${res.status}: ${errText.slice(0, 180)}`);
    if (![404, 429, 503].includes(res.status)) {
      throw lastError;
    }
  }

  throw lastError || new Error('Semua model Gemini Vision gagal dihubungi.');
}

async function analyzeWithOpenAiVision({ apiKey, mimeType, base64Data, prompt }) {
  const model = env.ai.openaiModel || 'gpt-4o-mini';
  const res = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model,
      temperature: 0.1,
      max_tokens: 700,
      response_format: { type: 'json_object' },
      messages: [
        {
          role: 'user',
          content: [
            { type: 'text', text: prompt },
            {
              type: 'image_url',
              image_url: { url: `data:${mimeType};base64,${base64Data}` },
            },
          ],
        },
      ],
    }),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`OpenAI Vision HTTP ${res.status}: ${errText.slice(0, 180)}`);
  }

  const data = await res.json();
  return data?.choices?.[0]?.message?.content || '';
}

export async function quickCheckProofHashAndDup(orderId, proofDataUrl) {
  const parsedImg = parseDataUrlImage(proofDataUrl);
  if (!parsedImg) {
    return {
      hardReject: true,
      code: 'INVALID_PROOF',
      message: 'Bukti transfer harus berupa gambar PNG/JPG/WEBP yang valid.',
      proofSha256: null,
    };
  }
  const dupHashRows = await query(
    `SELECT id, order_code, status
     FROM payment_orders
     WHERE proof_sha256 = ? AND id != ? AND status IN ('waiting_verification', 'paid')
     LIMIT 1`,
    [parsedImg.sha256, Number(orderId)]
  );
  if (dupHashRows.length) {
    return {
      hardReject: true,
      code: 'DUPLICATE_PROOF',
      message: 'Bukti pembayaran ini sudah pernah digunakan sebelumnya. Gunakan bukti transaksi baru yang sah.',
      proofSha256: parsedImg.sha256,
      duplicateOrderCode: dupHashRows[0].order_code,
    };
  }
  return { hardReject: false, parsedImg, proofSha256: parsedImg.sha256 };
}

/**
 * Verifikasi Bukti Transfer QRIS secara berlapis:
 * 1. Anti-duplikat hash gambar (SHA-256)
 * 2. AI Vision membaca isi struk (Status, Nominal + Kode Unik, Tanggal, Jam, Merchant, No. Referensi)
 * 3. Anti-duplikat Nomor Referensi / ID Transaksi QRIS
 * 4. Validasi tanggal hari order & jam transaksi harus sesudah/sekitar jam order dibuat (WIB)
 */
export async function verifyQrisProof({
  order,
  proofDataUrl,
  merchantName = 'BugScoutWeb Official',
  geminiApiKey = '',
}) {
  const quickCheck = await quickCheckProofHashAndDup(order.id, proofDataUrl);
  if (quickCheck.hardReject) {
    return {
      hardReject: true,
      code: quickCheck.code,
      message: quickCheck.message,
      verdict: 'reject',
      score: 0,
      summary: quickCheck.duplicateOrderCode
        ? `Ditolak: gambar duplikat milik ${quickCheck.duplicateOrderCode}.`
        : quickCheck.message,
      proofSha256: quickCheck.proofSha256,
      referenceNo: null,
      details: {
        duplicateOrderCode: quickCheck.duplicateOrderCode || null,
        checks: [],
      },
    };
  }
  const { parsedImg } = quickCheck;

  const orderCreatedDate = new Date(order.created_at || Date.now());
  const orderDateWib = formatJakartaDate(orderCreatedDate);
  const todayDateWib = formatJakartaDate(new Date());
  const orderTimeWibText = formatJakartaDateTime(orderCreatedDate);
  const nowWibText = formatJakartaDateTime(new Date());

  const activeGeminiKey = String(geminiApiKey || env.ai.geminiApiKey || '').trim();
  const activeOpenAiKey = String(env.ai.openaiApiKey || '').trim();

  if (!activeGeminiKey && !activeOpenAiKey) {
    return {
      hardReject: false,
      verdict: 'review',
      score: 50,
      summary:
        'Anti-duplikat SHA-256 lolos. AI Vision belum aktif (isi Gemini API Key di Pengaturan QRIS agar AI bisa cek tanggal, jam & nominal otomatis).',
      proofSha256: parsedImg.sha256,
      referenceNo: null,
      details: {
        aiConfigured: false,
        orderTimeWibText,
        checks: [
          { label: 'Anti-Duplikat File (SHA-256)', ok: true, info: 'Belum pernah dipakai' },
          { label: 'AI Vision Scanner', ok: false, info: 'Gemini API Key belum diatur' },
        ],
      },
    };
  }

  const prompt = `Anda adalah auditor pembayaran QRIS Indonesia (DANA, GoPay, OVO, ShopeePay, BCA, BRI, Mandiri, BNI, SeaBank, QRIS Bank).
Periksa gambar bukti transfer yang diunggah user dan ekstrak data APA ADANYA dengan teliti.

KONTEKS ORDER SAAT INI:
- Order Code: ${order.order_code}
- Nominal Tagihan Wajib (termasuk kode unik): Rp ${order.total_amount} (Nominal dasar: Rp ${order.base_amount}, kode unik: +${order.unique_code})
- Merchant Tujuan: ${merchantName}
- Waktu Order Dibuat: ${orderTimeWibText}
- Waktu Upload Sekarang: ${nowWibText}

Kembalikan HANYA JSON valid dengan struktur persis seperti ini (jangan teks lain):
{
  "is_payment_receipt": true/false,
  "is_success_status": true/false,
  "detected_status_text": "teks status pada struk atau null",
  "detected_amount": angka_integer_rupiah_atau_null,
  "detected_date": "YYYY-MM-DD atau null",
  "detected_time": "HH:MM:SS (format 24 jam) atau null",
  "detected_merchant": "nama merchant/penerima atau null",
  "reference_no": "nomor referensi / ID transaksi / RRN atau null",
  "payment_app": "DANA/GoPay/OVO/BCA/dll atau null",
  "notes": "ringkasan singkat 1 kalimat Bahasa Indonesia"
}`;

  let aiRawText = '';
  let aiProviderUsed = '';
  try {
    if (activeGeminiKey) {
      const gemRes = await analyzeWithGeminiVision({
        apiKey: activeGeminiKey,
        mimeType: parsedImg.mimeType,
        base64Data: parsedImg.base64Data,
        prompt,
      });
      aiRawText = gemRes.text;
      aiProviderUsed = gemRes.model;
    } else if (activeOpenAiKey) {
      aiProviderUsed = env.ai.openaiModel || 'gpt-4o-mini';
      aiRawText = await analyzeWithOpenAiVision({
        apiKey: activeOpenAiKey,
        mimeType: parsedImg.mimeType,
        base64Data: parsedImg.base64Data,
        prompt,
      });
    }
  } catch (err) {
    return {
      hardReject: false,
      verdict: 'review',
      score: 40,
      summary: `AI Vision sementara tidak dapat memproses gambar (${err.message.slice(0, 120)}). Silakan cek manual Admin.`,
      proofSha256: parsedImg.sha256,
      referenceNo: null,
      details: {
        aiConfigured: true,
        aiError: err.message,
        checks: [
          { label: 'Anti-Duplikat File (SHA-256)', ok: true, info: 'Lolos' },
          { label: 'Pemindaian AI Vision', ok: false, info: err.message.slice(0, 100) },
        ],
      },
    };
  }

  const parsed = extractJsonObject(aiRawText);
  if (!parsed) {
    return {
      hardReject: false,
      verdict: 'review',
      score: 40,
      summary: 'AI tidak dapat membaca format JSON struk ini. Silakan periksa manual oleh Admin.',
      proofSha256: parsedImg.sha256,
      referenceNo: null,
      details: { aiConfigured: true, aiProviderUsed, checks: [] },
    };
  }

  const isReceipt = Boolean(parsed.is_payment_receipt);
  const isSuccess = Boolean(parsed.is_success_status);
  const detectedAmount = normalizeAmountInt(parsed.detected_amount);
  const detectedDate = normalizeDateString(parsed.detected_date);
  const detectedTime = normalizeTimeString(parsed.detected_time);
  const detectedMerchant = parsed.detected_merchant ? String(parsed.detected_merchant).trim() : null;
  const referenceNo = parsed.reference_no
    ? String(parsed.reference_no).trim().replace(/\s+/g, '').slice(0, 120)
    : null;

  // 2. Anti-duplikat Nomor Referensi / RRN QRIS (tahan screenshot ulang / crop!)
  if (referenceNo && referenceNo.length >= 6) {
    const dupRefRows = await query(
      `SELECT id, order_code, status
       FROM payment_orders
       WHERE ai_reference_no = ? AND id != ? AND status IN ('waiting_verification', 'paid')
       LIMIT 1`,
      [referenceNo, Number(order.id)]
    );
    if (dupRefRows.length) {
      return {
        hardReject: true,
        code: 'DUPLICATE_REFERENCE',
        message: `Struk QRIS ini ditolak karena Nomor Referensi "${referenceNo}" sudah pernah dipakai pada transaksi ${dupRefRows[0].order_code}!`,
        verdict: 'reject',
        score: 0,
        summary: `Ditolak: Ref QRIS ${referenceNo} sudah dipakai di ${dupRefRows[0].order_code}.`,
        proofSha256: parsedImg.sha256,
        referenceNo,
        details: { duplicateOrderCode: dupRefRows[0].order_code, referenceNo, checks: [] },
      };
    }
  }

  // 3. Evaluasi aturan deterministik di server (Nominal, Tanggal hari ini, & Jam pasca-order)
  const expectedTotal = Number(order.total_amount);
  const expectedBase = Number(order.base_amount);
  const exactAmountMatch = detectedAmount !== null && detectedAmount === expectedTotal;
  const baseOnlyMatch = detectedAmount !== null && detectedAmount === expectedBase;

  const dateMatchesOrderDay =
    Boolean(detectedDate) && (detectedDate === orderDateWib || detectedDate === todayDateWib);

  let timeAfterOrder = false;
  let timeBeforeOrder = false;
  let timeDiffText = 'Jam pada struk tidak terbaca';

  const orderClockWib = orderCreatedDate.toLocaleTimeString('id-ID', {
    timeZone: 'Asia/Jakarta',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });

  if (detectedDate && detectedTime) {
    const receiptIso = `${detectedDate}T${detectedTime}+07:00`;
    const receiptTs = Date.parse(receiptIso);
    if (!Number.isNaN(receiptTs)) {
      const diffMs = receiptTs - orderCreatedDate.getTime();
      const futureMs = receiptTs - Date.now();
      const diffMin = Math.round(diffMs / 60000);
      // Toleransi clock skew -3 menit sebelum order dibuat, dan maksimal +10 menit ke depan
      if (diffMs >= -180000 && futureMs <= 600000) {
        timeAfterOrder = true;
        timeDiffText =
          diffMin >= 0
            ? `${detectedTime} WIB (Buat QRIS: ${orderClockWib} WIB, +${diffMin} mnt)`
            : `${detectedTime} WIB (Buat QRIS: ${orderClockWib} WIB)`;
      } else if (diffMs < -180000) {
        timeBeforeOrder = true;
        timeDiffText = `${detectedTime} WIB (${Math.abs(diffMin)} mnt SEBELUM buat QRIS @ ${orderClockWib} WIB)`;
      } else {
        timeDiffText = `${detectedTime} WIB (melebihi waktu sekarang)`;
      }
    }
  }

  const checks = [
    {
      label: 'Status Struk Berhasil',
      ok: isReceipt && isSuccess,
      info: parsed.detected_status_text || (isSuccess ? 'Terbaca Sukses/Berhasil' : 'Bukan struk sukses'),
    },
    {
      label: `Nominal Persis (Rp ${expectedTotal.toLocaleString('id-ID')})`,
      ok: exactAmountMatch,
      info:
        detectedAmount !== null
          ? `Terbaca Rp ${detectedAmount.toLocaleString('id-ID')}${baseOnlyMatch ? ' (kurang kode unik)' : ''}`
          : 'Nominal tidak terbaca',
    },
    {
      label: `Tanggal Hari Order (${orderDateWib})`,
      ok: dateMatchesOrderDay,
      info: detectedDate ? `Terbaca ${detectedDate}` : 'Tanggal tidak terbaca',
    },
    {
      label: 'Jam Lewat/Sesudah Buat QRIS',
      ok: timeAfterOrder,
      info: timeDiffText,
    },
    {
      label: 'Anti-Duplikat Struk & Ref',
      ok: true,
      info: referenceNo ? `Ref unik: ${referenceNo}` : 'Hash unik (Ref tidak tercetak)',
    },
  ];

  let score = 0;
  if (isReceipt && isSuccess) score += 25;
  if (exactAmountMatch) score += 30;
  else if (baseOnlyMatch) score += 10;
  if (dateMatchesOrderDay) score += 20;
  if (timeAfterOrder) score += 25;

  let verdict = 'review';
  const problems = [];

  if (!isReceipt || !isSuccess) {
    verdict = 'reject';
    problems.push('Bukan bukti pembayaran QRIS berstatus Berhasil/Sukses');
  } else if (detectedDate && !dateMatchesOrderDay) {
    verdict = 'reject';
    problems.push(`Tanggal struk (${detectedDate}) bukan tanggal order (${orderDateWib})`);
  } else if (timeBeforeOrder) {
    verdict = 'reject';
    problems.push(`Jam struk (${detectedTime} WIB) lebih awal dari jam pembuatan order`);
  } else if (detectedAmount !== null && detectedAmount < expectedBase) {
    verdict = 'reject';
    problems.push(`Nominal terbaca (Rp ${detectedAmount.toLocaleString('id-ID')}) di bawah harga paket`);
  } else if (isReceipt && isSuccess && exactAmountMatch && dateMatchesOrderDay && timeAfterOrder) {
    verdict = 'pass';
  } else {
    verdict = 'review';
    if (baseOnlyMatch) problems.push('Nominal cocok harga dasar tetapi tanpa 3 digit kode unik');
    if (!detectedDate || !detectedTime) problems.push('Tanggal/jam pada struk agak buram atau tidak terbaca utuh');
    if (detectedAmount === null) problems.push('Nominal tidak terbaca jelas oleh AI');
  }

  const summary =
    verdict === 'pass'
      ? `VALID AI (${score}%): Struk QRIS sukses, nominal persis Rp ${expectedTotal.toLocaleString(
          'id-ID'
        )}, tanggal ${detectedDate} (${timeDiffText}).`
      : `${verdict === 'reject' ? 'DITOLAK AI' : 'PERLU CEK ADMIN'} (${score}%): ${
          problems.join('; ') || parsed.notes || 'Periksa manual bukti transfer.'
        }`;

  return {
    hardReject: false,
    verdict,
    score,
    summary: summary.slice(0, 480),
    proofSha256: parsedImg.sha256,
    referenceNo,
    details: {
      aiConfigured: true,
      aiProviderUsed,
      paymentApp: parsed.payment_app || null,
      detectedMerchant,
      detectedAmount,
      detectedDate,
      detectedTime,
      referenceNo,
      orderTimeWibText,
      checks,
      aiNotes: parsed.notes || null,
    },
  };
}
