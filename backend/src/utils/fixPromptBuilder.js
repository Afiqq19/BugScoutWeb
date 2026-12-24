import { redactSensitiveText } from './redactor.js';

export const REPORT_SCOPES = {
  unfixed: {
    key: 'unfixed',
    label: 'Belum Diperbaiki (Baru + Masih Ada)',
    fileSuffix: 'Belum-Diperbaiki',
  },
  new: {
    key: 'new',
    label: 'Hanya Temuan Baru',
    fileSuffix: 'Temuan-Baru',
  },
  all: {
    key: 'all',
    label: 'Semua Temuan (Termasuk Sudah Diperbaiki)',
    fileSuffix: 'Semua',
  },
};

export function normalizeReportScope(rawScope) {
  const s = String(rawScope || 'unfixed').toLowerCase();
  return REPORT_SCOPES[s] ? s : 'unfixed';
}

export function filterFindingsByScope(findings = [], rawScope = 'unfixed') {
  const scope = normalizeReportScope(rawScope);
  if (scope === 'new') {
    return findings.filter((f) => f.status === 'new');
  }
  if (scope === 'all') {
    return [...findings];
  }
  // default: 'unfixed' (status 'new' atau 'existing')
  return findings.filter((f) => f.status !== 'resolved');
}

/**
 * Menghasilkan Prompt Siap-Salin untuk AI Coding Assistant (Antigravity / Cursor / ChatGPT / Claude)
 * Mendukung pilihan scope:
 * - 'unfixed' : Hanya temuan yang belum diperbaiki (Baru + Masih Ada)
 * - 'new'     : Hanya temuan baru pada scan ini
 * - 'all'     : Semua temuan (termasuk daftar yang sudah diperbaiki sebagai konteks)
 */
export function buildMasterAiFixPrompt({ target, scan, findings = [], scope = 'unfixed' }) {
  const normalizedScope = normalizeReportScope(scope);
  const scopeMeta = REPORT_SCOPES[normalizedScope];
  const selected = filterFindingsByScope(findings, normalizedScope);
  const techList =
    Array.isArray(scan?.tech_stack) && scan.tech_stack.length
      ? scan.tech_stack.map((t) => `${t.name} (${t.type})`).join(', ')
      : 'Web Server / Aplikasi Web Umum';

  if (selected.length === 0) {
    if (normalizedScope === 'new') {
      return `Tidak ada temuan BARU pada scan #${scan.id} untuk ${target.domain_url} (Skor: ${
        scan.security_score ?? 100
      }/100, Grade ${scan.security_grade || 'A'}). Pilih scope "Belum Diperbaiki" atau "Semua Temuan" jika ingin melihat item lainnya.`;
    }
    return `Website ${target.domain_url} mendapat skor ${scan.security_score ?? 100}/100 (Grade ${
      scan.security_grade || 'A'
    }) tanpa temuan aktif yang perlu diperbaiki. Tolong review konfigurasi security headers, HTTPS, dan cookie pada repositori saya untuk memastikan standar OWASP Top 10 tetap terjaga.`;
  }

  const activeItems = selected.filter((f) => f.status !== 'resolved');
  const resolvedItems = selected.filter((f) => f.status === 'resolved');

  const formatItem = (f, idx) => {
    const statusTag =
      f.status === 'resolved'
        ? 'SUDAH DIPERBAIKI'
        : f.status === 'new'
        ? 'TEMUAN BARU'
        : 'MASIH ADA';
    const parts = [
      `${idx + 1}. [${String(f.severity || '').toUpperCase()} | ${statusTag}] ${f.title}`,
      `   - Kategori OWASP : ${f.owasp_category}`,
      `   - URL Terdampak  : ${redactSensitiveText(f.url_affected)}`,
      `   - Bukti          : ${redactSensitiveText(f.evidence_summary)}`,
      `   - Target Fix     : ${f.remediation}`,
    ];
    if (f.config_snippet && f.status !== 'resolved') {
      parts.push(`   - Referensi Konfigurasi:\n${redactSensitiveText(f.config_snippet)}`);
    }
    return parts.join('\n');
  };

  const sections = [
    `Tolong bantu saya memperbaiki temuan keamanan hasil audit BugScoutWeb pada website ${target.domain_url} (Skor saat ini: ${
      scan.security_score ?? 0
    }/100, Grade ${scan.security_grade || '-'}).`,
    `Filter Laporan: ${scopeMeta.label}.`,
    `Tech stack terdeteksi: ${techList}.`,
    '',
    `Instruksi untuk AI:`,
    `1. Identifikasi file konfigurasi server (Nginx / Apache / .htaccess / Cloudflare / middleware framework seperti Laravel, Express, Next.js) dan kode frontend/backend yang relevan di proyek saya.`,
    `2. Berikan perubahan kode/konfigurasi lengkap yang aman tanpa merusak fitur eksisting.`,
    `3. Untuk setiap temuan aktif di bawah, jelaskan file mana yang harus diubah dan cara memverifikasi perbaikannya.`,
  ];

  if (activeItems.length > 0) {
    sections.push(
      '',
      `=== DAFTAR TEMUAN YANG HARUS DIPERBAIKI (${activeItems.length} ITEM) ===`,
      '',
      activeItems.map(formatItem).join('\n\n')
    );
  }

  if (normalizedScope === 'all' && resolvedItems.length > 0) {
    sections.push(
      '',
      `=== KONTEKS: TEMUAN YANG SUDAH DIPERBAIKI — JANGAN DIUBAH KEMBALI (${resolvedItems.length} ITEM) ===`,
      '',
      resolvedItems
        .map((f, idx) => `${idx + 1}. [SUDAH DIPERBAIKI] ${f.title} (${f.owasp_category})`)
        .join('\n')
    );
  }

  sections.push(
    '',
    `Setelah selesai membuat perubahan, berikan ringkasan checklist file yang diubah agar saya bisa melakukan scan ulang di BugScoutWeb untuk menaikkan skor ke Grade A.`
  );

  return sections.join('\n');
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
