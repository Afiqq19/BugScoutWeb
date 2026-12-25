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
  {
    path: '/storage/logs/laravel.log',
    title: 'File Log Laravel (/storage/logs/laravel.log) Dapat Diakses Publik',
    severity: 'high',
    owaspKey: 'A05',
    matchBody: /local\.(ERROR|INFO|WARNING)|Stack trace:|#\d+\s+\//i,
    remediation:
      'Pastikan document root diarahkan ke folder /public (bukan root project) dan blokir akses publik ke direktori /storage/logs.',
    configSnippet: `# Nginx\nlocation ~ ^/storage/logs/ {\n    deny all;\n    return 404;\n}`,
  },
  {
    path: '/.env.local',
    title: 'File Konfigurasi /.env.local Dapat Diakses Publik',
    severity: 'critical',
    owaspKey: 'A05',
    matchBody: /(APP_KEY|DB_PASSWORD|API_KEY|JWT_SECRET|NEXT_PUBLIC_|VITE_)=/i,
    remediation: 'Blokir akses semua file berawalan .env* pada konfigurasi web server dan rotasi kredensial.',
  },
  {
    path: '/actuator/env',
    title: 'Endpoint Spring Boot Actuator (/actuator/env) Terbuka Publik',
    severity: 'critical',
    owaspKey: 'A05',
    matchBody: /activeProfiles|propertySources/i,
    remediation: 'Nonaktifkan atau lindungi endpoint /actuator/* dengan autentikasi ketat di jaringan internal saja.',
  },
  {
    path: '/composer.json',
    title: 'Manifest Dependensi Backend (/composer.json) Terbuka Publik',
    severity: 'low',
    owaspKey: 'A05',
    matchBody: /"require"\s*:\s*\{/i,
    remediation:
      'Arahkan document root ke folder /public atau blokir akses ke composer.json agar versi paket backend tidak mudah dipetakan penyerang.',
  },
  {
    path: '/swagger.json',
    title: 'Dokumentasi OpenAPI / Swagger (/swagger.json) Terbuka ke Publik',
    severity: 'low',
    owaspKey: 'A05',
    matchBody: /"swagger"|"openapi"/i,
    remediation:
      'Jika API bersifat privat/internal, batasi akses dokumentasi Swagger hanya untuk lingkungan development atau balik autentikasi admin.',
  },
  {
    path: '/telescope/requests',
    title: 'Panel Debug Laravel Telescope (/telescope) Terbuka ke Publik',
    severity: 'critical',
    owaspKey: 'A05',
    matchBody: /"entries"\s*:\s*\[|Laravel Telescope/i,
    remediation:
      'Segera batasi akses Laravel Telescope dengan Gate autentikasi admin atau matikan di produksi (`TELESCOPE_ENABLED=false`).',
    configSnippet: `# .env Laravel produksi\nTELESCOPE_ENABLED=false`,
  },
  {
    path: '/_ignition/health-check',
    title: 'Mode Debug Laravel Ignition (/_ignition) Aktif di Produksi',
    severity: 'high',
    owaspKey: 'A05',
    matchBody: /"can_execute_commands"|"ignition"/i,
    remediation:
      'Set `APP_DEBUG=false` dan `APP_ENV=production` di file `.env` agar panel debug Ignition tidak terbuka di produksi.',
    configSnippet: `# .env Laravel produksi\nAPP_ENV=production\nAPP_DEBUG=false`,
  },
  {
    path: '/wp-json/wp/v2/users',
    title: 'WordPress REST API Membocorkan Daftar Username Admin (/wp-json/wp/v2/users)',
    severity: 'medium',
    owaspKey: 'A01',
    matchBody: /"slug"\s*:\s*"[^"]+".*"avatar_urls"/i,
    remediation:
      'Batasi endpoint `/wp-json/wp/v2/users` hanya untuk pengguna terautentikasi agar username admin tidak mudah dipanen untuk brute-force.',
  },
  {
    path: '/xmlrpc.php',
    title: 'Endpoint WordPress XML-RPC (/xmlrpc.php) Aktif & Terbuka',
    severity: 'medium',
    owaspKey: 'A05',
    matchBody: /XML-RPC server accepts POST requests only/i,
    remediation:
      'Blokir akses `/xmlrpc.php` di Nginx/Apache/.htaccess atau Cloudflare WAF untuk mencegah serangan brute-force & DDoS amplifikasi.',
    configSnippet: `# Nginx\nlocation = /xmlrpc.php {\n    deny all;\n    return 403;\n}`,
  },
  {
    path: '/phpmyadmin/',
    title: 'Panel Database phpMyAdmin (/phpmyadmin) Terbuka ke Internet Publik',
    severity: 'high',
    owaspKey: 'A05',
    matchBody: /phpMyAdmin|pma_username/i,
    remediation:
      'Jangan ekspos phpMyAdmin ke internet publik; batasi hanya lewat VPN/SSH Tunnel atau IP Whitelist Cloudflare Zero Trust.',
  },
  {
    path: '/api/users',
    title: 'Endpoint API Sensitif (/api/users) Mengembalikan Data JSON Tanpa Login',
    severity: 'critical',
    owaspKey: 'A01',
    matchBody: /^\s*[\[{][\s\S]{0,1200}"(?:email|password|password_hash|role|phone)"\s*:/i,
    remediation:
      'Pasang middleware autentikasi (JWT / Sanctum / Session Guard) pada endpoint `/api/users` dan jangan pernah kembalikan data pengguna secara publik.',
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

  // B. Cek Exposed Sensitive Paths (Quick cek top 8; Deep cek seluruh daftar v6)
  const probes = scanMode === 'deep' ? SENSITIVE_PROBES : SENSITIVE_PROBES.slice(0, 8);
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

  // B2. Cek HTTP TRACE Method pada Deep Scan (Cross-Site Tracing / XST)
  if (scanMode === 'deep' && !(await isCancelledFn())) {
    try {
      const { response: traceRes } = await httpClient.fetch(origin, {
        method: 'TRACE',
        enforceSameHost: true,
      });
      if (traceRes.status === 200) {
        findings.push(
          createFinding({
            category: 'exposed_paths',
            title: 'Metode HTTP Berbahaya (TRACE) Aktif di Web Server',
            severity: 'medium',
            owaspKey: 'A05',
            urlAffected: origin,
            evidenceSummary: 'Server merespons HTTP 200 terhadap permintaan metode TRACE.',
            remediation: 'Nonaktifkan metode HTTP TRACE (Apache: `TraceEnable off`, Nginx: blokir 405).',
            configSnippet: `# Apache\nTraceEnable off\n\n# Nginx\nif ($request_method = TRACE) { return 405; }`,
          })
        );
      }
    } catch {
      // aman — sebagian besar server menolak TRACE
    }
  }

  // B3. Cek /robots.txt & /sitemap.xml untuk menemukan rute internal tambahan bagi Deep Scan Bot
  const sitemapLinks = new Set();
  if (!(await isCancelledFn())) {
    try {
      const { response: robotsRes } = await httpClient.fetch(`${origin}/robots.txt`, {
        method: 'GET',
        enforceSameHost: true,
      });
      if (robotsRes.status === 200) {
        const robotsText = (await robotsRes.text()).slice(0, 6000);
        const sensitiveDisallow = [];
        for (const line of robotsText.split(/\r?\n/)) {
          const m = line.match(/^\s*Disallow:\s*(\/\S+)/i);
          if (m && /admin|backup|secret|config|debug|private|phpmyadmin|cpanel|db/i.test(m[1])) {
            sensitiveDisallow.push(m[1]);
          }
        }
        if (sensitiveDisallow.length >= 2) {
          findings.push(
            createFinding({
              category: 'exposed_paths',
              title: `File /robots.txt Mengungkap ${sensitiveDisallow.length} Path Sensitif/Admin`,
              severity: 'low',
              owaspKey: 'A05',
              urlAffected: `${origin}/robots.txt`,
              evidenceSummary: `robots.txt mencantumkan path sensitif: ${sensitiveDisallow.slice(0, 5).join(', ')}`,
              remediation:
                'Jangan mengandalkan robots.txt untuk menyembunyikan panel admin; lindungi path sensitif dengan autentikasi kuat & pembatasan IP.',
            })
          );
        }
      }
    } catch {
      // ignore
    }
  }

  if (scanMode === 'deep' && !(await isCancelledFn())) {
    try {
      const { response: smRes } = await httpClient.fetch(`${origin}/sitemap.xml`, {
        method: 'GET',
        enforceSameHost: true,
      });
      if (smRes.status === 200) {
        const smXml = (await smRes.text()).slice(0, 120000);
        const locMatches = smXml.matchAll(/<loc>\s*(https?:\/\/[^<\s]+)\s*<\/loc>/gi);
        for (const match of locMatches) {
          if (sitemapLinks.size >= 15) break;
          try {
            const u = new URL(match[1]);
            if (u.hostname.toLowerCase() === allowedHost) {
              sitemapLinks.add(u.toString());
            }
          } catch {
            // ignore
          }
        }
      }
    } catch {
      // ignore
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

  return {
    findings,
    discoveredInternalLinks: Array.from(new Set([...internalLinks, ...sitemapLinks])),
  };
}
