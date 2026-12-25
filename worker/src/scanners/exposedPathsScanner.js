import * as cheerio from 'cheerio';
import { createFinding } from '../utils/owaspMapper.js';

const SENSITIVE_PROBES = [
  {
    path: '/.env',
    group: 'File Rahasia',
    label: 'File Konfigurasi (.env)',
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
    group: 'File Rahasia',
    label: 'Repositori Git (/.git/config)',
    title: 'Direktori Repositori Git (/.git/config) Terbuka ke Publik',
    severity: 'critical',
    owaspKey: 'A05',
    matchBody: /\[core\]|repositoryformatversion/i,
    remediation:
      'Blokir akses HTTP ke seluruh direktori .git agar source code dan riwayat commit tidak dapat diunduh.',
    configSnippet: `# Nginx\nlocation ~ /\\.git {\n    deny all;\n    return 404;\n}\n\n# Apache (.htaccess)\nRedirectMatch 404 /\\.git`,
  },
  {
    path: '/storage/',
    group: 'Storage & Upload',
    label: 'Folder Storage Publik (/storage/)',
    title: 'Direktori /storage/ Terbuka (Directory Listing Aktif)',
    severity: 'high',
    owaspKey: 'A01',
    matchBody: /<title>\s*Index of \/storage|<h1>\s*Index of \/storage/i,
    isStorageRoute: true,
    remediation:
      'Matikan directory listing (`autoindex off` / `Options -Indexes`) dan proteksi file privat dengan signed URL atau autentikasi.',
    configSnippet: `# Nginx\nlocation ^~ /storage/ {\n    autoindex off;\n}`,
  },
  {
    path: '/uploads/',
    group: 'Storage & Upload',
    label: 'Folder Upload Publik (/uploads/)',
    title: 'Direktori /uploads/ Terbuka (Directory Listing Aktif)',
    severity: 'high',
    owaspKey: 'A01',
    matchBody: /<title>\s*Index of \/uploads|<h1>\s*Index of \/uploads/i,
    isStorageRoute: true,
    remediation:
      'Matikan directory listing pada folder `/uploads/` dan pastikan file sensitif pengguna tidak dapat diakses langsung tanpa autentikasi.',
  },
  {
    path: '/storage/images/',
    group: 'Storage & Upload',
    label: 'Folder Gambar Storage (/storage/images/)',
    title: 'Direktori /storage/images/ Terbuka Tanpa Login (Directory Listing Aktif)',
    severity: 'high',
    owaspKey: 'A01',
    matchBody: /<title>\s*Index of \/storage\/images|<h1>\s*Index of \/storage\/images/i,
    isStorageRoute: true,
    remediation:
      'Matikan directory listing (`autoindex off` / `Options -Indexes`) dan lindungi folder `/storage/images/` dengan middleware autentikasi atau Signed URL jika berisi gambar privat.',
  },
  {
    path: '/storage/uploads/',
    group: 'Storage & Upload',
    label: 'Folder Upload Storage (/storage/uploads/)',
    title: 'Direktori /storage/uploads/ Terbuka Tanpa Login (Directory Listing Aktif)',
    severity: 'high',
    owaspKey: 'A01',
    matchBody: /<title>\s*Index of \/storage\/uploads|<h1>\s*Index of \/storage\/uploads/i,
    isStorageRoute: true,
    remediation:
      'Matikan directory listing (`autoindex off`) dan pindahkan file upload privat ke disk non-publik dengan rute controller ber-autentikasi / Signed URL.',
  },
  {
    path: '/storage/documents/',
    group: 'Storage & Upload',
    label: 'Folder Dokumen Privat (/storage/documents/)',
    title: 'Direktori Dokumen /storage/documents/ Terbuka Tanpa Login',
    severity: 'critical',
    owaspKey: 'A01',
    matchBody: /<title>\s*Index of \/storage\/documents|<h1>\s*Index of \/storage\/documents/i,
    isStorageRoute: true,
    remediation:
      'SEGERA blokir akses publik ke `/storage/documents/` dan wajibkan autentikasi login + Signed URL agar dokumen privat tidak bisa diunduh sembarang orang.',
  },
  {
    path: '/storage/logs/laravel.log',
    group: 'Log & Debug',
    label: 'Log Laravel (/storage/logs/laravel.log)',
    title: 'File Log Laravel (/storage/logs/laravel.log) Dapat Diakses Publik',
    severity: 'high',
    owaspKey: 'A05',
    matchBody: /local\.(ERROR|INFO|WARNING)|Stack trace:|#\d+\s+\//i,
    remediation:
      'Pastikan document root diarahkan ke folder /public (bukan root project) dan blokir akses publik ke direktori /storage/logs.',
    configSnippet: `# Nginx\nlocation ~ ^/storage/logs/ {\n    deny all;\n    return 404;\n}`,
  },
  {
    path: '/backup.sql',
    group: 'Backup & DB',
    label: 'File Backup Database (/backup.sql)',
    title: 'File Backup Database (/backup.sql) Dapat Diunduh Publik',
    severity: 'critical',
    owaspKey: 'A01',
    matchBody: /CREATE TABLE|INSERT INTO|MySQL dump|MariaDB dump/i,
    remediation: 'Pindahkan file backup database keluar dari direktori web publik (public_html/www).',
  },
  {
    path: '/phpinfo.php',
    group: 'Log & Debug',
    label: 'Debug PHP (/phpinfo.php)',
    title: 'Halaman Debug phpinfo.php Terbuka ke Publik',
    severity: 'high',
    owaspKey: 'A05',
    matchBody: /phpinfo\(\)|PHP Version/i,
    remediation: 'Hapus file phpinfo.php dari server produksi karena membocorkan informasi konfigurasi dan variabel lingkungan.',
    configSnippet: `# Hapus file debug dari root web\nrm -f /var/www/html/phpinfo.php`,
  },
  {
    path: '/api/users',
    group: 'API & Akses',
    label: 'Endpoint API User (/api/users)',
    title: 'Endpoint API Sensitif (/api/users) Mengembalikan Data JSON Tanpa Login',
    severity: 'critical',
    owaspKey: 'A01',
    matchBody: /^\s*[\[{][\s\S]{0,1200}"(?:email|password|password_hash|role|phone)"\s*:/i,
    remediation:
      'Pasang middleware autentikasi (JWT / Sanctum / Session Guard) pada endpoint `/api/users` dan jangan pernah kembalikan data pengguna secara publik.',
  },
  {
    path: '/api/settings',
    group: 'API & Akses',
    label: 'Endpoint API Pengaturan (/api/settings)',
    title: 'Endpoint API Pengaturan (/api/settings) Terbuka Tanpa Login',
    severity: 'high',
    owaspKey: 'A01',
    matchBody: /^\s*[\[{][\s\S]{0,1200}"(?:smtp|mail_|api_key|secret|telegram|database|password|admin_email)"\s*:/i,
    remediation:
      'Lindungi endpoint `/api/settings` dengan middleware admin/autentikasi wajib dan jangan pernah kirim konfigurasi sensitif ke klien tanpa login.',
  },
  {
    path: '/api/admin',
    group: 'API & Akses',
    label: 'Endpoint API Admin (/api/admin)',
    title: 'Endpoint API Admin (/api/admin) Mengembalikan Data JSON Tanpa Login',
    severity: 'critical',
    owaspKey: 'A01',
    matchBody: /^\s*[\[{][\s\S]{0,1200}"(?:users|admin|total|revenue|email|role|logs|token)"\s*:/i,
    remediation:
      'Pasang middleware autentikasi + pengecekan role admin (`requireAuth` + `requireRole("admin")` atau Laravel `auth:sanctum`) pada seluruh grup route `/api/admin/*`.',
  },
  {
    path: '/telescope/requests',
    group: 'Log & Debug',
    label: 'Laravel Telescope (/telescope)',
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
    group: 'Log & Debug',
    label: 'Laravel Ignition (/_ignition)',
    title: 'Mode Debug Laravel Ignition (/_ignition) Aktif di Produksi',
    severity: 'high',
    owaspKey: 'A05',
    matchBody: /"can_execute_commands"|"ignition"/i,
    remediation:
      'Set `APP_DEBUG=false` dan `APP_ENV=production` di file `.env` agar panel debug Ignition tidak terbuka di produksi.',
    configSnippet: `# .env Laravel produksi\nAPP_ENV=production\nAPP_DEBUG=false`,
  },
  {
    path: '/phpmyadmin/',
    group: 'Backup & DB',
    label: 'Panel Database (/phpmyadmin/)',
    title: 'Panel Database phpMyAdmin (/phpmyadmin) Terbuka ke Internet Publik',
    severity: 'high',
    owaspKey: 'A05',
    isPublicLoginPanel: true,
    matchBody: /phpMyAdmin|pma_username/i,
    remediation:
      'Jangan ekspos halaman login phpMyAdmin ke internet publik; batasi hanya lewat VPN/SSH Tunnel atau IP Whitelist Cloudflare Zero Trust.',
  },
  {
    path: '/wp-json/wp/v2/users',
    group: 'API & Akses',
    label: 'WordPress Users (/wp-json/wp/v2/users)',
    title: 'WordPress REST API Membocorkan Daftar Username Admin (/wp-json/wp/v2/users)',
    severity: 'medium',
    owaspKey: 'A01',
    matchBody: /"slug"\s*:\s*"[^"]+".*"avatar_urls"/i,
    remediation:
      'Batasi endpoint `/wp-json/wp/v2/users` hanya untuk pengguna terautentikasi agar username admin tidak mudah dipanen untuk brute-force.',
  },
  {
    path: '/admin',
    group: 'API & Akses',
    label: 'Panel Admin Tanpa Login (/admin)',
    title: 'Halaman Panel Admin (/admin) Dapat Diakses Tanpa Login',
    severity: 'critical',
    owaspKey: 'A01',
    isAdminRouteCheck: true,
    matchBody: /\b(logout|keluar|sign out|manajemen user|data pengguna|pengaturan admin)\b/i,
    remediation:
      'Pasang middleware autentikasi wajib pada route `/admin` agar pengunjung yang belum login otomatis diarahkan ke halaman login.',
  },
  {
    path: '/dashboard',
    group: 'API & Akses',
    label: 'Dashboard Privat Tanpa Login (/dashboard)',
    title: 'Halaman Dashboard (/dashboard) Dapat Diakses Tanpa Login',
    severity: 'critical',
    owaspKey: 'A01',
    isAdminRouteCheck: true,
    matchBody: /\b(logout|keluar|sign out|manajemen user|total pendapatan|pengaturan akun)\b/i,
    remediation:
      'Pasang middleware autentikasi wajib pada route `/dashboard` agar tidak bisa diakses tanpa sesi login yang valid.',
  },
  {
    path: '/profile',
    group: 'API & Akses',
    label: 'Halaman Profil Tanpa Login (/profile)',
    title: 'Halaman Profil (/profile) Dapat Diakses Tanpa Login',
    severity: 'high',
    owaspKey: 'A01',
    isAdminRouteCheck: true,
    matchBody: /\b(logout|keluar|ganti password|ubah password|email admin|api key)\b/i,
    remediation:
      'Pasang middleware autentikasi wajib pada route `/profile` agar pengunjung tamu otomatis dialihkan ke halaman login.',
  },
  {
    path: '/.env.local',
    group: 'File Rahasia',
    label: 'File Konfigurasi (/.env.local)',
    title: 'File Konfigurasi /.env.local Dapat Diakses Publik',
    severity: 'critical',
    owaspKey: 'A05',
    matchBody: /(APP_KEY|DB_PASSWORD|API_KEY|JWT_SECRET|NEXT_PUBLIC_|VITE_)=/i,
    remediation: 'Blokir akses semua file berawalan .env* pada konfigurasi web server dan rotasi kredensial.',
  },
  {
    path: '/wp-config.php.bak',
    group: 'Backup & DB',
    label: 'Backup WP Config (/wp-config.php.bak)',
    title: 'File Backup Konfigurasi WordPress (wp-config.php.bak) Terbuka',
    severity: 'critical',
    owaspKey: 'A05',
    matchBody: /DB_NAME|DB_PASSWORD|DB_USER/i,
    remediation: 'Hapus seluruh file backup (.bak, .old, .swp) dari direktori publik dan ganti password database.',
  },
  {
    path: '/xmlrpc.php',
    group: 'API & Akses',
    label: 'WordPress XML-RPC (/xmlrpc.php)',
    title: 'Endpoint WordPress XML-RPC (/xmlrpc.php) Aktif & Terbuka',
    severity: 'medium',
    owaspKey: 'A05',
    matchBody: /XML-RPC server accepts POST requests only/i,
    remediation:
      'Blokir akses `/xmlrpc.php` di Nginx/Apache/.htaccess atau Cloudflare WAF untuk mencegah serangan brute-force & DDoS amplifikasi.',
    configSnippet: `# Nginx\nlocation = /xmlrpc.php {\n    deny all;\n    return 403;\n}`,
  },
  {
    path: '/composer.json',
    group: 'File Rahasia',
    label: 'Manifest Dependensi (/composer.json)',
    title: 'Manifest Dependensi Backend (/composer.json) Terbuka Publik',
    severity: 'low',
    owaspKey: 'A05',
    matchBody: /"require"\s*:\s*\{/i,
    remediation:
      'Arahkan document root ke folder /public atau blokir akses ke composer.json agar versi paket backend tidak mudah dipetakan penyerang.',
  },
  {
    path: '/swagger.json',
    group: 'API & Akses',
    label: 'Dokumentasi API (/swagger.json)',
    title: 'Dokumentasi OpenAPI / Swagger (/swagger.json) Terbuka ke Publik',
    severity: 'low',
    owaspKey: 'A05',
    matchBody: /"swagger"|"openapi"/i,
    remediation:
      'Jika API bersifat privat/internal, batasi akses dokumentasi Swagger hanya untuk lingkungan development atau balik autentikasi admin.',
  },
  {
    path: '/graphql',
    group: 'API & Akses',
    label: 'Endpoint GraphQL (/graphql)',
    title: 'Endpoint GraphQL (/graphql) Terbuka ke Publik',
    severity: 'low',
    owaspKey: 'A05',
    matchBody: /GraphiQL|graphql|Must provide query string|"errors"/i,
    remediation:
      'Matikan GraphQL Playground/GraphiQL & Introspection di server produksi, serta wajibkan autentikasi pada query sensitif.',
  },
  {
    path: '/api/health',
    group: 'Log & Debug',
    label: 'Health Check Detail (/api/health)',
    title: 'Endpoint /api/health Membocorkan Informasi Database/Server',
    severity: 'low',
    owaspKey: 'A05',
    matchBody: /"(?:db_host|database_url|mysql_version|php_version|commit|internal_ip|redis_host)"/i,
    remediation:
      'Jangan sertakan versi detail server, host database, atau informasi internal infrastruktur pada endpoint health publik.',
  },
  {
    path: '/config.json',
    group: 'File Rahasia',
    label: 'File Konfigurasi (/config.json)',
    title: 'File Konfigurasi (/config.json) Terbuka ke Publik',
    severity: 'high',
    owaspKey: 'A05',
    matchBody: /"(?:apiKey|api_key|secret|db_password|firebase|client_secret)"/i,
    remediation:
      'Pindahkan konfigurasi rahasia dari config.json publik ke environment variable (.env) di sisi backend.',
  },
  {
    path: '/backup.zip',
    group: 'Backup & DB',
    label: 'Arsip Backup (/backup.zip)',
    title: 'File Arsip Backup (/backup.zip) Dapat Diunduh Publik',
    severity: 'critical',
    owaspKey: 'A01',
    matchBody: /^PK\x03\x04/,
    remediation:
      'SEGERA hapus file backup.zip dari direktori web publik agar source code & database tidak bisa diunduh siapa saja.',
  },
  {
    path: '/dump.sql',
    group: 'Backup & DB',
    label: 'Dump Database (/dump.sql)',
    title: 'File Dump Database (/dump.sql) Dapat Diunduh Publik',
    severity: 'critical',
    owaspKey: 'A01',
    matchBody: /CREATE TABLE|INSERT INTO|MySQL dump|MariaDB dump/i,
    remediation: 'Pindahkan atau hapus file dump.sql keluar dari folder publik server.',
  },
  {
    path: '/api/v1/users',
    group: 'API & Akses',
    label: 'Endpoint API v1 (/api/v1/users)',
    title: 'Endpoint /api/v1/users Mengembalikan Data Pengguna Tanpa Login',
    severity: 'critical',
    owaspKey: 'A01',
    matchBody: /^\s*[\[{][\s\S]{0,1200}"(?:email|password|password_hash|role|phone)"\s*:/i,
    remediation: 'Pasang middleware autentikasi wajib pada seluruh endpoint `/api/v1/users`.',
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

  // B. Cek Peta Pintu Masuk & Exposed Sensitive Paths
  // Otomatis tambahkan juga folder /storage/... atau /uploads/... yang ditemukan langsung di HTML website target!
  const $ = cheerio.load(homepageHtml || '');
  const discoveredStorageDirs = new Set();
  $('img[src], a[href], source[src]').each((_, el) => {
    const raw = ($(el).attr('src') || $(el).attr('href') || '').trim();
    if (!raw) return;
    try {
      const u = new URL(raw, origin);
      if (u.hostname.toLowerCase() !== allowedHost) return;
      const m = u.pathname.match(/^(\/(?:storage|uploads|files|media|documents)\/[a-zA-Z0-9_-]+\/)/i);
      if (m && discoveredStorageDirs.size < 3) {
        discoveredStorageDirs.add(m[1]);
      }
    } catch {
      // ignore
    }
  });

  const baseProbes = scanMode === 'deep' ? SENSITIVE_PROBES : SENSITIVE_PROBES.slice(0, 19);
  const existingPaths = new Set(baseProbes.map((p) => p.path.toLowerCase()));
  const dynamicStorageProbes = [];
  for (const dirPath of discoveredStorageDirs) {
    if (!existingPaths.has(dirPath.toLowerCase())) {
      existingPaths.add(dirPath.toLowerCase());
      dynamicStorageProbes.push({
        path: dirPath,
        group: 'Storage Ditemukan',
        label: `Folder Storage Website (${dirPath})`,
        title: `Direktori ${dirPath} Terbuka Tanpa Login (Directory Listing Aktif)`,
        severity: 'high',
        owaspKey: 'A01',
        matchBody: /<title>\s*Index of \/|<h1>\s*Index of \//i,
        isStorageRoute: true,
        remediation: `Matikan directory listing (\`autoindex off\` / \`Options -Indexes\`) pada ${dirPath} dan lindungi file privat dengan autentikasi atau Signed URL.`,
      });
    }
  }

  const probes = [...baseProbes, ...dynamicStorageProbes];
  const accessAudit = [];

  function buildDoorAiFixPrompt({ probe, probeUrl, httpStatus, statusTag, note }) {
    return [
      `Tolong perbaiki celah keamanan akses tanpa login pada website saya (${origin}):`,
      `- Link Terdampak : ${probeUrl}`,
      `- Bagian / Pintu : ${probe.label || probe.path} (${probe.group || 'Akses Publik'})`,
      `- Status Uji     : ${statusTag === 'vulnerable' ? 'TERBUKA PUBLIK / RENTAN' : 'PERLU PENGERASAN / CEK MANUAL'} (HTTP ${httpStatus})`,
      `- Temuan         : ${note}`,
      '',
      'Instruksi Perbaikan:',
      `1. Cari konfigurasi route/controller atau web server (Nginx / Apache / Laravel / Express) yang melayani path \`${probe.path}\`.`,
      `2. ${probe.remediation}`,
      probe.isStorageRoute
        ? '3. Jika folder ini menyimpan gambar/dokumen privat (bukan aset publik umum), proteksi aksesnya menggunakan Signed URL (HMAC / Laravel temporarySignedRoute) atau middleware login, serta pastikan aman dari Path Traversal (`../`).'
        : '3. Pastikan jika diakses tanpa login/otorisasi, server menolak tegas dengan HTTP 401/403/404 atau redirect ke halaman login.',
    ].join('\n');
  }

  for (const probe of probes) {
    if (await isCancelledFn()) break;
    const probeUrl = `${origin}${probe.path}`;
    try {
      const { response, finalUrl: resolvedProbeUrl } = await httpClient.fetch(probeUrl, {
        method: 'GET',
        enforceSameHost: true,
      });
      const httpStatus = response.status;
      const text = httpStatus === 200 ? (await response.text()).slice(0, 6000) : '';
      const redirectedAway =
        resolvedProbeUrl &&
        new URL(resolvedProbeUrl).pathname.toLowerCase() !== probe.path.toLowerCase();

      let isVulnerable = false;
      let statusTag = 'protected';
      let note =
        httpStatus === 403
          ? 'Aman — Server menolak akses publik (HTTP 403 Forbidden).'
          : httpStatus === 404
          ? 'Aman — Path tidak tersedia / disembunyikan (HTTP 404).'
          : httpStatus === 401
          ? 'Aman — Wajib login / autentikasi (HTTP 401).'
          : redirectedAway
          ? `Aman — Dialihkan otomatis ke ${new URL(resolvedProbeUrl).pathname}.`
          : `Aman — Tidak membocorkan konten sensitif (HTTP ${httpStatus}).`;

      if (httpStatus === 200) {
        if (probe.isAdminRouteCheck) {
          const hasLoginInput = /<input[^>]+type\s*=\s*["']password["']/i.test(text);
          const isSpaShell = /<div\s+id=["'](?:root|app)["']>\s*<\/div>/i.test(text);
          if (!redirectedAway && !hasLoginInput && !isSpaShell && probe.matchBody.test(text)) {
            isVulnerable = true;
          } else if (hasLoginInput || redirectedAway) {
            note = 'Aman — Mengarahkan atau menampilkan halaman login terlebih dahulu.';
          } else if (isSpaShell) {
            note = 'SPA Frontend — Proteksi halaman ditangani di sisi React/Vue + API token (uji lebih dalam lewat Bot Login).';
          }
        } else if (probe.matchBody.test(text)) {
          isVulnerable = true;
        } else if (probe.isStorageRoute && /invalid source image|image|file not found/i.test(text)) {
          statusTag = 'review';
          note =
            'Route handler /storage aktif (bukan directory listing), namun pastikan di kodingan backend tidak rentan Path Traversal (../) & file privat wajib pakai Signed URL.';
        }
      }

      if (isVulnerable) {
        statusTag = 'vulnerable';
        note = probe.isPublicLoginPanel
          ? `PANEL LOGIN TERBUKA KE INTERNET (HTTP 200)! Meski masih meminta username & password, pintu panel database ini rawan dibombardir bot brute-force dari seluruh dunia. ${probe.remediation}`
          : `BOCOR LANGSUNG TANPA LOGIN (HTTP 200)! Konten di URL ini dapat diakses langsung tanpa autentikasi. ${probe.remediation}`;
        findings.push(
          createFinding({
            category: 'exposed_paths',
            title: probe.title,
            severity: probe.severity,
            owaspKey: probe.owaspKey,
            urlAffected: probeUrl,
            evidenceSummary: probe.isPublicLoginPanel
              ? `Halaman login panel sensitif ${probe.path} dapat diakses bebas dari internet publik (HTTP 200).`
              : `Path sensitif ${probe.path} merespons HTTP 200 tanpa login dan mengandung pola konten sensitif.`,
            remediation: probe.remediation,
            configSnippet: probe.configSnippet || null,
          })
        );
      }

      accessAudit.push({
        path: probe.path,
        url: probeUrl,
        group: probe.group || 'Lainnya',
        label: probe.label || probe.path,
        httpStatus,
        status: statusTag,
        severity: probe.severity,
        note,
        aiFixPrompt:
          statusTag === 'vulnerable' || statusTag === 'review'
            ? buildDoorAiFixPrompt({ probe, probeUrl, httpStatus, statusTag, note })
            : null,
      });
    } catch {
      accessAudit.push({
        path: probe.path,
        url: probeUrl,
        group: probe.group || 'Lainnya',
        label: probe.label || probe.path,
        httpStatus: 0,
        status: 'protected',
        severity: probe.severity,
        note: 'Aman — Koneksi ditolak atau tidak merespons publik.',
        aiFixPrompt: null,
      });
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

  // C. Cek Broken Internal Links (maks 5 link pada Quick, 15 link pada Deep)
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
    accessAudit,
    discoveredInternalLinks: Array.from(new Set([...internalLinks, ...sitemapLinks])),
  };
}
