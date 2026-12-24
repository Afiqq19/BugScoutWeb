import * as cheerio from 'cheerio';
import { createFinding } from '../utils/owaspMapper.js';

const SENSITIVE_PROBES = [
  {
    path: '/.env',
    title: 'File Konfigurasi Sensitif (.env) Dapat Diakses Publik',
    severity: 'critical',
    owaspKey: 'A05',
    matchBody: /(APP_KEY|DB_PASSWORD|DB_HOST|AWS_SECRET|REDIS_PASSWORD|JWT_SECRET)=/i,
    remediation:
      'Segera blokir akses publik ke file .env dan lakukan rotasi semua kredensial/API key yang ada di dalamnya.',
    configSnippet: `# Nginx\nlocation ~ /\\.env {\n    deny all;\n    return 404;\n}\n\n# Apache / Laravel (.htaccess)\n<FilesMatch "^\\.env">\n    Require all denied\n</FilesMatch>`,
  },
  {
    path: '/.git/config',
    title: 'Direktori Repositori Git (/.git/config) Terbuka ke Publik',
    severity: 'critical',
    owaspKey: 'A05',
    matchBody: /\[core\]|repositoryformatversion/i,
    remediation:
      'Blokir akses HTTP ke seluruh direktori .git agar source code dan riwayat commit tidak dapat diunduh.',
    configSnippet: `# Nginx\nlocation ~ /\\.git {\n    deny all;\n    return 404;\n}\n\n# Apache (.htaccess)\nRedirectMatch 404 /\\.git`,
  },
  {
    path: '/phpinfo.php',
    title: 'Halaman Debug phpinfo.php Terbuka ke Publik',
    severity: 'high',
    owaspKey: 'A05',
    matchBody: /phpinfo\(\)|PHP Version/i,
    remediation: 'Hapus file phpinfo.php dari server produksi karena membocorkan informasi konfigurasi dan variabel lingkungan.',
    configSnippet: `# Hapus file debug dari root web\nrm -f /var/www/html/phpinfo.php`,
  },
  {
    path: '/backup.sql',
    title: 'File Backup Database (/backup.sql) Dapat Diunduh Publik',
    severity: 'critical',
    owaspKey: 'A01',
    matchBody: /CREATE TABLE|INSERT INTO|MySQL dump|MariaDB dump/i,
    remediation: 'Pindahkan file backup database keluar dari direktori web publik (public_html/www).',
  },
  {
    path: '/wp-config.php.bak',
    title: 'File Backup Konfigurasi WordPress (wp-config.php.bak) Terbuka',
    severity: 'critical',
    owaspKey: 'A05',
    matchBody: /DB_NAME|DB_PASSWORD|DB_USER/i,
    remediation: 'Hapus seluruh file backup (.bak, .old, .swp) dari direktori publik dan ganti password database.',
  },
];

/**
 * 4. Broken Links & Exposed Paths Scanner
 * Mendeteksi file/direktori sensitif, directory listing, dan tautan internal rusak (404/5xx).
 */
export async function scanExposedPathsAndLinks({
  origin,
  allowedHost,
  homepageHtml = '',
  httpClient,
  scanMode = 'quick',
  isCancelledFn = async () => false,
}) {
  const findings = [];

  // A. Cek Directory Listing pada halaman utama
  if (/<title>\s*Index of \//i.test(homepageHtml) || /<h1>\s*Index of \//i.test(homepageHtml)) {
    findings.push(
      createFinding({
        category: 'exposed_paths',
        title: 'Directory Listing Aktif pada Web Server',
        severity: 'medium',
        owaspKey: 'A05',
        urlAffected: origin,
        evidenceSummary: 'Halaman menampilkan daftar file direktori ("Index of /").',
        remediation: 'Nonaktifkan fitur autoindex / Options Indexes pada web server Anda.',
        configSnippet: `# Nginx\nautoindex off;\n\n# Apache (.htaccess)\nOptions -Indexes`,
      })
    );
  }

  // B. Cek Exposed Sensitive Paths (Quick cek top 3; Deep cek seluruh daftar)
  const probes = scanMode === 'deep' ? SENSITIVE_PROBES : SENSITIVE_PROBES.slice(0, 3);
  for (const probe of probes) {
    if (await isCancelledFn()) break;
    const probeUrl = `${origin}${probe.path}`;
    try {
      const { response } = await httpClient.fetch(probeUrl, {
        method: 'GET',
        enforceSameHost: true,
      });
      if (response.status === 200) {
        const text = (await response.text()).slice(0, 4000);
        if (probe.matchBody.test(text)) {
          findings.push(
            createFinding({
              category: 'exposed_paths',
              title: probe.title,
              severity: probe.severity,
              owaspKey: probe.owaspKey,
              urlAffected: probeUrl,
              evidenceSummary: `Path sensitif ${probe.path} merespons HTTP 200 dan mengandung pola konten sensitif.`,
              remediation: probe.remediation,
              configSnippet: probe.configSnippet || null,
            })
          );
        }
      }
    } catch {
      // Abaikan timeout / network error per probe
    }
  }

  // C. Cek Broken Internal Links (maks 8 link pada Quick, 20 link pada Deep)
  const $ = cheerio.load(homepageHtml || '');
  const internalLinks = new Set();
  $('a[href]').each((_, el) => {
    const href = ($(el).attr('href') || '').trim();
    if (!href || href.startsWith('#') || href.startsWith('mailto:') || href.startsWith('tel:') || href.startsWith('javascript:')) {
      return;
    }
    try {
      const resolved = new URL(href, origin);
      if (resolved.hostname.toLowerCase() === allowedHost && ['http:', 'https:'].includes(resolved.protocol)) {
        resolved.hash = '';
        internalLinks.add(resolved.toString());
      }
    } catch {
      // ignore invalid href
    }
  });

  const maxLinks = scanMode === 'deep' ? 15 : 5;
  const brokenUrls = [];
  let checked = 0;

  for (const linkUrl of internalLinks) {
    if (checked >= maxLinks || (await isCancelledFn())) break;
    checked += 1;
    try {
      const { response } = await httpClient.fetch(linkUrl, {
        method: 'HEAD',
        enforceSameHost: true,
      });
      if (response.status === 404 || response.status >= 500) {
        brokenUrls.push(`${linkUrl} (HTTP ${response.status})`);
      }
    } catch {
      // Skip jika HEAD tidak didukung
    }
  }

  if (brokenUrls.length > 0) {
    findings.push(
      createFinding({
        category: 'exposed_paths',
        title: `Ditemukan ${brokenUrls.length} Tautan Internal Rusak (Broken Links)`,
        severity: 'low',
        owaspKey: 'A05',
        urlAffected: origin,
        evidenceSummary: `Daftar tautan rusak: ${brokenUrls.slice(0, 5).join(', ')}`,
        remediation:
          'Perbaiki atau hapus tautan internal yang mengarah ke halaman 404/500 untuk menjaga keandalan website dan mencegah potensi dangling resource.',
      })
    );
  }

  return { findings, discoveredInternalLinks: Array.from(internalLinks) };
}
