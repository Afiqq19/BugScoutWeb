import { createFinding } from '../utils/owaspMapper.js';

/**
 * 1. Security Headers Scanner
 * Memeriksa CSP, HSTS, X-Frame-Options, X-Content-Type-Options, dan Referrer-Policy.
 */
export function scanSecurityHeaders(url, headers) {
  const findings = [];
  const get = (name) => headers.get(name.toLowerCase());
  const isHttps = url.startsWith('https://');

  const csp = get('content-security-policy');
  if (!csp) {
    findings.push(
      createFinding({
        category: 'security_headers',
        title: 'Header Content-Security-Policy (CSP) Tidak Ditemukan',
        severity: 'high',
        owaspKey: 'A05',
        urlAffected: url,
        evidenceSummary: 'Respons HTTP tidak menyertakan header Content-Security-Policy.',
        remediation:
          'Tambahkan header Content-Security-Policy untuk membatasi sumber skrip, gaya, dan objek yang boleh dimuat browser guna memitigasi serangan XSS.',
        configSnippet: `# Nginx\nadd_header Content-Security-Policy "default-src 'self'; img-src 'self' data: https:; script-src 'self'; style-src 'self' 'unsafe-inline';" always;\n\n# Apache / Laravel (.htaccess)\nHeader always set Content-Security-Policy "default-src 'self'; img-src 'self' data: https:; script-src 'self'; style-src 'self' 'unsafe-inline';"`,
      })
    );
  } else if (/(?<!wasm-)unsafe-eval/i.test(csp) || /(?:^|\s)\*(?:\s|;|$)/.test(csp)) {
    findings.push(
      createFinding({
        category: 'security_headers',
        title: 'Konfigurasi Content-Security-Policy (CSP) Terlalu Longgar',
        severity: 'medium',
        owaspKey: 'A05',
        urlAffected: url,
        evidenceSummary: `Header CSP mengandung direktif berisiko ('unsafe-eval' atau wildcard '*'): ${csp.slice(0, 180)}`,
        remediation:
          'Hilangkan penggunaan unsafe-eval dan wildcard (*) pada CSP. Gunakan daftar domain tepercaya atau nonce/hash untuk skrip inline.',
        configSnippet: `# Nginx\nadd_header Content-Security-Policy "default-src 'self'; script-src 'self' https://cdn.domain-anda.com; object-src 'none'; base-uri 'self';" always;`,
      })
    );
  } else if (/script-src[^;]*'unsafe-inline'/i.test(csp)) {
    findings.push(
      createFinding({
        category: 'security_headers',
        title: "CSP script-src Mengizinkan 'unsafe-inline' (Rentan XSS)",
        severity: 'medium',
        owaspKey: 'A03',
        urlAffected: url,
        evidenceSummary: `Direktif script-src pada CSP masih memuat 'unsafe-inline': ${csp.slice(0, 180)}`,
        remediation:
          "Hapus 'unsafe-inline' dari direktif script-src dan gunakan nonce/hash atau file JS terpisah untuk mencegah eksekusi skrip injeksi XSS.",
      })
    );
  }

  const hsts = get('strict-transport-security');
  if (isHttps && !hsts) {
    findings.push(
      createFinding({
        category: 'security_headers',
        title: 'Header Strict-Transport-Security (HSTS) Tidak Ditemukan',
        severity: 'medium',
        owaspKey: 'A02',
        urlAffected: url,
        evidenceSummary: 'Website menggunakan HTTPS namun tidak mengirimkan header Strict-Transport-Security.',
        remediation:
          'Aktifkan HSTS agar browser selalu memaksa koneksi HTTPS dan mencegah serangan SSL stripping / downgrade.',
        configSnippet: `# Nginx\nadd_header Strict-Transport-Security "max-age=31536000; includeSubDomains; preload" always;\n\n# Apache (.htaccess)\nHeader always set Strict-Transport-Security "max-age=31536000; includeSubDomains"`,
      })
    );
  } else if (isHttps && hsts) {
    const match = hsts.match(/max-age=(\d+)/i);
    if (!match || Number(match[1]) < 15552000) {
      findings.push(
        createFinding({
          category: 'security_headers',
          title: 'Durasi max-age HSTS Terlalu Singkat',
          severity: 'low',
          owaspKey: 'A02',
          urlAffected: url,
          evidenceSummary: `Nilai HSTS saat ini: ${hsts}. Disarankan minimal 15552000 detik (6 bulan) atau 31536000 (1 tahun).`,
          remediation: 'Tingkatkan nilai max-age pada Strict-Transport-Security menjadi minimal 31536000.',
          configSnippet: `add_header Strict-Transport-Security "max-age=31536000; includeSubDomains" always;`,
        })
      );
    }
  }

  const xfo = get('x-frame-options');
  const hasFrameAncestors = csp && /frame-ancestors/i.test(csp);
  if (!xfo && !hasFrameAncestors) {
    findings.push(
      createFinding({
        category: 'security_headers',
        title: 'Perlindungan Clickjacking (X-Frame-Options) Tidak Aktif',
        severity: 'medium',
        owaspKey: 'A05',
        urlAffected: url,
        evidenceSummary: 'Header X-Frame-Options maupun direktif CSP frame-ancestors tidak ditemukan.',
        remediation:
          'Tambahkan header X-Frame-Options: SAMEORIGIN (atau DENY) agar halaman website tidak dapat disematkan di iframe situs berbahaya.',
        configSnippet: `# Nginx\nadd_header X-Frame-Options "SAMEORIGIN" always;\n\n# Apache / Laravel (.htaccess)\nHeader always set X-Frame-Options "SAMEORIGIN"`,
      })
    );
  }

  const xcto = get('x-content-type-options');
  if (!xcto || xcto.toLowerCase().trim() !== 'nosniff') {
    findings.push(
      createFinding({
        category: 'security_headers',
        title: 'Header X-Content-Type-Options: nosniff Tidak Ditemukan',
        severity: 'low',
        owaspKey: 'A05',
        urlAffected: url,
        evidenceSummary: `Nilai header X-Content-Type-Options: ${xcto || '(kosong)'}.`,
        remediation:
          'Atur header X-Content-Type-Options menjadi nosniff untuk mencegah browser melakukan MIME-type sniffing.',
        configSnippet: `# Nginx\nadd_header X-Content-Type-Options "nosniff" always;\n\n# Apache (.htaccess)\nHeader always set X-Content-Type-Options "nosniff"`,
      })
    );
  }

  const referrer = get('referrer-policy');
  if (!referrer) {
    findings.push(
      createFinding({
        category: 'security_headers',
        title: 'Header Referrer-Policy Belum Dikonfigurasi',
        severity: 'low',
        owaspKey: 'A05',
        urlAffected: url,
        evidenceSummary: 'Respons HTTP tidak menyertakan header Referrer-Policy.',
        remediation:
          'Tambahkan Referrer-Policy: strict-origin-when-cross-origin untuk mencegah kebocoran parameter URL ke domain pihak ketiga.',
        configSnippet: `# Nginx\nadd_header Referrer-Policy "strict-origin-when-cross-origin" always;\n\n# Apache (.htaccess)\nHeader always set Referrer-Policy "strict-origin-when-cross-origin"`,
      })
    );
  }

  const permissionsPolicy = get('permissions-policy') || get('feature-policy');
  if (!permissionsPolicy) {
    findings.push(
      createFinding({
        category: 'security_headers',
        title: 'Header Permissions-Policy Belum Dikonfigurasi',
        severity: 'low',
        owaspKey: 'A05',
        urlAffected: url,
        evidenceSummary:
          'Respons HTTP tidak menyertakan header Permissions-Policy untuk membatasi akses kamera, mikrofon, dan geolokasi.',
        remediation:
          'Tambahkan header Permissions-Policy untuk membatasi fitur perangkat browser yang tidak digunakan oleh website Anda.',
        configSnippet: `# Nginx\nadd_header Permissions-Policy "camera=(), microphone=(), geolocation=()" always;`,
      })
    );
  }

  const coop = get('cross-origin-opener-policy');
  if (isHttps && !coop) {
    findings.push(
      createFinding({
        category: 'security_headers',
        title: 'Header Cross-Origin-Opener-Policy (COOP) Belum Aktif',
        severity: 'low',
        owaspKey: 'A05',
        urlAffected: url,
        evidenceSummary:
          'Header Cross-Origin-Opener-Policy tidak ditemukan sehingga isolasi tab lintas-origin (XS-Leaks/Spectre) belum optimal.',
        remediation:
          'Tambahkan header Cross-Origin-Opener-Policy: same-origin-allow-popups atau same-origin pada konfigurasi web server.',
        configSnippet: `# Nginx\nadd_header Cross-Origin-Opener-Policy "same-origin-allow-popups" always;`,
      })
    );
  }

  const corp = get('cross-origin-resource-policy');
  if (isHttps && !corp) {
    findings.push(
      createFinding({
        category: 'security_headers',
        title: 'Header Cross-Origin-Resource-Policy (CORP) Belum Dikonfigurasi',
        severity: 'low',
        owaspKey: 'A05',
        urlAffected: url,
        evidenceSummary:
          'Header Cross-Origin-Resource-Policy tidak ditemukan (situs lain dapat menyematkan aset respons secara lintas-origin).',
        remediation:
          'Tambahkan header `Cross-Origin-Resource-Policy: same-origin` (atau `cross-origin` bila aset memang sengaja dipakai domain lain).',
        configSnippet: `# Nginx\nadd_header Cross-Origin-Resource-Policy "same-origin" always;`,
      })
    );
  }

  return findings;
}
