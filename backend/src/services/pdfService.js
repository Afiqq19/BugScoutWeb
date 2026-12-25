import PDFDocument from 'pdfkit';
import { getAppVersionInfo } from '../config/version.js';
import { redactSensitiveText } from '../utils/redactor.js';
import { buildMasterAiFixPrompt } from '../utils/fixPromptBuilder.js';

const SEVERITY_COLORS = {
  critical: '#DC2626',
  high: '#EA580C',
  medium: '#D97706',
  low: '#2563EB',
};

/**
 * Menghasilkan buffer PDF laporan keamanan BugScoutWeb lengkap
 * termasuk Skor A-F, Ringkasan AI, Daftar Temuan + OWASP, Konfigurasi Siap-Salin,
 * dan Prompt Siap-Salin untuk AI Coding Assistant.
 */
export function generateScanPdfBuffer({
  scan,
  target,
  findings,
  aiReport,
  comparison,
  scope = 'unfixed',
  scopeLabel = 'Belum Diperbaiki (Baru + Masih Ada)',
}) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ margin: 46, size: 'A4' });
    const chunks = [];

    doc.on('data', (chunk) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    // Header banner
    const ver = getAppVersionInfo();
    doc.rect(0, 0, doc.page.width, 102).fill('#0F172A');
    doc
      .fillColor('#22D3EE')
      .fontSize(21)
      .font('Helvetica-Bold')
      .text(`BugScoutWeb ${ver.tag} — Laporan Audit Keamanan`, 46, 26);
    doc
      .fillColor('#CBD5E1')
      .fontSize(10)
      .font('Helvetica')
      .text(
        `Target: ${target.domain_url}  |  Mode: ${scan.scan_mode.toUpperCase()}  |  Scan #${scan.id}`,
        46,
        56
      )
      .text(
        `Tanggal Audit: ${new Date(scan.finished_at || scan.created_at).toLocaleString('id-ID')}  |  Engine: ${ver.engine}`,
        46,
        72
      )
      .fillColor('#34D399')
      .text(`Cakupan Laporan: ${scopeLabel} (${findings.length} item)`, 46, 86);

    doc.y = 120;

    // 1. Ringkasan Skor
    doc
      .fillColor('#0F172A')
      .fontSize(13.5)
      .font('Helvetica-Bold')
      .text('1. Ringkasan Skor & Postur Keamanan');
    doc.moveDown(0.4);

    const scoreText = `${scan.security_score ?? 0}/100 (Grade ${scan.security_grade || 'N/A'})`;
    doc
      .fontSize(10.5)
      .font('Helvetica')
      .fillColor('#334155')
      .text(`Skor Keseluruhan : ${scoreText}`)
      .text(`Status Scan      : ${scan.status.toUpperCase()}`)
      .text(
        `Perbandingan     : ${comparison?.summary?.newCount ?? 0} Baru, ${
          comparison?.summary?.existingCount ?? 0
        } Masih Ada, ${comparison?.summary?.resolvedCount ?? 0} Sudah Diperbaiki`
      );

    if (scan.category_scores && Object.keys(scan.category_scores).length > 0) {
      doc.moveDown(0.4);
      doc.font('Helvetica-Bold').text('Rincian Skor per Kategori:');
      doc.font('Helvetica');
      for (const [cat, val] of Object.entries(scan.category_scores)) {
        doc.text(`  • ${cat.replace(/_/g, ' ')}: ${val}/100`);
      }
    }

    // 2. Ringkasan Eksekutif AI
    doc.moveDown(0.9);
    doc
      .fillColor('#0F172A')
      .fontSize(13.5)
      .font('Helvetica-Bold')
      .text('2. Ringkasan Eksekutif AI');
    doc.moveDown(0.35);
    doc
      .fillColor('#334155')
      .fontSize(10)
      .font('Helvetica')
      .text(
        redactSensitiveText(
          aiReport?.executive_summary ||
            'Ringkasan AI belum tersedia untuk pemindaian ini.'
        ),
        { align: 'left', lineGap: 3 }
      );

    // 3. Daftar Temuan
    doc.moveDown(1);
    doc
      .fillColor('#0F172A')
      .fontSize(13.5)
      .font('Helvetica-Bold')
      .text(`3. Daftar Temuan Keamanan (${findings.length})`);
    doc.moveDown(0.45);

    if (!findings.length) {
      doc
        .fillColor('#15803D')
        .fontSize(10.5)
        .font('Helvetica')
        .text('Tidak ditemukan celah keamanan pada pemindaian ini.');
    } else {
      findings.forEach((finding, index) => {
        if (doc.y > 685) doc.addPage();
        const isResolved = finding.status === 'resolved';
        const sevColor = isResolved ? '#059669' : SEVERITY_COLORS[finding.severity] || '#334155';
        const statusText = isResolved
          ? 'SUDAH DIPERBAIKI'
          : finding.status === 'new'
          ? 'TEMUAN BARU'
          : 'MASIH ADA';

        doc
          .fillColor(sevColor)
          .fontSize(10.5)
          .font('Helvetica-Bold')
          .text(
            `${index + 1}. [${finding.severity.toUpperCase()} • ${statusText}] ${finding.title}`
          );

        doc
          .fillColor('#475569')
          .fontSize(9)
          .font('Helvetica')
          .text(`OWASP   : ${finding.owasp_category}  |  Kategori: ${finding.category}`)
          .text(`Lokasi  : ${finding.where_error || redactSensitiveText(finding.url_affected)}`)
          .text(`URL     : ${redactSensitiveText(finding.url_affected)}`)
          .text(`Bukti   : ${redactSensitiveText(finding.evidence_summary)}`)
          .fillColor('#991B1B')
          .text(`Akibat  : ${finding.impact_detail || 'Berpotensi menurunkan keamanan aplikasi.'}`)
          .fillColor('#0F172A')
          .text(`Solusi  : ${finding.remediation}`);

        if (finding.config_snippet) {
          doc
            .moveDown(0.2)
            .fillColor('#1E293B')
            .font('Courier')
            .fontSize(8)
            .text(redactSensitiveText(finding.config_snippet), { indent: 12 });
        }

        doc.moveDown(0.65);
      });
    }

    // 4. Prompt Siap-Salin untuk AI Coding Assistant
    doc.addPage();
    doc
      .fillColor('#0F172A')
      .fontSize(13.5)
      .font('Helvetica-Bold')
      .text('4. Prompt Perbaikan Siap-Salin untuk AI Assistant');
    doc.moveDown(0.35);
    doc
      .fillColor('#475569')
      .fontSize(9.5)
      .font('Helvetica')
      .text(
        'Salin teks prompt di bawah ini dan tempelkan ke AI coding assistant Anda (Antigravity, Cursor, ChatGPT, Claude) agar AI dapat langsung memperbaiki seluruh celah pada proyek website Anda:'
      );
    doc.moveDown(0.5);

    const masterPrompt = buildMasterAiFixPrompt({ target, scan, findings, scope });
    doc
      .fillColor('#0F172A')
      .font('Courier')
      .fontSize(8.2)
      .text(masterPrompt, {
        lineGap: 2.5,
      });

    // Footer catatan keamanan
    doc
      .moveDown(1.5)
      .fillColor('#64748B')
      .font('Helvetica')
      .fontSize(8)
      .text(
        'Dihasilkan oleh BugScoutWeb. Data sensitif (password, token, cookie) telah disensor secara otomatis.',
        { align: 'center' }
      );

    doc.end();
  });
}

/**
 * Menghasilkan buffer PDF khusus Audit Kodingan (SAST) lengkap dengan nama file,
 * nomor baris, potongan kode rentan, rekomendasi, dan Master Prompt AI siap-salin.
 */
export function generateCodeAuditPdfBuffer(auditResult) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ margin: 46, size: 'A4' });
    const chunks = [];

    doc.on('data', (chunk) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const { projectName, projectPath, summary, findings = [], cveAudit, aiFixPrompt } = auditResult;
    const cveVulns = Array.isArray(cveAudit?.vulnerabilities) ? cveAudit.vulnerabilities : [];

    doc.rect(0, 0, doc.page.width, 102).fill('#0F172A');
    doc
      .fillColor('#22D3EE')
      .fontSize(20)
      .font('Helvetica-Bold')
      .text('BugScoutWeb — Laporan Audit Kodingan (SAST)', 46, 26);
    doc
      .fillColor('#CBD5E1')
      .fontSize(9.5)
      .font('Helvetica')
      .text(`Proyek: ${projectName}  |  Path: ${projectPath}`, 46, 56)
      .text(
        `Tanggal: ${new Date(auditResult.scannedAt).toLocaleString('id-ID')}  |  File: ${
          summary.filesScanned
        }  |  Baris: ${summary.linesScanned}`,
        46,
        72
      );

    doc.y = 120;

    doc
      .fillColor('#0F172A')
      .fontSize(13.5)
      .font('Helvetica-Bold')
      .text('1. Ringkasan Skor Keamanan Kodingan');
    doc.moveDown(0.35);
    doc
      .fontSize(10.5)
      .font('Helvetica')
      .fillColor('#334155')
      .text(`Skor Keamanan : ${summary.score}/100 (Grade ${summary.grade})`)
      .text(
        `Rincian       : ${summary.severityBreakdown.critical} Critical, ${summary.severityBreakdown.high} High, ${summary.severityBreakdown.medium} Medium, ${summary.severityBreakdown.low} Low`
      );

    doc.moveDown(0.9);
    doc
      .fillColor('#0F172A')
      .fontSize(13.5)
      .font('Helvetica-Bold')
      .text(`2. Daftar Celah Kodingan (${findings.length})`);
    doc.moveDown(0.4);

    if (!findings.length) {
      doc
        .fillColor('#15803D')
        .fontSize(10.5)
        .font('Helvetica')
        .text('Tidak ditemukan pola celah kodingan statis pada proyek ini.');
    } else {
      findings.forEach((f, idx) => {
        if (doc.y > 675) doc.addPage();
        const sevColor = SEVERITY_COLORS[f.severity] || '#334155';
        doc
          .fillColor(sevColor)
          .fontSize(10.5)
          .font('Helvetica-Bold')
          .text(`${idx + 1}. [${f.severity.toUpperCase()}] ${f.title}`);
        doc
          .fillColor('#0F172A')
          .fontSize(9)
          .font('Helvetica-Bold')
          .text(`File: ${f.file_path}  (Baris ${f.line_number})  |  ${f.owasp_category}`);
        doc
          .fillColor('#1E293B')
          .font('Courier')
          .fontSize(8)
          .text(redactSensitiveText(f.code_context || f.matched_line), { indent: 10 });
        doc
          .fillColor('#334155')
          .font('Helvetica')
          .fontSize(9)
          .text(`Perbaikan: ${f.remediation}`);
        doc.moveDown(0.6);
      });
    }

    if (cveVulns.length > 0) {
      doc.moveDown(0.8);
      if (doc.y > 660) doc.addPage();
      doc
        .fillColor('#0F172A')
        .fontSize(13.5)
        .font('Helvetica-Bold')
        .text(`3. Paket / Library Rentan CVE (OSV.dev: ${cveVulns.length} Paket)`);
      doc.moveDown(0.4);

      cveVulns.forEach((c, idx) => {
        if (doc.y > 685) doc.addPage();
        const sevColor = SEVERITY_COLORS[c.severity] || '#334155';
        doc
          .fillColor(sevColor)
          .fontSize(10)
          .font('Helvetica-Bold')
          .text(
            `${idx + 1}. [${String(c.severity || 'medium').toUpperCase()} | ${c.cve_id}] ${c.package_name}@${c.installed_version} (${c.ecosystem})`
          );
        doc
          .fillColor('#334155')
          .fontSize(8.8)
          .font('Helvetica')
          .text(`Manifest: ${c.manifest}  |  Versi Aman: ${c.fixed_version || 'Terbaru'}`)
          .text(`Ringkasan: ${c.summary}`)
          .fillColor('#0F172A')
          .font('Courier')
          .fontSize(8.2)
          .text(`Fix: ${c.update_command}`, { indent: 10 });
        doc.moveDown(0.5);
      });
    }

    doc.addPage();
    doc
      .fillColor('#0F172A')
      .fontSize(13.5)
      .font('Helvetica-Bold')
      .text(
        `${cveVulns.length > 0 ? '4' : '3'}. Master Prompt Perbaikan Kodingan untuk AI Assistant`
      );
    doc.moveDown(0.4);
    doc
      .fillColor('#0F172A')
      .font('Courier')
      .fontSize(8.2)
      .text(redactSensitiveText(aiFixPrompt || ''), { lineGap: 2.5 });

    doc.end();
  });
}
