import { query } from '../config/database.js';
import { env } from '../config/env.js';
import { getAiVerificationSettings, getPublicQrisConfig } from './billingService.js';

const AI_MODELS = ['gemini-3.5-flash-lite', 'gemini-3.8-flash', 'gemini-2.5-flash'];

function parseDataUrl(dataUrl) {
  const str = String(dataUrl || '').trim();
  const match = str.match(/^data:(image\/(?:png|jpeg|jpg|webp));base64,([A-Za-z0-9+/=\s]+)$/i);
  if (!match) return null;
  return {
    mimeType: match[1].toLowerCase() === 'image/jpg' ? 'image/jpeg' : match[1].toLowerCase(),
    base64Data: match[2].replace(/\s+/g, ''),
  };
}

/**
 * Agen AI Customer Support BugScoutWeb:
 * Hanya dipanggil ketika Admin sedang OFFLINE atau belum mengambil alih chat.
 * Mengenal Kode Pengguna (NP 5 digit), status kuota, order/nomor registrasi pembayaran terakhir,
 * serta bisa membaca screenshot bukti transfer QRIS bila user mengirim gambar di chat.
 */
export async function generateSupportAiReply({
  userId,
  userMessage,
  attachmentImage = null,
  relatedOrderCode = null,
}) {
  const [aiCfg, qrisCfg, userRows, orderRows, historyRows] = await Promise.all([
    getAiVerificationSettings(),
    getPublicQrisConfig(),
    query(
      `SELECT id, name, email, user_code, scan_credits, audit_credits, defense_access, active_plan, plan_expires_at
       FROM users WHERE id = ? LIMIT 1`,
      [userId]
    ),
    query(
      `SELECT order_code, plan_name, total_amount, status, payment_method, paid_at, created_at
       FROM payment_orders WHERE user_id = ? ORDER BY id DESC LIMIT 4`,
      [userId]
    ),
    query(
      `SELECT sender_role, sender_name, message, related_order_code, created_at
       FROM support_messages
       WHERE room_user_id = ?
       ORDER BY id DESC
       LIMIT 8`,
      [userId]
    ),
  ]);

  const user = userRows[0] || {};
  const npCode = user.user_code || '-';
  const latestOrder = orderRows[0] || null;
  const activeKey = String(aiCfg.geminiApiKey || env.ai.geminiApiKey || '').trim();

  if (!activeKey) {
    return (
      `Halo ${user.name || 'Kak'} (NP: ${npCode}) 👋 Saya Asisten Otomatis BugScoutWeb.\n` +
      `Saat ini Admin sedang offline / belum masuk ke ruang chat. ` +
      (relatedOrderCode || latestOrder?.order_code
        ? `Laporan terkait No. Reg Pembayaran #${relatedOrderCode || latestOrder.order_code} `
        : `Pesan Anda `) +
      (attachmentImage ? `beserta gambar bukti bayar ` : '') +
      `sudah tersimpan di antrean prioritas Admin dan akan langsung dicek serta di-ACC begitu Admin online.`
    );
  }

  const orderSummaryText = orderRows.length
    ? orderRows
        .map(
          (o) =>
            `- No.Reg: ${o.order_code} | Paket: ${o.plan_name} | Nominal: Rp ${Number(
              o.total_amount
            ).toLocaleString('id-ID')} | Status: ${o.status} | Waktu: ${new Date(
              o.created_at
            ).toLocaleString('id-ID', { timeZone: 'Asia/Jakarta' })} WIB`
        )
        .join('\n')
    : '- Belum ada riwayat order pembayaran.';

  const chatHistoryText = historyRows
    .reverse()
    .map((m) => `[${m.sender_role.toUpperCase()}]: ${m.message || '(mengirim gambar)'}`)
    .join('\n');

  const systemPrompt = `Anda adalah "Agen AI Support BugScoutWeb" yang membantu pengguna SEMENTARA ketika Admin sedang offline atau belum aktif membalas.

IDENTITAS & KONTEKS USER:
- Nama User: ${user.name || 'Pengguna'}
- Kode Pengguna (NP 5 Digit): ${npCode}
- Sisa Kuota Saat Ini: Scan Website = ${Number(user.scan_credits || 0)}x, Audit Kodingan (SAST) = ${Number(
    user.audit_credits || 0
  )}x, Penanganan Celah = ${user.defense_access ? 'Aktif' : 'Belum Aktif'}, Paket Aktif = ${
    user.active_plan || 'Belum Member'
  }
- Merchant QRIS Resmi: ${qrisCfg.merchantName || 'BugScoutWeb Official'}

RIWAYAT NO. REGISTRASI PEMBAYARAN USER TERAKHIR:
${orderSummaryText}

RIWAYAT CHAT TERBARU:
${chatHistoryText}

ATURAN WAJIB JAWABAN:
1. Jawab dalam Bahasa Indonesia yang ramah, ringkas (maksimal 3-5 kalimat), jelas, dan langsung ke inti.
2. Selalu sebut atau konfirmasi NP 5 digit user (${npCode}) / No. Registrasi Pembayaran jika relevan agar user merasa datanya sudah tercatat.
3. JIKA user mengirim screenshot bukti pembayaran, bacalah isi gambarnya (apakah transfer berhasil, nominal Rp berapa, ke merchant siapa, jam berapa) dan sampaikan hasil pembacaannya secara jujur.
4. PENTING: JANGAN pernah mengklaim bahwa saldo/paket sudah diaktifkan oleh Anda jika status di database belum 'paid' — jelaskan bahwa Anda sudah meneruskan pesan/bukti ini ke Admin untuk ACC / aktivasi manual sesaat lagi.
5. Jika user bertanya kenapa dana sudah masuk tapi belum aktif: jelaskan Admin dapat mencocokkan lewat NP (${npCode}) & No. Registrasi Pembayaran, lalu langsung mengaktifkan paket secara manual.`;

  const parts = [
    {
      text: `${systemPrompt}\n\nPESAN USER TERBARU${
        relatedOrderCode ? ` (No. Reg terkait: ${relatedOrderCode})` : ''
      }:\n${userMessage || '(User mengirim lampiran gambar bukti pembayaran)'}`,
    },
  ];

  const parsedImg = parseDataUrl(attachmentImage);
  if (parsedImg) {
    parts.push({
      inline_data: {
        mime_type: parsedImg.mimeType,
        data: parsedImg.base64Data,
      },
    });
  }

  for (const model of AI_MODELS) {
    try {
      const resp = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
          model
        )}:generateContent?key=${encodeURIComponent(activeKey)}`,
        {
          method: 'POST',
          signal: AbortSignal.timeout(9000),
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ role: 'user', parts }],
            generationConfig: {
              temperature: 0.3,
              maxOutputTokens: 400,
            },
          }),
        }
      );

      if (!resp.ok) continue;
      const json = await resp.json();
      const text = json?.candidates?.[0]?.content?.parts
        ?.map((p) => p?.text || '')
        .join('')
        .trim();
      if (text) return text;
    } catch {
      // lanjut model berikutnya
    }
  }

  return (
    `Halo ${user.name || 'Kak'} (NP: ${npCode}) 👋 Pesan Anda${
      attachmentImage ? ' dan gambar bukti pembayaran' : ''
    } sudah kami terima. ` +
    `Sementara Admin belum online, laporan ini sudah masuk ke panel verifikasi Admin untuk dicek dan diaktifkan sesegera mungkin.`
  );
}
