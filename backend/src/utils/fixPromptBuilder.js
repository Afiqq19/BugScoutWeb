import { redactSensitiveText } from './redactor.js';

/**
 * Menghasilkan Prompt Siap-Salin untuk AI Coding Assistant (seperti Antigravity / Cursor / ChatGPT / Claude)
 * agar pemilik website dapat langsung menempelkan prompt ke AI untuk memperbaiki seluruh temuan scan.
 */
export function buildMasterAiFixPrompt({ target, scan, findings = [] }) {
  const active = findings.filter((f) => f.status !== 'resolved');
  const techList = Array.isArray(scan?.tech_stack) && scan.tech_stack.length
    ? scan.tech_stack.map((t) => `${t.name} (${t.type})`).join(', ')
    : 'Web Server / Aplikasi Web Umum';

  if (active.length === 0) {
    return (
      `Website ${target.domain_url} mendapat skor ${scan.security_score ?? 100}/100 (Grade ${
        scan.security_grade || 'A'
      }) tanpa temuan aktif. Tolong review konfigurasi security headers, HTTPS, dan cookie pada repositori saya untuk memastikan standar OWASP Top 10 tetap terjaga.`
    );
  }

  const itemsText = active
    .map((f, idx) => {
      const parts = [
        `${idx + 1}. [${f.severity.toUpperCase()}] ${f.title}`,
        `   - Kategori OWASP : ${f.owasp_category}`,
        `   - URL Terdampak  : ${redactSensitiveText(f.url_affected)}`,
        `   - Bukti          : ${redactSensitiveText(f.evidence_summary)}`,
        `   - Target Fix     : ${f.remediation}`,
      ];
      if (f.config_snippet) {
        parts.push(`   - Referensi Konfigurasi:\n${redactSensitiveText(f.config_snippet)}`);
      }
      return parts.join('\n');
    })
    .join('\n\n');

  return [
    `Tolong bantu saya memperbaiki seluruh temuan keamanan hasil audit BugScoutWeb pada website ${target.domain_url} (Skor saat ini: ${scan.security_score ?? 0}/100, Grade ${scan.security_grade || '-'}).`,
    '',
    `Tech stack terdeteksi: ${techList}.`,
    '',
    `Instruksi untuk AI:`,
    `1. Identifikasi file konfigurasi server (Nginx / Apache / .htaccess / Cloudflare / middleware framework seperti Laravel, Express, Next.js) dan kode frontend/backend yang relevan di proyek saya.`,
    `2. Berikan perubahan kode/konfigurasi lengkap yang aman tanpa merusak fitur eksisting.`,
    `3. Untuk setiap temuan di bawah, jelaskan file mana yang harus diubah dan cara memverifikasi perbaikannya.`,
    '',
    `=== DAFTAR TEMUAN YANG HARUS DIPERBAIKI (${active.length} ITEM) ===`,
    '',
    itemsText,
    '',
    `Setelah selesai membuat perubahan, berikan ringkasan checklist file yang diubah agar saya bisa melakukan scan ulang di BugScoutWeb untuk menaikkan skor ke Grade A.`,
  ].join('\n');
}

export function buildSingleFindingAiPrompt({ target, finding }) {
  return [
    `Tolong perbaiki celah keamanan berikut pada proyek website ${target.domain_url}:`,
    `- Judul Temuan   : ${finding.title}`,
    `- Tingkat Risiko : ${String(finding.severity || '').toUpperCase()}`,
    `- Kategori OWASP : ${finding.owasp_category}`,
    `- URL Terdampak  : ${redactSensitiveText(finding.url_affected)}`,
    `- Bukti Temuan   : ${redactSensitiveText(finding.evidence_summary)}`,
    `- Rekomendasi    : ${finding.remediation}`,
    finding.config_snippet
      ? `\nReferensi konfigurasi:\n${redactSensitiveText(finding.config_snippet)}`
      : '',
    `\nCari file konfigurasi atau kode yang terkait di proyek saya, terapkan perbaikannya langsung, dan pastikan tidak memutus aset atau API yang dibutuhkan halaman.`,
  ]
    .filter(Boolean)
    .join('\n');
}
