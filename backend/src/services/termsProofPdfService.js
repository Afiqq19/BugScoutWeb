import PDFDocument from 'pdfkit';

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
    title: '1. Kepemilikan Target & Izin Resmi Pengujian (Authorized Use Only)',
    body: 'Layanan Scan Website (URL), Bot Uji Login, dan Audit Kodingan (SAST) hanya boleh digunakan pada domain, server, IP, atau source code milik Pengguna sendiri atau yang memiliki izin tertulis sah dari pemilik sistem.',
  },
  {
    title: '2. Larangan Keras Serangan Siber & Penyalahgunaan',
    body: 'Pengguna dilarang keras menggunakan BugScoutWeb untuk menyerang, merusak, melakukan pemindaian ilegal terhadap situs pihak ketiga, mencuri data, brute-force akun lain, atau melancarkan gangguan DDoS.',
  },
  {
    title: '3. Tanggung Jawab Hukum Penuh (Indemnitas & UU ITE)',
    body: 'Pengguna memikul tanggung jawab hukum perdata dan pidana sepenuhnya secara pribadi atas setiap URL, domain, dan pemindaian yang dijalankan melalui akunnya sesuai hukum yang berlaku (termasuk UU ITE). Pengelola BugScoutWeb dibebaskan dari segala tuntutan akibat pelanggaran Pengguna.',
  },
  {
    title: '4. Bukti Persetujuan Elektronik & Sanksi Penonaktifan Permanen',
    body: 'Sistem mencatat waktu persetujuan (WIB), alamat IP, perangkat/browser, email, dan Nomor Pengguna (NP 5 digit) sebagai bukti elektronik sah. Apabila ada laporan pelanggaran dari pemilik situs atau otoritas berwenang, Admin berhak menonaktifkan akun secara permanen tanpa pengembalian dana (no refund) dan menyerahkan log aktivitas terkait sesuai prosedur hukum.',
  },
  {
    title: '5. Kebijakan Privasi & Ketentuan Layanan',
    body: 'Data Google Sign-In dipakai untuk autentikasi & penerbitan NP 5 digit. Hasil scan, screenshot (HMAC-SHA256), dan data audit SAST tidak dijual ke pihak ketiga.',
  },
];

/**
 * Menghasilkan PDF resmi Bukti Elektronik Persetujuan Syarat & Ketentuan Layanan
 * milik pengguna tertentu (dilengkapi Nama, NP 5 Digit, Email, IP, Waktu WIB, Audit Log,
 * Checksum SHA-256, dan daftar riwayat target yang pernah dipindai).
 */
export function generateTermsProofPdfBuffer({ user, auditLog, recentScans = [], proofHash }) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ margin: 46, size: 'A4' });
    const chunks = [];

    doc.on('data', (chunk) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    // Header Banner
    doc.rect(0, 0, doc.page.width, 102).fill('#0F172A');
    doc
      .fillColor('#22D3EE')
      .fontSize(18)
      .font('Helvetica-Bold')
      .text('BUKTI PERSETUJUAN SYARAT & KETENTUAN LAYANAN', 46, 26);
    doc
      .fillColor('#CBD5E1')
      .fontSize(10.5)
      .font('Helvetica')
      .text('BugScoutWeb — Electronic Legal Consent & Compliance Audit Certificate', 46, 52)
      .fillColor('#34D399')
      .text(`Dicetak pada: ${formatWib(new Date())}`, 46, 72);

    doc.y = 122;

    // 1. Identitas Pengguna
    doc
      .fillColor('#0F172A')
      .fontSize(13)
      .font('Helvetica-Bold')
      .text('1. Identitas Akun Pengguna Terdaftar');
    doc.moveDown(0.35);

    doc
      .fontSize(10)
      .font('Helvetica')
      .fillColor('#1E293B')
      .text(`Nama Lengkap          : ${user.name || '-'}`)
      .text(`Nomor Pengguna (NP)   : ${user.user_code || '-'}`)
      .text(`Email Terverifikasi   : ${user.email || '-'}`)
      .text(
        `Status Akun Saat Ini  : ${
          user.is_suspended ? 'NONAKTIF / DITANGGUHKAN ADMIN' : 'AKTIF'
        }`
      )
      .text(`Tanggal Akun Dibuat   : ${formatWib(user.created_at)}`);

    // 2. Rekam Jejak Persetujuan Elektronik
    doc.moveDown(0.8);
    doc
      .fillColor('#0F172A')
      .fontSize(13)
      .font('Helvetica-Bold')
      .text('2. Rekam Jejak Digital Persetujuan Elektronik (Audit Trail)');
    doc.moveDown(0.35);

    const accepted = Boolean(user.terms_accepted_at);
    doc
      .fontSize(10)
      .font('Helvetica')
      .fillColor(accepted ? '#065F46' : '#991B1B')
      .text(
        `Status Persetujuan    : ${
          accepted
            ? 'SAH & DISETUJUI SECARA ELEKTRONIK (CENTANG + KLIK SETUJU)'
            : 'BELUM MENYETUJUI KETENTUAN'
        }`
      )
      .fillColor('#1E293B')
      .text(`Versi Ketentuan       : ${user.terms_version || '-'}`)
      .text(`Waktu Persetujuan     : ${formatWib(user.terms_accepted_at)}`)
      .text(`Alamat IP Pengguna    : ${user.terms_accepted_ip || auditLog?.ip_address || '-'}`)
      .text(`Browser / Perangkat   : ${user.terms_user_agent || '-'}`)
      .text(`ID Audit Log Server   : ${auditLog?.id ? `#${auditLog.id}` : '-'}`)
      .text(`Hash Integritas SHA256: ${proofHash || '-'}`);

    // 3. Riwayat Target Scan Akun Ini
    doc.moveDown(0.8);
    doc
      .fillColor('#0F172A')
      .fontSize(13)
      .font('Helvetica-Bold')
      .text(`3. Riwayat Target Website yang Pernah Dipindai (${recentScans.length} terakhir)`);
    doc.moveDown(0.35);

    if (!recentScans.length) {
      doc
        .fontSize(9.5)
        .font('Helvetica')
        .fillColor('#475569')
        .text('• Belum ada riwayat pemindaian website yang dijalankan oleh akun ini.');
    } else {
      for (const sc of recentScans) {
        if (doc.y > 735) doc.addPage();
        doc
          .fontSize(9.5)
          .font('Helvetica')
          .fillColor('#1E293B')
          .text(
            `• [${formatWib(sc.created_at)}] ${sc.domain_url} (Mode: ${String(
              sc.scan_mode || 'quick'
            ).toUpperCase()}, Status: ${sc.status})`
          );
      }
    }

    // 4. Salinan Ringkas Pasal Hukum yang Disetujui
    doc.moveDown(0.8);
    if (doc.y > 650) doc.addPage();
    doc
      .fillColor('#0F172A')
      .fontSize(13)
      .font('Helvetica-Bold')
      .text('4. Salinan Syarat, Ketentuan Hukum & Kebijakan Privasi yang Disetujui');
    doc.moveDown(0.35);

    for (const clause of LEGAL_SUMMARY_CLAUSES) {
      if (doc.y > 720) doc.addPage();
      doc
        .fontSize(10)
        .font('Helvetica-Bold')
        .fillColor('#0F172A')
        .text(clause.title);
      doc
        .fontSize(9.2)
        .font('Helvetica')
        .fillColor('#334155')
        .text(clause.body, { indent: 10 });
      doc.moveDown(0.35);
    }

    doc.end();
  });
}
