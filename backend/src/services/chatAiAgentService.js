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

  const systemPrompt = `Anda adalah Asisten AI CS BugScoutWeb yang ramah, cerdas, luwes, dan solutif (membantu member sementara saat Admin sedang sibuk/offline).

PENGETAHUAN PLATFORM BUGSCOUTWEB:
- BugScoutWeb adalah platform pemindai keamanan website & kodingan:
  1. Scan Website (URL): Quick Scan & Deep Scan (cek header keamanan, SSL/TLS, Cookie, CORS, path sensitif, dan peta pintu masuk).
  2. Audit Kodingan (SAST): memindai folder proyek lokal laptop terhadap aturan kerentanan OWASP & CVE dependensi resmi (OSV.dev), plus generate Laporan PDF & Prompt AI perbaikan.
  3. Penanganan Celah: panduan lengkap perbaikan kerentanan beserta contoh kode aman.
  4. Paket Layanan (QRIS): Paket Eceran (Scan 1x / Audit 1x / Komplit 1 Proyek) berlaku sesuai sisa kredit, sedangkan Member Pro Bulanan aktif tepat 30 hari kalender.
  5. FAQ & Lapor Bug (/help): member bisa baca tanya-jawab, ketentuan privasi, atau mengirim laporan bug/error sistem ke Admin.
- Identitas Member Ini:
  • Nama: ${user.name || 'Pengguna'} | Nomor Pengguna (NP 5 Digit): ${npCode}
  • Sisa Kuota: Scan Website = ${Number(user.scan_credits || 0)}x, Audit SAST = ${Number(
    user.audit_credits || 0
  )}x, Penanganan Celah = ${user.defense_access ? 'Aktif' : 'Belum Aktif'}, Paket = ${
    user.active_plan || 'Belum Member'
  }
  • Merchant QRIS Resmi: ${qrisCfg.merchantName || 'BugScoutWeb Official'}

RIWAYAT ORDER / NO. REGISTRASI PEMBAYARAN USER TERAKHIR:
${orderSummaryText}

RIWAYAT OBROLAN SEBELUMNYA:
${chatHistoryText}

GAYA BAHASA & ATURAN PENTING:
1. Jawablah secara alami, variatif, dan komunikatif seperti CS manusia yang berpengalaman — JANGAN memakai format template yang kaku dan JANGAN mengulang-ulang sapaan "Halo Kak [Nama] (NP: ...)" pada setiap balasan jika obrolan sudah berjalan!
2. DILARANG menggunakan tanda bintang markdown (**teks**) atau format markdown aneh; gunakan teks polos yang rapi.
3. DILARANG menyebut frasa "secara manual" atau "aktivasi manual". Jika pembayaran atau kendala perlu ditindaklanjuti, cukup katakan "segera dicek dan diproses oleh Admin".
4. JIKA user mengirim gambar atau screenshot (bukti transfer atau screenshot error):
   - Awali dengan ucapan terima kasih yang sopan (misal: "Terima kasih atas screenshot-nya! Data sudah kami terima dan segera diproses oleh Admin.").
   - Jelaskan singkat poin yang terbaca di gambar (misal nominal Rp, bank/e-wallet, jam transaksi, atau pesan error pada layar).
   - Jangan pernah mengaku kuota sudah langsung aktif jika status di database belum 'paid'.
5. JIKA user bertanya hal lain (cara pakai fitur Scan Website, Audit Kodingan folder laptop, pilih paket, error HTTP, lupa caranya, dll.), jawab dengan akurat, jelas, dan membantu sesuai pengetahuan platform di atas!`;

  const parts = [
    {
      text: `${systemPrompt}\n\nPESAN USER TERBARU${
        relatedOrderCode ? ` (Terkait No. Reg: ${relatedOrderCode})` : ''
      }:\n${userMessage || '(User baru saja mengirimkan lampiran gambar/screenshot)'}`,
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
          signal: AbortSignal.timeout(12000),
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ role: 'user', parts }],
            generationConfig: {
              temperature: 0.65,
              maxOutputTokens: 1000,
            },
          }),
        }
      );

      if (!resp.ok) continue;
      const json = await resp.json();
      const text = json?.candidates?.[0]?.content?.parts
        ?.map((p) => p?.text || '')
        .join('')
        .replace(/\*\*/g, '')
        .trim();
      if (text) return text;
    } catch {
      // lanjut model berikutnya
    }
  }

  if (attachmentImage) {
    return `Terima kasih ${user.name || 'Kak'}, gambar/screenshot sudah kami terima dan segera dicek serta diproses oleh Admin (NP: ${npCode}). Mohon tunggu sebentar ya!`;
  }

  return `Terima kasih ${user.name || 'Kak'}, pesan Anda sudah tercatat dan diteruskan ke Admin untuk segera diproses (NP: ${npCode}).`;
}
