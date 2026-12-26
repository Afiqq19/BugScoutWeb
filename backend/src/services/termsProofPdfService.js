import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import PDFDocument from 'pdfkit';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ASSETS_DIR = path.resolve(__dirname, '../assets');
const LOGO_PNG_PATH = path.join(ASSETS_DIR, 'bugscout-logo.png');
const ICON_PNG_PATH = path.join(ASSETS_DIR, 'bugscout-icon.png');

function formatWib(dt) {
  if (!dt) return '-';
  return (
    new Date(dt).toLocaleString('id-ID', {
      timeZone: 'Asia/Jakarta',
      day: '2-digit',
      month: 'long',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    }) + ' WIB'
  );
}

const LEGAL_SUMMARY_CLAUSES = [
  {
    num: '01',
    title: 'Kepemilikan Target & Izin Resmi Pengujian (Authorized Use Only)',
    body: 'Layanan Scan Website (URL), Bot Uji Login, dan Audit Kodingan (SAST & CVE) hanya boleh digunakan pada domain, server, IP, atau source code milik Pengguna sendiri atau yang memiliki izin tertulis sah dari pemilik sistem.',
    accent: '#0891B2',
  },
  {
    num: '02',
    title: 'Larangan Keras Serangan Siber & Penyalahgunaan',
    body: 'Pengguna dilarang keras menggunakan BugScoutWeb untuk menyerang, merusak (defacement), melakukan pemindaian ilegal terhadap situs pihak ketiga, mencuri data/kredensial, brute-force akun lain, atau melancarkan gangguan lalu lintas/DDoS.',
    accent: '#DC2626',
  },
  {
    num: '03',
    title: 'Tanggung Jawab Hukum Penuh & Indemnitas (UU ITE)',
    body: 'Pengguna memikul tanggung jawab hukum perdata dan pidana sepenuhnya secara pribadi atas setiap URL, domain, dan pemindaian yang dijalankan melalui akunnya sesuai hukum yang berlaku (termasuk UU ITE). Pengelola BugScoutWeb dibebaskan dari segala tuntutan akibat pelanggaran Pengguna.',
    accent: '#D97706',
  },
  {
    num: '04',
    title: 'Bukti Persetujuan Elektronik & Sanksi Penonaktifan Permanen',
    body: 'Sistem mencatat waktu persetujuan (WIB), alamat IP, perangkat/browser, email, dan Nomor Pengguna (NP 5 digit) sebagai bukti elektronik sah. Apabila ada laporan pelanggaran dari pemilik situs atau otoritas berwenang, Admin berhak menonaktifkan akun secara permanen tanpa pengembalian dana (no refund) dan menyerahkan log aktivitas terkait sesuai prosedur hukum.',
    accent: '#DC2626',
  },
  {
    num: '05',
    title: 'Kebijakan Privasi & Ketentuan Layanan',
    body: 'Data Google Sign-In dipakai untuk autentikasi & penerbitan NP 5 digit. Hasil scan, screenshot (dilindungi HMAC-SHA256), dan data audit SAST dijaga kerahasiaannya dan tidak pernah dijual kepada pihak ketiga.',
    accent: '#059669',
  },
];

function drawPageWatermark(doc, hasIcon) {
  if (!hasIcon) return;
  doc.save();
  doc.opacity(0.065);
  const size = 270;
  const cx = (doc.page.width - size) / 2;
  const cy = (doc.page.height - size) / 2 + 25;
  doc.image(ICON_PNG_PATH, cx, cy, { width: size, height: size });
  doc.restore();
}

function drawPageFooter(doc, proofHash, pageNum, totalPages) {
  doc.save();
  const prevBottom = doc.page.margins.bottom;
  doc.page.margins.bottom = 0;
  const yLine = doc.page.height - 38;
  doc.moveTo(46, yLine).lineTo(doc.page.width - 46, yLine).lineWidth(0.75).strokeColor('#CBD5E1').stroke();
  doc
    .font('Helvetica')
    .fontSize(8)
    .fillColor('#64748B')
    .text(
      `Dokumen Resmi BugScoutWeb • Integritas SHA-256: ${String(proofHash || '-').slice(0, 24)}...`,
      46,
      yLine + 8,
      { width: 390, lineBreak: false }
    )
    .text(`Halaman ${pageNum} / ${totalPages}`, doc.page.width - 146, yLine + 8, {
      width: 100,
      align: 'right',
      lineBreak: false,
    });
  doc.page.margins.bottom = prevBottom;
  doc.restore();
}

function ensureSpace(doc, neededHeight) {
  if (doc.y + neededHeight > doc.page.height - 62) {
    doc.addPage();
  }
}

function drawSectionHeading(doc, numberTitle, accent = '#0891B2') {
  ensureSpace(doc, 38);
  const y = doc.y;
  doc.save();
  doc.roundedRect(46, y + 1, 4, 15, 2).fill(accent);
  doc
    .font('Helvetica-Bold')
    .fontSize(12)
    .fillColor('#0F172A')
    .text(numberTitle, 57, y + 1);
  doc.restore();
  doc.y = y + 23;
}

function drawKeyValueCard(doc, rows) {
  const cardX = 46;
  const cardW = doc.page.width - 92; // ~503pt on A4
  const labelX = cardX + 12;
  const labelW = 134;
  const colonX = labelX + labelW + 4;
  const valX = colonX + 10;
  const valW = cardW - (valX - cardX) - 12;

  // Hitung tinggi setiap baris sebelum menggambar kotak
  const measured = rows.map((r) => {
    const valFont = r.mono ? 'Courier' : r.bold ? 'Helvetica-Bold' : 'Helvetica';
    doc.font(valFont).fontSize(r.mono ? 8.5 : 9.5);
    const valH = doc.heightOfString(String(r.value || '-'), { width: valW });
    doc.font('Helvetica-Bold').fontSize(9.2);
    const lblH = doc.heightOfString(String(r.label || ''), { width: labelW });
    const rowH = Math.max(20, Math.max(valH, lblH) + 10);
    return { ...r, valFont, rowH };
  });

  const totalH = measured.reduce((sum, r) => sum + r.rowH, 0);
  ensureSpace(doc, totalH + 10);

  const startY = doc.y;
  // Gambar latar belakang zebra & garis pemisah
  let curY = startY;
  measured.forEach((r, idx) => {
    doc.save();
    if (idx % 2 === 0) {
      doc.rect(cardX, curY, cardW, r.rowH).fill('#F8FAFC');
    } else {
      doc.rect(cardX, curY, cardW, r.rowH).fill('#FFFFFF');
    }
    if (idx > 0) {
      doc.moveTo(cardX, curY).lineTo(cardX + cardW, curY).lineWidth(0.5).strokeColor('#E2E8F0').stroke();
    }

    const textY = curY + 5;
    doc.font('Helvetica-Bold').fontSize(9).fillColor('#475569').text(r.label, labelX, textY, {
      width: labelW,
    });
    doc.font('Helvetica').fontSize(9).fillColor('#94A3B8').text(':', colonX, textY);
    doc
      .font(r.valFont)
      .fontSize(r.mono ? 8.5 : 9.3)
      .fillColor(r.color || '#0F172A')
      .text(String(r.value || '-'), valX, textY, { width: valW });
    doc.restore();

    curY += r.rowH;
  });

  // Border luar kotak rapi
  doc.save();
  doc.roundedRect(cardX, startY, cardW, totalH, 6).lineWidth(0.9).strokeColor('#CBD5E1').stroke();
  doc.restore();

  doc.y = startY + totalH + 14;
}

/**
 * Menghasilkan PDF resmi modern Bukti Elektronik Persetujuan Syarat & Ketentuan Layanan
 * dilengkapi logo resmi di header, watermark ikon transparan di tengah halaman,
 * tabel identitas rapi, checksum SHA-256, riwayat target scan, dan salinan pasal hukum.
 */
export function generateTermsProofPdfBuffer({ user, auditLog, recentScans = [], proofHash }) {
  return new Promise((resolve, reject) => {
    const hasLogo = fs.existsSync(LOGO_PNG_PATH);
    const hasIcon = fs.existsSync(ICON_PNG_PATH);

    const doc = new PDFDocument({ margin: 46, size: 'A4', bufferPages: true });
    const chunks = [];

    doc.on('data', (chunk) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    let pageCount = 1;
    doc.on('pageAdded', () => {
      pageCount += 1;
      drawPageWatermark(doc, hasIcon);
    });

    // Watermark di halaman 1 (harus sebelum teks agar berada di belakang konten)
    drawPageWatermark(doc, hasIcon);

    // ================= HEADER MODERN DENGAN LOGO RESMI =================
    const headerH = 104;
    doc.rect(0, 0, doc.page.width, headerH).fill('#0B1120');
    doc.rect(0, headerH - 3, doc.page.width, 3).fill('#22D3EE');

    if (hasLogo) {
      doc.image(LOGO_PNG_PATH, 46, 20, { width: 145 });
    } else {
      doc
        .font('Helvetica-Bold')
        .fontSize(20)
        .fillColor('#22D3EE')
        .text('BugScoutWeb', 46, 28);
    }

    // Kolom Judul Sertifikat di sisi kanan logo
    const titleX = hasLogo ? 208 : 46;
    const titleW = doc.page.width - titleX - 46;
    doc
      .font('Helvetica-Bold')
      .fontSize(11.5)
      .fillColor('#F8FAFC')
      .text('BUKTI PERSETUJUAN SYARAT & KETENTUAN LAYANAN', titleX, 23, {
        width: titleW,
        lineBreak: false,
      });
    doc
      .font('Helvetica')
      .fontSize(8.8)
      .fillColor('#94A3B8')
      .text('Sertifikat Audit Kepatuhan & Persetujuan Elektronik Resmi', titleX, 42, {
        width: titleW,
        lineBreak: false,
      });

    // Pill status di header
    doc.save();
    doc.roundedRect(titleX, 61, 185, 20, 4).fill('#0F2937');
    doc
      .font('Courier-Bold')
      .fontSize(8.2)
      .fillColor('#34D399')
      .text(`NP MEMBER: ${user.user_code || '-----'} • TERVERIFIKASI`, titleX + 8, 67, {
        lineBreak: false,
      });
    doc.restore();

    doc
      .font('Helvetica')
      .fontSize(7.8)
      .fillColor('#94A3B8')
      .text(`Dicetak: ${formatWib(new Date())}`, titleX + 192, 67, {
        width: titleW - 192,
        align: 'right',
        lineBreak: false,
      });

    doc.y = headerH + 18;

    // ================= 1. IDENTITAS PENGGUNA =================
    drawSectionHeading(doc, '1. Identitas Akun Pengguna Terdaftar', '#0891B2');
    drawKeyValueCard(doc, [
      { label: 'Nama Lengkap', value: user.name || '-', bold: true },
      { label: 'Nomor Pengguna (NP)', value: user.user_code || '-', bold: true, color: '#0369A1' },
      { label: 'Email Terverifikasi', value: user.email || '-', mono: true },
      {
        label: 'Status Akun Saat Ini',
        value: user.is_suspended
          ? 'NONAKTIF / DITANGGUHKAN ADMIN'
          : 'AKTIF & TERDAFTAR',
        bold: true,
        color: user.is_suspended ? '#DC2626' : '#059669',
      },
      { label: 'Tanggal Akun Dibuat', value: formatWib(user.created_at) },
    ]);

    // ================= 2. REKAM JEJAK ELEKTRONIK =================
    drawSectionHeading(doc, '2. Rekam Jejak Digital Persetujuan Elektronik (Audit Trail)', '#059669');
    const accepted = Boolean(user.terms_accepted_at);
    drawKeyValueCard(doc, [
      {
        label: 'Status Persetujuan',
        value: accepted
          ? 'SAH & DISETUJUI SECARA ELEKTRONIK (CENTANG + KLIK SETUJU)'
          : 'BELUM MENYETUJUI KETENTUAN',
        bold: true,
        color: accepted ? '#047857' : '#DC2626',
      },
      { label: 'Versi Ketentuan', value: user.terms_version || '-', bold: true },
      { label: 'Waktu Persetujuan', value: formatWib(user.terms_accepted_at) },
      {
        label: 'Alamat IP Pengguna',
        value: user.terms_accepted_ip || auditLog?.ip_address || '-',
        mono: true,
      },
      { label: 'Browser / Perangkat', value: user.terms_user_agent || '-', mono: true },
      {
        label: 'ID Audit Log Server',
        value: auditLog?.id ? `#${auditLog.id} (${auditLog.action})` : '-',
        mono: true,
      },
      {
        label: 'Hash Integritas SHA-256',
        value: proofHash || '-',
        mono: true,
        color: '#0369A1',
      },
    ]);

    // ================= 3. RIWAYAT TARGET SCAN =================
    drawSectionHeading(
      doc,
      `3. Riwayat Target Website yang Pernah Dipindai (${recentScans.length} terakhir)`,
      '#4F46E5'
    );

    if (!recentScans.length) {
      drawKeyValueCard(doc, [
        {
          label: 'Aktivitas Pemindaian',
          value: 'Belum ada riwayat pemindaian website yang dijalankan oleh akun ini.',
          color: '#64748B',
        },
      ]);
    } else {
      const scanRows = recentScans.map((sc) => ({
        label: formatWib(sc.created_at),
        value: `${sc.domain_url}  [${String(sc.scan_mode || 'quick').toUpperCase()} • ${
          sc.status
        }]`,
        mono: true,
      }));
      drawKeyValueCard(doc, scanRows);
    }

    // ================= 4. SALINAN PASAL HUKUM =================
    drawSectionHeading(
      doc,
      '4. Salinan Syarat, Ketentuan Hukum & Kebijakan Privasi yang Disetujui',
      '#DC2626'
    );

    for (const clause of LEGAL_SUMMARY_CLAUSES) {
      doc.font('Helvetica').fontSize(9.2);
      const bodyH = doc.heightOfString(clause.body, { width: doc.page.width - 130 });
      const boxH = Math.max(46, bodyH + 28);
      ensureSpace(doc, boxH + 8);

      const y = doc.y;
      doc.save();
      doc.roundedRect(46, y, doc.page.width - 92, boxH, 6).fill('#F8FAFC');
      doc
        .roundedRect(46, y, doc.page.width - 92, boxH, 6)
        .lineWidth(0.75)
        .strokeColor('#E2E8F0')
        .stroke();
      doc.roundedRect(46, y, 4, boxH, 2).fill(clause.accent);

      // Badge nomor pasal
      doc.roundedRect(58, y + 8, 22, 16, 4).fill(clause.accent);
      doc
        .font('Helvetica-Bold')
        .fontSize(8.5)
        .fillColor('#FFFFFF')
        .text(clause.num, 58, y + 12, { width: 22, align: 'center' });

      doc
        .font('Helvetica-Bold')
        .fontSize(9.8)
        .fillColor('#0F172A')
        .text(clause.title, 88, y + 9, { width: doc.page.width - 144 });

      doc
        .font('Helvetica')
        .fontSize(9)
        .fillColor('#334155')
        .text(clause.body, 88, y + 23, { width: doc.page.width - 144 });
      doc.restore();

      doc.y = y + boxH + 7;
    }

    // Tambahkan footer ke seluruh halaman yang sudah terbuat
    const range = doc.bufferedPageRange();
    for (let i = 0; i < range.count; i += 1) {
      doc.switchToPage(range.start + i);
      drawPageFooter(doc, proofHash, i + 1, range.count);
    }

    doc.end();
  });
}
