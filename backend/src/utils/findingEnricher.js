/**
 * BugScoutWeb — Finding Knowledge Enricher v5.3
 * Memperkaya setiap temuan keamanan dengan penjelasan bahasa Indonesia yang lugas & mudah dipahami:
 * 1. where_error   : Kesalahannya di mana (komponen/header/cookie/file/DOM)
 * 2. impact_detail : Akibat nyata jika dibiarkan — menjelaskan tegas apakah BISA DIBOBOL LANGSUNG atau tidak,
 *                    beserta contoh skenario serangan hacker yang mudah dipahami.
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
    match: /source map|\.js\.map/i,
    where: 'Tab DevTools "Sources" — File Build Frontend Produksi (*.js.map)',
    impact:
      'BERISIKO KEBOCORAN KODINGAN ASLI FRONTEND: Siapa saja cukup buka Inspect → Sources di browser untuk melihat dan mengunduh 100% kode sumber asli React/Vue/Next.js Anda lengkap dengan nama variabel, rute API internal, dan logika bisnis frontend, sehingga jauh lebih mudah bagi hacker mencari titik lemah API backend.',
    steps: [
      'Matikan pembuatan source map pada build produksi (`vite.config.js`: `build: { sourcemap: false }`).',
      'Hapus semua file `*.js.map` yang terlanjur berada di folder `dist/` atau `public/build/` di server.',
    ],
  },
  {
    match: /broken access control|diakses tanpa login|endpoint api sensitif.*tanpa login/i,
    where: 'Middleware Autentikasi Route / API Backend (Broken Access Control)',
    impact:
      'SANGAT KRITIS — BISA LANGSUNG DIBOBOL TANPA LOGIN! Orang asing atau hacker tidak perlu username & password sama sekali untuk membuka halaman privat atau menyedot data sensitif dari API Anda. Cukup ketik URL-nya langsung di browser atau curl, seluruh data langsung terbuka!',
    steps: [
      'Pasang middleware autentikasi wajib (`auth:sanctum` di Laravel atau `requireAuth` JWT di Express) pada seluruh route privat/admin & API sensitif.',
      'Pastikan jika belum login, server mengembalikan HTTP `401 Unauthorized` (untuk API) atau redirect langsung ke halaman `/login` (untuk halaman web).',
    ],
  },
  {
    match: /field sensitif.*json|kebocoran hash password/i,
    where: 'Respons JSON API Backend / Serialisasi Model Database',
    impact:
      'SANGAT KRITIS — BISA DIPAKAI MEMBOBOL AKUN! Data rahasia seperti `password_hash`, `secret`, `token`, atau `stack` ikut terkirim di tab Network/Inspect browser. Hacker tinggal klik kanan → Inspect → Network untuk menyalin hash password atau token rahasia dari respons API.',
    steps: [
      'Di Laravel Model: tambahkan kolom sensitif ke properti `protected $hidden = [\'password\', \'remember_token\'];`.',
      'Di Node.js/SQL: pilih kolom secara eksplisit (`SELECT id, name, email, role FROM users`) dan hapus properti rahasia sebelum `res.json(...)`.',
    ],
  },
  {
    match: /telescope|_ignition|phpmyadmin|xmlrpc|wp-json\/wp\/v2\/users/i,
    where: 'Panel Debug / Endpoint Bawaan Framework yang Terbuka Publik',
    impact:
      'BERISIKO TINGGI PENGAMBILALIHAN SERVER / AKUN: Panel debug (Telescope/Ignition) atau phpMyAdmin yang terbuka publik memudahkan hacker membaca log permintaan (termasuk token & password), memanen daftar username admin WordPress, atau melancarkan serangan brute-force otomatis.',
    steps: [
      'Nonaktifkan mode debug di produksi (`APP_DEBUG=false`, `TELESCOPE_ENABLED=false`) dan blokir `/xmlrpc.php` serta `/phpmyadmin` di Nginx/Cloudflare.',
      'Lindungi panel admin/database hanya lewat VPN, SSH Tunnel, atau Cloudflare Access.',
    ],
  },
  {
    match: /api lambat/i,
    where: 'Endpoint API Backend (Kinerja Query Database / Respons Jaringan)',
    impact:
      'GANGGUAN PERFORMA & RISIKO TIMEOUT: Bukan celah bobol langsung, tetapi endpoint API yang lambat (>2,5 detik) membuat website terasa berat bagi pengguna dan rentan kena serangan habis resource (Application-Level DoS) jika dipanggil berulang kali.',
    steps: [
      'Periksa query SQL di endpoint tersebut (tambahkan INDEX database, hindari N+1 query, dan terapkan pagination / caching).',
    ],
  },
  {
    match: /xsrf-token|csrf-token/i,
    where: 'Pengaturan Cookie Anti-CSRF Aplikasi (Laravel config/session.php / Middleware Framework)',
    impact:
      'TIDAK langsung bisa membobol server sendirian. Khusus cookie XSRF-TOKEN (Laravel/Axios), tidak memakai HttpOnly memang WAJAR karena JavaScript frontend wajib membacanya untuk proteksi form. Namun jika tanpa atribut `Secure` atau `SameSite`, token anti-CSRF bisa disadap di jaringan Wi-Fi tidak aman atau dilemahkan saat serangan CSRF.',
    steps: [
      'Catatan penting Laravel: JANGAN paksa `HttpOnly` pada cookie `XSRF-TOKEN` karena akan memutus request Axios/AJAX. Fokuskan `HttpOnly=true` pada cookie sesi utama seperti `laravel_session`.',
      'Pastikan di `.env` Laravel sudah diatur `SESSION_SECURE_COOKIE=true` dan di `config/session.php` diatur `same_site => \'lax\'`.',
      'Jalankan `php artisan config:clear` lalu Scan Ulang di BugScoutWeb.',
    ],
  },
  {
    match: /atribut keamanan cookie|cookie\s+['"`]|set-cookie/i,
    where: 'Konfigurasi Session Cookie Aplikasi (Backend / Laravel config/session.php / Express / PHP)',
    impact:
      'BERISIKO PEMBAJAKAN AKUN (Session Hijacking): Hacker TIDAK langsung bisa merusak server dari sini saja, TETAPI jika ada celah XSS atau korban memakai Wi-Fi publik, hacker bisa mencuri cookie login admin/user lalu MASUK KE AKUN TANPA PERLU PASSWORD. Jika tanpa `SameSite`, hacker juga bisa memancing korban tanpa sadar melakukan aksi (ubah password/hapus data) lewat link jebakan (CSRF).',
    steps: [
      'Di Laravel: buka `.env` lalu atur `SESSION_SECURE_COOKIE=true`, dan di `config/session.php` pastikan `http_only => true` serta `same_site => \'lax\'`.',
      'Di Express.js/Node.js: atur opsi cookie `{ httpOnly: true, secure: true, sameSite: \'lax\' }`.',
      'Setelah mengubah konfigurasi, jalankan clear cache (`php artisan config:clear`) dan login ulang untuk memverifikasi atribut cookie baru.',
    ],
  },
  {
    match: /arbitrary origin|access-control-allow-origin|konfigurasi cors/i,
    where: 'Konfigurasi CORS Backend / API / Web Server (Access-Control-Allow-Origin)',
    impact:
      'BISA DIBOBOL DATA AKUNNYA (Pencurian Data API): Jika CORS memantulkan domain sembarang bersamaan dengan `Allow-Credentials: true`, hacker cukup membuat 1 website jebakan lalu mengirim link-nya ke admin/user yang sedang login. Begitu link dibuka, website hacker diam-diam menyedot seluruh data privat API (profil, transaksi, bahkan data admin) menggunakan sesi login korban!',
    steps: [
      'Ganti refleksi Origin otomatis / wildcard `*` dengan daftar whitelist domain resmi frontend Anda saja.',
      'Kembalikan `false` (tolak) untuk Origin di luar whitelist agar header `Access-Control-Allow-Origin` tidak pernah dipantulkan ke situs asing.',
    ],
  },
  {
    match: /content-security-policy|\bcsp\b/i,
    where: 'HTTP Response Header (Konfigurasi Web Server / Nginx / Apache / Cloudflare / Middleware Aplikasi)',
    impact:
      'TIDAK langsung bisa dibobol sendirian, TETAPI ibarat rumah tanpa pintu lapis kedua. Jika suatu saat ada celah sisipan script (XSS) di salah satu input/halaman website Anda, tanpa CSP browser akan bebas menjalankan script jahat hacker untuk mencuri sesi login admin, mengubah tampilan (deface), atau memasang script pencuri password.',
    steps: [
      'Buka konfigurasi web server (Nginx virtual host, file .htaccess di cPanel/Apache, atau Cloudflare Transform Rules).',
      'Tambahkan header Content-Security-Policy mulai dari kebijakan dasar (`default-src \'self\'`) lalu izinkan domain CDN/font yang memang dipakai website Anda.',
      'Uji ulang halaman di browser (buka DevTools → Console) untuk memastikan tidak ada aset resmi yang terblokir, lalu scan ulang di BugScoutWeb.',
    ],
  },
  {
    match: /strict-transport-security|\bhsts\b/i,
    where: 'HTTP Response Header HTTPS (Nginx / Apache / Cloudflare SSL Edge Certificates)',
    impact:
      'TIDAK langsung membobol server, TETAPI membuka celah penyadapan di Wi-Fi publik (Man-in-the-Middle). Saat pengguna mengetik alamat web tanpa `https://`, hacker di jaringan Wi-Fi yang sama bisa mencegat koneksi sebelum sempat dialihkan ke HTTPS, lalu mengintip password atau cookie login yang dikirim pengguna.',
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
      'TIDAK membobol database langsung, TETAPI akun pengguna bisa dijebak (Clickjacking). Hacker dapat menempelkan website Anda secara transparan di dalam situs palsu (misal web undian/hadiah). Saat korban mengklik tombol "Klaim Hadiah", sebenarnya mereka tanpa sadar mengklik tombol penting di website Anda (misal hapus data, ubah email, atau setujui transaksi).',
    steps: [
      'Tambahkan header `X-Frame-Options: SAMEORIGIN` (atau `DENY` jika website tidak pernah dipakai di dalam iframe).',
      'Untuk perlindungan modern, sertakan juga direktif `frame-ancestors \'self\'` di dalam header Content-Security-Policy.',
    ],
  },
  {
    match: /x-content-type-options|nosniff/i,
    where: 'HTTP Response Header (Proteksi MIME-Type Sniffing)',
    impact:
      'RISIKO MENENGAH (Penguatan Lapisan Browser): Tidak bisa langsung dipakai membobol jika tidak ada fitur upload file. Namun jika website punya fitur upload gambar/dokumen, hacker bisa mengunggah file yang menyamar sebagai gambar padahal isinya kode JavaScript jahat, lalu browser mengeksekusinya untuk mencuri sesi login (XSS).',
    steps: [
      'Tambahkan header `X-Content-Type-Options: nosniff` di Nginx, Apache `.htaccess`, atau middleware Express/Laravel.',
      'Reload web server dan pastikan header muncul di respons HTTP.',
    ],
  },
  {
    match: /referrer-policy/i,
    where: 'HTTP Response Header (Privasi Referer URL)',
    impact:
      'RISIKO RENDAH (Kebocoran Alamat Internal): Tidak langsung membobol website, namun saat pengguna mengklik link ke situs luar dari halaman internal Anda, browser bisa ikut mengirimkan alamat URL lengkap (termasuk token reset password atau ID rahasia di query URL) ke server pihak ketiga.',
    steps: [
      'Tambahkan header `Referrer-Policy: strict-origin-when-cross-origin` pada web server atau middleware aplikasi.',
    ],
  },
  {
    match: /x-powered-by|server mengekspos|nomor versi web server/i,
    where: 'HTTP Response Header Server / PHP / Express (Information Disclosure)',
    impact:
      'RISIKO RENDAH (Bocor Info Versi Server): Tidak langsung bisa dibobol, TETAPI memberi "peta gratis" bagi bot hacker. Dengan melihat versi persis PHP/Nginx/Apache/Express, bot otomatis tinggal mencocokkan dengan daftar bug/CVE khusus versi tersebut untuk melancarkan serangan yang tepat sasaran.',
    steps: [
      'Untuk PHP: ubah `expose_php = Off` di `php.ini` atau hapus header di `.htaccess` (`Header always unset X-Powered-By`).',
      'Untuk Nginx: tambahkan `server_tokens off;` di blok `http { ... }`.',
      'Untuk Express.js: tambahkan `app.disable(\'x-powered-by\')` atau aktifkan middleware `helmet()`.',
    ],
  },
  {
    match: /spf|dmarc|email spoofing/i,
    where: 'Pengaturan DNS Domain (Panel DNS Cloudflare / Registrar Domain)',
    impact:
      'TIDAK membobol server website, TETAPI domain Anda bisa dipakai menipu orang lain (Email Spoofing/Phishing). Penipu dapat mengirim email palsu mengatasnamakan `admin@domain-anda.com` ke pelanggan atau staf tanpa perlu masuk ke server Anda, sehingga reputasi domain rusak dan berisiko masuk blacklist spam.',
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
      'BERISIKO PENYADAPAN DATA & LOGIN: Jika koneksi tidak terenkripsi penuh (HTTP / sertifikat kedaluwarsa / TLS lawas), username, password, dan data formulir yang dikirim pengguna bisa disadap mentah-mentah di jaringan Wi-Fi publik. Selain itu browser akan menampilkan peringatan merah "Not Secure" yang membuat pengunjung kabur.',
    steps: [
      'Pastikan sertifikat SSL aktif dan auto-renewal berjalan (Let\'s Encrypt / Cloudflare SSL Full Strict).',
      'Nonaktifkan protokol usang TLS 1.0 dan TLS 1.1; aktifkan hanya TLS 1.2 dan TLS 1.3.',
      'Ubah semua link aset `http://` di dalam kode HTML/Blade/React menjadi `https://`.',
    ],
  },
  {
    match: /\.env|\.git|phpinfo|backup\.sql|wp-config|directory listing|laravel\.log/i,
    where: 'Akses File Publik Web Server / Direktori Root Hosting (public_html / Nginx location)',
    impact:
      'SANGAT KRITIS — BISA LANGSUNG DIBOBOL TOTAL! File rahasia yang bisa diunduh publik seperti `.env`, `.git`, `backup.sql`, atau `laravel.log` langsung membocorkan password database, kunci enkripsi APP_KEY, token API, bahkan seluruh isi kodingan & database. Hacker bisa langsung masuk menguras database dan mengambil alih penuh server dalam hitungan menit!',
    steps: [
      'SEGERA blokir akses publik ke dotfiles (`/.env`, `/.git`) di konfigurasi Nginx atau `.htaccess`, dan hapus file debug/backup (`phpinfo.php`, `backup.sql`, log terbuka) dari folder publik.',
      'SEGERA ganti/rotasi seluruh password database, APP_KEY, JWT_SECRET, dan API key yang pernah tertulis di file tersebut.',
    ],
  },
  {
    match: /library javascript usang|jquery|lodash|bootstrap|angular|moment|sri|subresource integrity/i,
    where: 'Aset Frontend / Tag <script> HTML / package.json',
    impact:
      'BERISIKO PENYUSUPAN SCRIPT (XSS / Supply-Chain): Library JavaScript versi lama memiliki celah keamanan yang sudah diketahui publik (CVE) sehingga mudah dieksploitasi bot hacker untuk menyuntikkan script pencuri sesi login. Tanpa atribut `integrity` (SRI), jika server CDN pihak ketiga diretas, website Anda otomatis ikut mengeksekusi malware.',
    steps: [
      'Perbarui versi library JavaScript terkait ke versi stabil terbaru melalui `npm update` atau ganti link CDN ke versi terbaru.',
      'Tambahkan atribut `integrity="sha384-..."` dan `crossorigin="anonymous"` pada tag `<script>` eksternal.',
    ],
  },
  {
    match: /localstorage|sessionstorage|jwt token disimpan/i,
    where: 'Kode Frontend JavaScript (Penyimpanan Token di Browser Web Storage)',
    impact:
      'BERISIKO PEMBAJAKAN AKUN JIKA ADA XSS: Token login yang disimpan di `localStorage` bisa langsung dibaca oleh baris JavaScript apa pun di halaman. Jika suatu saat ada celah XSS sekecil apa pun, hacker tinggal mencuri token tersebut lalu masuk ke akun admin/pengguna seolah-olah pemilik aslinya.',
    steps: [
      'Pindahkan penyimpanan token autentikasi dari `localStorage` ke cookie `HttpOnly + Secure + SameSite=Lax` yang diatur oleh server backend.',
      'Pastikan tidak ada password atau API key rahasia yang disimpan di sisi klien.',
    ],
  },
  {
    match: /cache-control|halaman terautentikasi.*cache/i,
    where: 'HTTP Response Header Halaman Internal (Setelah Login)',
    impact:
      'RISIKO KEBOCORAN DATA DI PERANGKAT BERSAMA: Tidak membobol server dari jarak jauh, tetapi jika pengguna login dari komputer kantor/warnet/pinjaman lalu logout, orang berikutnya yang menekan tombol Back di browser masih bisa melihat tampilan halaman privat terakhir yang tersimpan di cache browser.',
    steps: [
      'Tambahkan header `Cache-Control: no-store, no-cache, must-revalidate, private` pada middleware route yang memerlukan autentikasi/login.',
    ],
  },
  {
    match: /\bcsrf\b/i,
    where: 'Elemen <form method="POST"> pada Halaman HTML / Template Frontend',
    impact:
      'BISA DIPAKAI MEMBAJAK AKSI PENGGUNA (CSRF): Tanpa token CSRF, hacker bisa membuat situs jebakan yang secara otomatis mengirim form POST ke website Anda saat korban masih dalam keadaan login. Akibatnya hacker bisa diam-diam mengubah password, menambah user admin palsu, atau menghapus data atas nama korban.',
    steps: [
      'Sisipkan token CSRF di dalam setiap form POST (misal `@csrf` di Laravel Blade, atau header `X-CSRF-Token` pada API).',
      'Aktifkan middleware verifikasi CSRF di sisi backend.',
    ],
  },
  {
    match: /permissions-policy|cross-origin-opener-policy|coop/i,
    where: 'HTTP Response Header Browser Isolation & Izin Perangkat (Nginx / Apache / Middleware)',
    impact:
      'RISIKO RENDAH–MENENGAH (Isolasi Browser): Tidak bisa langsung dipakai membobol server, tetapi tanpa header ini skrip pihak ketiga atau popup/iframe berisiko menyalahgunakan izin fitur browser (kamera/mikrofon/lokasi) atau mengintip referensi window tab utama.',
    steps: [
      'Tambahkan header `Permissions-Policy: camera=(), microphone=(), geolocation=()` (sesuaikan jika website memang butuh kamera).',
      'Tambahkan header `Cross-Origin-Opener-Policy: same-origin` pada web server atau middleware keamanan.',
    ],
  },
  {
    match: /kebocoran kunci|api key|secret|private key|telegram bot token|hardcoded/i,
    where: 'Kode Sumber Frontend / Bundle JavaScript Publik / HTML Halaman',
    impact:
      'SANGAT KRITIS — BISA LANGSUNG DIBOBOL & DIKURAS! Siapa pun cukup klik kanan → Inspect Element / View Source di browser untuk menyalin API key, token bot, atau password rahasia yang tertanam di kode frontend. Hacker bisa langsung mengakses layanan/database Anda, menguras saldo/kuota billing, atau membajak bot Telegram/cloud Anda.',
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
      'BERISIKO PHISHING MENGGUNAKAN DOMAIN RESMI ANDA: Tidak membobol server langsung, tetapi hacker dapat menyebar link jebakan yang diawali domain asli website Anda (sehingga korban percaya), lalu otomatis melempar korban ke halaman login palsu buatan hacker untuk mencuri username & password korban.',
    steps: [
      'Validasi URL tujuan redirect di sisi backend agar hanya mengizinkan path internal yang dimulai satu tanda `/` (bukan `//` atau `http://`).',
    ],
  },
  {
    match: /http trace|metode http berbahaya/i,
    where: 'Konfigurasi Web Server (Apache / Nginx / Reverse Proxy)',
    impact:
      'RISIKO MENENGAH (Cross-Site Tracing): Server memantulkan kembali seluruh header permintaan HTTP (termasuk cookie/token Authorization). Jika digabung dengan celah lain di sisi klien, teknik ini bisa dipakai memintas proteksi cookie tertentu untuk mencuri kredensial sesi.',
    steps: [
      'Nonaktifkan metode TRACE di Apache (`TraceEnable off`) atau blokir di Nginx (`if ($request_method = TRACE) { return 405; }`).',
    ],
  },
  {
    match: /bug teks ui|overflow|tampilan mobile|responsif|halaman kosong|blank screen/i,
    where: 'Tampilan UI / Komponen Halaman Frontend (Terdeteksi Visual oleh Bot Playwright v4)',
    impact:
      'GANGGUAN FUNGSI & PENGGUNA (Bug Aplikasi): Bukan celah peretasan langsung, TETAPI membuat fitur website rusak/tidak bisa dipakai pengguna (layar blank, teks `NaN`/`undefined`, tombol terpotong di HP) dan sering kali menandakan ada error API atau crash JavaScript di belakang layar.',
    steps: [
      'Buka tab "Screenshot Bot" lalu aktifkan filter "Hanya Yang Ada Bug" untuk melihat kotak sorotan merah langsung di elemen yang rusak.',
      'Periksa pesan Console/API Error pada kartu screenshot tersebut, lalu perbaiki komponen UI/CSS atau handler API terkait.',
    ],
  },
  {
    match: /console|resource|gambar rusak|broken|stack trace|debug|tabnabbing|waktu muat/i,
    where: 'Halaman Internal & Aset Runtime Browser (Terdeteksi oleh Bot Playwright)',
    impact:
      'GANGGUAN LAYANAN & KEBOCORAN INFO INTERNAL: Error JavaScript/API 500 dapat memutus alur bisnis atau validasi frontend. Khusus jika muncul Stack Trace / Debug Mode aktif, hacker bisa melihat lokasi file server, nama tabel database, hingga potongan kodingan backend Anda yang mempermudah serangan lanjutan.',
    steps: [
      'Buka tab "Screenshot Bot" untuk melihat lokasi persis yang ditandai kotak merah pada tangkapan layar halaman.',
      'Periksa detail pesan error Console / HTTP 4xx-5xx pada Lightbox screenshot, lalu perbaiki file frontend/backend terkait.',
      'Untuk produksi, matikan mode debug (`APP_DEBUG=false`) agar pesan error teknis tidak tampil ke pengguna.',
    ],
  },
];

export function enrichFindingExplanation(finding) {
  // Cocokkan dulu berdasarkan judul + bukti temuan agar kategori gabungan seperti 'cookie_cors' tidak salah tebak!
  const primaryHaystack = `${finding.title || ''} ${finding.evidence_summary || ''}`;
  const fallbackHaystack = `${primaryHaystack} ${finding.category || ''}`;
  const matched =
    ENRICHMENT_PATTERNS.find((p) => p.match.test(primaryHaystack)) ||
    ENRICHMENT_PATTERNS.find((p) => p.match.test(fallbackHaystack));

  const whereError =
    matched?.where ||
    `Endpoint / Konfigurasi pada ${finding.url_affected || 'target website'} (Kategori: ${finding.category})`;

  const impactDetail =
    matched?.impact ||
    `Temuan berisiko ${String(finding.severity || 'medium').toUpperCase()} (${
      finding.owasp_category || 'OWASP'
    }) ini melemahkan lapisan pertahanan website dan berpotensi dimanfaatkan hacker untuk kebocoran informasi, pembajakan sesi, atau gangguan layanan jika dibiarkan.`;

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
