/**
 * BugScoutWeb — Finding Knowledge Enricher
 * Memperkaya setiap temuan keamanan dengan struktur penjelasan yang sangat jelas:
 * 1. where_error   : Kesalahannya di mana (komponen/header/cookie/file/DOM)
 * 2. impact_detail : Akibat / dampak nyata jika celah ini dibiarkan
 * 3. solution_steps: Langkah perbaikan konkret (step-by-step Bahasa Indonesia)
 * 4. risk_score    : Persentase tingkat urgensi (0-100)
 */

const RISK_SCORE_MAP = {
  critical: 95,
  high: 78,
  medium: 52,
  low: 25,
};

const ENRICHMENT_PATTERNS = [
  {
    match: /content-security-policy|csp/i,
    where: 'HTTP Response Header (Konfigurasi Web Server / Nginx / Apache / Cloudflare / Middleware Aplikasi)',
    impact:
      'Tanpa Content-Security-Policy (CSP), browser mengizinkan skrip dari sumber mana pun dieksekusi. Jika suatu saat ada celah Cross-Site Scripting (XSS), penyerang dapat mencuri sesi login admin/pengguna, memodifikasi tampilan website, atau menyuntikkan skrip pencuri data.',
    steps: [
      'Buka konfigurasi web server (Nginx virtual host, file .htaccess di cPanel/Apache, atau Cloudflare Transform Rules).',
      'Tambahkan header Content-Security-Policy mulai dari kebijakan dasar (`default-src \'self\'`) lalu izinkan domain CDN/font yang memang dipakai website Anda.',
      'Uji ulang halaman di browser (buka DevTools → Console) untuk memastikan tidak ada aset resmi yang terblokir, lalu scan ulang di BugScoutWeb.',
    ],
  },
  {
    match: /strict-transport-security|hsts/i,
    where: 'HTTP Response Header HTTPS (Nginx / Apache / Cloudflare SSL Edge Certificates)',
    impact:
      'Pengguna yang mengetik alamat tanpa https:// atau berada di Wi-Fi publik rentan terhadap serangan SSL Stripping / Man-in-the-Middle (MitM) di mana lalu lintas diturunkan ke HTTP biasa untuk disadap.',
    steps: [
      'Pastikan seluruh halaman dan subdomain website sudah berjalan penuh di HTTPS.',
      'Jika memakai Cloudflare: masuk menu SSL/TLS → Edge Certificates → aktifkan HSTS (Max Age minimal 6–12 bulan).',
      'Atau tambahkan header `Strict-Transport-Security` pada konfigurasi Nginx / `.htaccess` sesuai potongan kode di bawah.',
    ],
  },
  {
    match: /x-frame-options|clickjacking/i,
    where: 'HTTP Response Header (Proteksi Iframe / Clickjacking)',
    impact:
      'Website Anda dapat disematkan diam-diam di dalam `<iframe>` situs penipuan (Clickjacking). Penyerang bisa memancing pengguna mengklik tombol penting (seperti transfer, hapus akun, atau ubah pengaturan) tanpa sadar.',
    steps: [
      'Tambahkan header `X-Frame-Options: SAMEORIGIN` (atau `DENY` jika website tidak pernah dipakai di dalam iframe).',
      'Untuk perlindungan modern, sertakan juga direktif `frame-ancestors \'self\'` di dalam header Content-Security-Policy.',
    ],
  },
  {
    match: /x-content-type-options|nosniff/i,
    where: 'HTTP Response Header (Proteksi MIME-Type Sniffing)',
    impact:
      'Browser lama dapat menebak (MIME-sniffing) file gambar/teks yang diunggah pengguna lalu mengeksekusinya sebagai file JavaScript berbahaya, membuka celah XSS terselubung.',
    steps: [
      'Tambahkan header `X-Content-Type-Options: nosniff` di Nginx, Apache `.htaccess`, atau middleware Express/Laravel.',
      'Reload web server dan pastikan header muncul di respons HTTP.',
    ],
  },
  {
    match: /referrer-policy/i,
    where: 'HTTP Response Header (Privasi Referer URL)',
    impact:
      'Ketika pengguna mengklik link eksternal dari website Anda, browser bisa membocorkan alamat halaman internal beserta parameter sensitif (misal token reset atau ID internal) ke server pihak ketiga.',
    steps: [
      'Tambahkan header `Referrer-Policy: strict-origin-when-cross-origin` pada web server atau middleware aplikasi.',
    ],
  },
  {
    match: /x-powered-by|server mengekspos|nomor versi web server/i,
    where: 'HTTP Response Header Server / PHP / Express (Information Disclosure)',
    impact:
      'Menampilkan versi persis PHP, Nginx, Apache, atau Express mempermudah penyerang otomatis mencari eksploit CVE spesifik yang cocok dengan versi server Anda.',
    steps: [
      'Untuk PHP: ubah `expose_php = Off` di `php.ini` atau hapus header di `.htaccess` (`Header always unset X-Powered-By`).',
      'Untuk Nginx: tambahkan `server_tokens off;` di blok `http { ... }`.',
      'Untuk Express.js: tambahkan `app.disable(\'x-powered-by\')` atau aktifkan middleware `helmet()`.',
    ],
  },
  {
    match: /cors|arbitrary origin|access-control-allow-origin/i,
    where: 'Konfigurasi CORS Backend / API / Web Server (Access-Control-Allow-Origin)',
    impact:
      'Konfigurasi CORS terlalu longgar (wildcard `*` atau memantulkan Origin sembarang bersamaan dengan Access-Control-Allow-Credentials: true) memungkinkan website asing membaca data sensitif API pengguna yang sedang login di browsernya.',
    steps: [
      'Ganti refleksi Origin otomatis / wildcard `*` dengan daftar whitelist domain resmi frontend Anda saja.',
      'Kembalikan `false` (tolak) untuk Origin di luar whitelist agar header `Access-Control-Allow-Origin` tidak pernah dipantulkan ke situs asing.',
    ],
  },
  {
    match: /cookie|xsrf-token|session/i,
    where: 'Konfigurasi Session Cookie Aplikasi (Backend / Laravel config/session.php / Express cookie options)',
    impact:
      'Cookie sesi tanpa flag `Secure` bisa terkirim lewat jaringan tidak terenkripsi; tanpa `HttpOnly` dapat dicuri lewat JavaScript (`document.cookie`) saat terjadi XSS; tanpa `SameSite` rentan terhadap serangan Cross-Site Request Forgery (CSRF).',
    steps: [
      'Di Laravel: buka `.env` lalu atur `SESSION_SECURE_COOKIE=true`, dan di `config/session.php` pastikan `http_only => true` serta `same_site => \'lax\'`.',
      'Di Express.js/Node.js: atur opsi cookie `{ httpOnly: true, secure: true, sameSite: \'lax\' }`.',
      'Setelah mengubah konfigurasi, jalankan clear cache (`php artisan config:clear`) dan login ulang untuk memverifikasi atribut cookie baru.',
    ],
  },
  {
    match: /spf|dmarc|email spoofing/i,
    where: 'Pengaturan DNS Domain (Panel DNS Cloudflare / Registrar Domain)',
    impact:
      'Tanpa SPF dan DMARC, penipu dapat mengirim email palsu (phishing) yang tampak 100% berasal dari alamat email resmi domain Anda, merusak reputasi domain dan menipu pelanggan/staf.',
    steps: [
      'Buka panel DNS domain Anda (misal Cloudflare → menu DNS → Records).',
      'Tambahkan TXT record SPF pada host `@` (contoh: `v=spf1 include:_spf.google.com ~all` atau `v=spf1 -all` jika domain tidak dipakai kirim email).',
      'Tambahkan TXT record DMARC pada host `_dmarc` (contoh: `v=DMARC1; p=quarantine; pct=100`).',
    ],
  },
  {
    match: /ssl|tls|https|sertifikat|mixed content/i,
    where: 'Konfigurasi Sertifikat SSL/TLS Server / Cloudflare / URL Aset HTML',
    impact:
      'Koneksi tidak terenkripsi atau sertifikat kedaluwarsa membuat password dan data pengguna dapat disadap di jaringan, serta menyebabkan browser memblokir website dengan layar peringatan merah "Your connection is not private".',
    steps: [
      'Pastikan sertifikat SSL aktif dan auto-renewal berjalan (Let\'s Encrypt / Cloudflare SSL Full Strict).',
      'Nonaktifkan protokol usang TLS 1.0 dan TLS 1.1; aktifkan hanya TLS 1.2 dan TLS 1.3.',
      'Ubah semua link aset `http://` di dalam kode HTML/Blade/React menjadi `https://`.',
    ],
  },
  {
    match: /\.env|\.git|phpinfo|backup\.sql|wp-config|directory listing/i,
    where: 'Akses File Publik Web Server / Direktori Root Hosting (public_html / Nginx location)',
    impact:
      'SANGAT BERBAHAYA: File konfigurasi sensitif yang terbuka publik langsung membocorkan password database, API key, JWT secret, hingga source code aplikasi, memungkinkan pengambilalihan server secara penuh.',
    steps: [
      'SEGERA blokir akses publik ke dotfiles (`/.env`, `/.git`) di konfigurasi Nginx atau `.htaccess`, dan hapus file debug/backup (`phpinfo.php`, `backup.sql`) dari folder publik.',
      'SEGERA ganti/rotasi seluruh password database, APP_KEY, JWT_SECRET, dan API key yang pernah ada di file tersebut.',
    ],
  },
  {
    match: /library javascript usang|jquery|lodash|bootstrap|angular|moment|sri|subresource integrity/i,
    where: 'Aset Frontend / Tag <script> HTML / package.json',
    impact:
      'Library JavaScript usang memiliki celah keamanan publik (CVE) seperti XSS dan Prototype Pollution yang mudah diserang secara otomatis. Skrip CDN tanpa SRI juga berisiko jika server CDN pihak ketiga disusupi.',
    steps: [
      'Perbarui versi library JavaScript terkait ke versi stabil terbaru melalui `npm update` atau ganti link CDN ke versi terbaru.',
      'Tambahkan atribut `integrity="sha384-..."` dan `crossorigin="anonymous"` pada tag `<script>` eksternal.',
    ],
  },
  {
    match: /localstorage|sessionstorage|jwt token disimpan/i,
    where: 'Kode Frontend JavaScript (Penyimpanan Token di Browser Web Storage)',
    impact:
      'Data di `localStorage`/`sessionStorage` dapat dibaca oleh skrip JavaScript mana pun di halaman tersebut. Jika terjadi celah XSS sekecil apa pun, penyerang langsung bisa mencuri token login pengguna.',
    steps: [
      'Pindahkan penyimpanan token autentikasi dari `localStorage` ke cookie `HttpOnly + Secure + SameSite=Lax` yang diatur oleh server backend.',
      'Pastikan tidak ada password atau API key rahasia yang disimpan di sisi klien.',
    ],
  },
  {
    match: /cache-control|halaman terautentikasi.*cache/i,
    where: 'HTTP Response Header Halaman Internal (Setelah Login)',
    impact:
      'Jika halaman internal (dashboard/profil/data privat) tidak memakai header `Cache-Control: no-store`, browser atau proxy bersama dapat menyimpan salinan halaman dan menampilkannya kembali saat tombol Back ditekan setelah logout.',
    steps: [
      'Tambahkan header `Cache-Control: no-store, no-cache, must-revalidate, private` pada middleware route yang memerlukan autentikasi/login.',
    ],
  },
  {
    match: /csrf/i,
    where: 'Elemen <form method="POST"> pada Halaman HTML / Template Frontend',
    impact:
      'Form POST tanpa token CSRF memungkinkan situs berbahaya memicu aksi perubahan data atas nama pengguna yang sedang login di browsernya.',
    steps: [
      'Sisipkan token CSRF di dalam setiap form POST (misal `@csrf` di Laravel Blade, atau header `X-CSRF-Token` pada API).',
      'Aktifkan middleware verifikasi CSRF di sisi backend.',
    ],
  },
  {
    match: /permissions-policy|cross-origin-opener-policy|coop/i,
    where: 'HTTP Response Header Browser Isolation & Izin Perangkat (Nginx / Apache / Middleware)',
    impact:
      'Tanpa Permissions-Policy dan Cross-Origin-Opener-Policy, skrip pihak ketiga atau iframe berpotensi mengakses fitur sensitif browser (kamera, mikrofon, lokasi) atau mengeksploitasi isolasi konteks tab.',
    steps: [
      'Tambahkan header `Permissions-Policy: camera=(), microphone=(), geolocation=()` (sesuaikan jika website memang butuh kamera).',
      'Tambahkan header `Cross-Origin-Opener-Policy: same-origin` pada web server atau middleware keamanan.',
    ],
  },
  {
    match: /kebocoran kunci|api key|secret|private key|telegram bot token|hardcoded/i,
    where: 'Kode Sumber Frontend / Bundle JavaScript Publik / HTML Halaman',
    impact:
      'KRITIS: Kunci API atau token rahasia yang tertanam di kode frontend dapat langsung dicuri siapa saja lewat Inspect Element / View Source, lalu disalahgunakan untuk mengakses database, menguras kuota/billing, atau membajak layanan Anda.',
    steps: [
      'SEGERA cabut (revoke) dan buat ulang kunci rahasia yang bocor di dashboard penyedia layanan.',
      'Pindahkan seluruh pemanggilan API yang memakai secret key ke sisi server/backend (.env) dan buat endpoint proxy internal.',
      'Build ulang frontend dan lakukan Scan Ulang untuk memastikan secret sudah bersih.',
    ],
  },
  {
    match: /open redirect/i,
    where: 'Parameter Query URL Redirect (?redirect= / ?next= / ?return_url=)',
    impact:
      'Penyerang dapat memanfaatkan domain resmi Anda untuk membuat link jebakan phishing yang secara otomatis mengarahkan korban ke situs palsu.',
    steps: [
      'Validasi URL tujuan redirect di sisi backend agar hanya mengizinkan path internal yang dimulai satu tanda `/` (bukan `//` atau `http://`).',
    ],
  },
  {
    match: /http trace|metode http berbahaya/i,
    where: 'Konfigurasi Web Server (Apache / Nginx / Reverse Proxy)',
    impact:
      'Metode HTTP TRACE dapat memantulkan header sensitif (termasuk cookie/Authorization) kembali ke klien dan dimanfaatkan pada serangan Cross-Site Tracing (XST).',
    steps: [
      'Nonaktifkan metode TRACE di Apache (`TraceEnable off`) atau blokir di Nginx (`if ($request_method = TRACE) { return 405; }`).',
    ],
  },
  {
    match: /bug teks ui|overflow|tampilan mobile|responsif|halaman kosong|blank screen/i,
    where: 'Tampilan UI / Komponen Halaman Frontend (Terdeteksi Visual oleh Bot Playwright v4)',
    impact:
      'Bug tampilan (teks error/NaN/undefined, layout meluber ke kanan di desktop/HP, atau layar kosong) langsung merusak fungsi fitur bagi pengguna dan sering menandakan error logic frontend/API.',
    steps: [
      'Buka tab "Screenshot Bot" lalu aktifkan filter "Hanya Yang Ada Bug" untuk melihat kotak sorotan merah langsung di elemen yang rusak.',
      'Periksa pesan Console/API Error pada kartu screenshot tersebut, lalu perbaiki komponen UI/CSS atau handler API terkait.',
    ],
  },
  {
    match: /console|resource|gambar rusak|broken|stack trace|debug|tabnabbing|waktu muat/i,
    where: 'Halaman Internal & Aset Runtime Browser (Terdeteksi oleh Bot Playwright)',
    impact:
      'Error JavaScript, gambar rusak, atau kebocoran pesan error internal mengganggu pengalaman pengguna, dapat membocorkan struktur server/database, serta berpotensi memutus validasi keamanan di sisi klien.',
    steps: [
      'Buka tab "Screenshot Bot" untuk melihat lokasi persis yang ditandai kotak merah pada tangkapan layar halaman.',
      'Periksa detail pesan error Console / HTTP 4xx-5xx pada Lightbox screenshot, lalu perbaiki file frontend/backend terkait.',
      'Untuk produksi, matikan mode debug (`APP_DEBUG=false`) agar pesan error teknis tidak tampil ke pengguna.',
    ],
  },
];

export function enrichFindingExplanation(finding) {
  const haystack = `${finding.title || ''} ${finding.category || ''} ${finding.evidence_summary || ''}`;
  const matched = ENRICHMENT_PATTERNS.find((p) => p.match.test(haystack));

  const whereError =
    matched?.where ||
    `Endpoint / Konfigurasi pada ${finding.url_affected || 'target website'} (Kategori: ${finding.category})`;

  const impactDetail =
    matched?.impact ||
    `Temuan berisiko ${String(finding.severity || 'medium').toUpperCase()} (${
      finding.owasp_category || 'OWASP'
    }) ini melemahkan lapisan pertahanan website dan berpotensi dimanfaatkan untuk kebocoran informasi atau gangguan layanan jika dibiarkan.`;

  const solutionSteps = matched?.steps || [
    finding.remediation || 'Terapkan pengerasan konfigurasi sesuai standar OWASP Top 10.',
    'Lakukan pengujian ulang (Scan Ulang) di BugScoutWeb untuk memverifikasi celah sudah berstatus Diperbaiki.',
  ];

  return {
    ...finding,
    where_error: whereError,
    impact_detail: impactDetail,
    solution_steps: solutionSteps,
    risk_score: RISK_SCORE_MAP[finding.severity] ?? 35,
  };
}
