import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ShieldCheck,
  ShieldAlert,
  BookOpen,
  Flame,
  Wrench,
  CheckCircle2,
  Copy,
  Check,
  ExternalLink,
  Search,
  ChevronDown,
  ChevronUp,
  DoorOpen,
  Code2,
  Globe,
  FileCode2,
  Sparkles,
  Radar,
  Download,
  Lock,
  CreditCard,
} from 'lucide-react';
import { api } from '../services/api.js';
import { useAuth } from '../context/AuthContext.jsx';
import GradeBadge from '../components/common/GradeBadge.jsx';
import { SeverityBadge } from '../components/common/SeverityBadge.jsx';

const PLAYBOOK_GUIDES = [
  {
    id: 'env_git_leak',
    category: 'Server & Akses',
    severity: 'critical',
    title: '1. File Rahasia Terbuka (/.env, /.git, /backup.sql, laravel.log)',
    whyDangerous:
      'Hacker tidak perlu membobol password apa pun jika file .env atau backup.sql bisa diunduh lewat browser. Isinya langsung membocorkan password database, APP_KEY, JWT secret, dan seluruh isi kodingan.',
    vulnerableCode: `# SALAH — Document root mengarah ke folder induk Laravel,\n# atau Nginx mengizinkan akses file berawalan titik (.env / .git):\nroot /var/www/proyek-saya;`,
    safeCode: `# BENAR (Nginx) — Arahkan root ke /public & blokir semua dotfiles:\nroot /var/www/proyek-saya/public;\n\nlocation ~ /\\.(?!well-known).* {\n    deny all;\n    return 404;\n}\nlocation ~* \\.(sql|bak|old|log)$ {\n    deny all;\n    return 404;\n}`,
    steps: [
      'Pastikan document root Nginx/Apache mengarah ke folder `/public`, BUKAN folder root proyek.',
      'Tambahkan aturan `deny all` untuk `.env`, `.git`, `.sql`, `.bak`, dan `/storage/logs/`.',
      'Jika file `.env` pernah terlanjur terbuka publik, WAJIB ganti semua password DB & API key yang pernah ada di dalamnya.',
    ],
    aiPrompt:
      'Tolong periksa konfigurasi web server (.htaccess / Nginx / Docker) dan folder publik proyek saya agar file sensitif seperti .env, .git, backup.sql, dan storage/logs/laravel.log ditolak 404/403 dari akses publik.',
  },
  {
    id: 'public_admin_phpmyadmin',
    category: 'Server & Akses',
    severity: 'high',
    title: '2. Panel Database (/phpmyadmin/) & Panel Admin Terbuka ke Internet',
    whyDangerous:
      'Meskipun masih meminta login, halaman phpMyAdmin yang terbuka bebas ke internet selalu dibombardir ribuan bot brute-force setiap hari untuk menebak username/password atau mengeksploitasi bug phpMyAdmin lama.',
    vulnerableCode: `# SALAH — phpMyAdmin bisa dibuka siapa saja di internet:\nhttps://domain-anda.com/phpmyadmin/  --> HTTP 200 (Terbuka ke semua IP)`,
    safeCode: `# BENAR (Nginx) — Izinkan hanya IP kantor/VPN atau pakai Cloudflare Zero Trust:\nlocation ^~ /phpmyadmin {\n    allow 192.168.1.0/24; # Ganti dengan IP VPN / lokal Anda\n    deny all;\n}\n# Atau matikan dari publik sama sekali dan akses lewat SSH Tunnel:\n# ssh -L 8081:127.0.0.1:8080 user@server-ip`,
    steps: [
      'Aktifkan Cloudflare Zero Trust (Access) dengan proteksi OTP Email khusus email Anda pada path `/phpmyadmin` atau `/admin`.',
      'Atau batasi akses `/phpmyadmin` hanya lewat jaringan lokal / VPN / SSH Tunnel, lalu hapus rute publiknya.',
      'Pastikan login admin memakai password kuat, rate-limit (kunci 5 menit setelah 3–5x gagal), atau MFA/biometrik.',
    ],
    aiPrompt:
      'Tolong amankan panel admin dan endpoint database (/phpmyadmin atau route admin) pada konfigurasi Nginx/Apache/Cloudflare saya agar tidak terbuka bebas ke internet publik dan terlindungi rate-limit brute-force.',
  },
  {
    id: 'storage_bac',
    category: 'Server & Akses',
    severity: 'critical',
    title: '3. Broken Access Control & Folder /storage/ Terbuka Tanpa Login',
    whyDangerous:
      'Jika endpoint API (/api/users, /api/admin) atau folder dokumen privat (/storage/documents/) tidak mengecek sesi login, siapa pun cukup mengetik URL-nya di browser untuk melihat seluruh data atau dokumen pengguna lain.',
    vulnerableCode: `// SALAH — Endpoint & file privat langsung dikirim tanpa cek login/signature:\nRoute::get('/api/users', fn() => User::all());\napp.use('/storage', express.static(storageDir));`,
    safeCode: `// BENAR (Laravel) — Wajibkan middleware auth + Signed URL berbatas waktu:\nRoute::middleware('auth:sanctum')->get('/api/users', [UserController::class, 'index']);\n$signedUrl = URL::temporarySignedRoute('file.private', now()->addMinutes(30), ['id' => $id]);\n\n// BENAR (Express) — Validasi tanda tangan HMAC sebelum sajikan /storage:\napp.use('/storage', verifyHmacSignatureMiddleware, express.static(storageDir));`,
    steps: [
      'Pasang middleware autentikasi wajib (`auth:sanctum` di Laravel atau `requireAuth` di Express) di seluruh route API dan halaman privat.',
      'Untuk file privat (invoice, dokumen KTP, screenshot internal), gunakan Signed URL dengan tanda tangan HMAC yang otomatis kedaluwarsa.',
      'Matikan directory listing (`autoindex off` di Nginx atau `Options -Indexes` di `.htaccess`).',
    ],
    aiPrompt:
      'Tolong audit semua route API privat (/api/*), route halaman admin/dashboard, dan route penyaji file (/storage atau /uploads) pada proyek saya agar wajib autentikasi login / Signed URL HMAC dan menolak akses tamu dengan HTTP 401/403.',
  },
  {
    id: 'sql_injection',
    category: 'Kodingan & API',
    severity: 'critical',
    owasp: 'A03:2021',
    title: '4. SQL Injection (Menggabungkan Input User Langsung ke Query SQL)',
    whyDangerous:
      'Ini salah satu celah paling mematikan: penyerang bisa memasukkan karakter kutip (`\'`) dan perintah SQL ke form login/pencarian untuk memintas login atau menyedot seluruh isi tabel database (termasuk password).',
    vulnerableCode: `// SALAH — Menyambung input user langsung ke string SQL:\nconst [rows] = await db.query(\`SELECT * FROM users WHERE email = '\${req.body.email}'\`);\n// PHP Laravel:\nDB::select("SELECT * FROM users WHERE name = '$name'");`,
    safeCode: `// BENAR (Node.js mysql2) — Gunakan tanda tanya (?) Prepared Statement:\nconst [rows] = await db.execute('SELECT id, name, email FROM users WHERE email = ?', [req.body.email]);\n\n// BENAR (Laravel Eloquent / Binding):\nUser::where('name', $name)->get();\nDB::select('SELECT id, name FROM users WHERE name = ?', [$name]);`,
    steps: [
      'Jangan pernah menaruh variabel `$var` atau `${req...}` di dalam string SQL.',
      'Selalu gunakan placeholder `?` atau Eloquent ORM (`Model::where(...)`).',
      'Hindari juga `SELECT * FROM users`; sebutkan kolom yang diperlukan saja agar `password_hash` tidak pernah terbawa ke frontend.',
    ],
    aiPrompt:
      'Tolong periksa seluruh query database pada proyek saya (termasuk DB::raw, whereRaw, mysqli, dan mysql2) dan ubah semuanya menjadi Prepared Statement / Parameterized Query agar 100% kebal dari SQL Injection.',
  },
  {
    id: 'xss_html',
    category: 'Kodingan & API',
    severity: 'high',
    title: '5. Cross-Site Scripting (XSS) via innerHTML, dangerouslySetInnerHTML, atau {!! $var !!}',
    whyDangerous:
      'Jika website merender teks input pengguna langsung sebagai HTML mentah, penyerang bisa menyisipkan tag `<script>` untuk mencuri cookie sesi admin, mengalihkan pengguna ke situs palsu, atau memodifikasi tampilan.',
    vulnerableCode: `<!-- SALAH (Laravel Blade / JS / React) — Merender HTML mentah tanpa escape -->\n<div>{!! $komentarUser !!}</div>\nel.innerHTML = userInput;\n<div dangerouslySetInnerHTML={{ __html: bio }} />`,
    safeCode: `<!-- BENAR — Framework otomatis mengamankan tag berbahaya menjadi teks aman -->\n<div>{{ $komentarUser }}</div>\nel.textContent = userInput;\n<div>{bio}</div>\n// Jika wajib HTML kaya (artikel editor), bersihkan dulu dengan DOMPurify / HTMLPurifier!`,
    steps: [
      'Di Laravel Blade, ganti `{!! $var !!}` menjadi `{{ $var }}` untuk semua data yang berasal dari pengguna.',
      'Di JavaScript biasa, ganti `.innerHTML = ...` menjadi `.textContent = ...` atau `element.replaceChildren()`.',
      'Jika benar-benar butuh merender artikel HTML dari admin, bersihkan HTML-nya terlebih dahulu memakai library `DOMPurify` (frontend) atau `HTMLPurifier` (PHP).',
    ],
    aiPrompt:
      'Tolong periksa semua penggunaan innerHTML, document.write, dangerouslySetInnerHTML, dan syntax Blade {!! ... !!} di proyek saya lalu amankan dengan auto-escaping atau sanitasi DOMPurify agar bebas XSS.',
  },
  {
    id: 'cookie_csrf',
    category: 'Kodingan & API',
    severity: 'high',
    title: '6. Keamanan Session Cookie & Proteksi Form (CSRF)',
    whyDangerous:
      'Cookie sesi login tanpa `HttpOnly` dapat dicuri lewat JavaScript saat terjadi XSS. Tanpa `Secure`, cookie bisa dikirim lewat koneksi HTTP biasa. Tanpa token CSRF (`@csrf`), situs jebakan dapat diam-diam mengirim aksi ubah password/hapus data atas nama korban.',
    vulnerableCode: `# SALAH (.env Laravel):\nSESSION_SECURE_COOKIE=false\n# Form HTML tanpa @csrf:\n<form method="POST" action="/profile/update"> ... </form>`,
    safeCode: `# BENAR (.env & config/session.php Laravel):\nSESSION_SECURE_COOKIE=true\n'http_only' => true, // wajib untuk laravel_session (kecuali XSRF-TOKEN agar Axios bisa baca)\n'same_site' => 'lax',\n\n# Form Laravel Blade wajib pakai token CSRF:\n<form method="POST" action="/profile/update">\n    @csrf\n    ...\n</form>`,
    steps: [
      'Aktifkan `SESSION_SECURE_COOKIE=true` di `.env` Laravel apabila website sudah memakai HTTPS.',
      'Pastikan `http_only => true` dan `same_site => \'lax\'` aktif untuk cookie sesi login (`laravel_session` / Express cookie).',
      'Catatan: cookie `XSRF-TOKEN` memang sengaja tanpa `HttpOnly` agar Axios/JS bisa membacanya; cukup pastikan flag `Secure` & `SameSite=Lax` aktif.',
    ],
    aiPrompt:
      'Tolong periksa konfigurasi session cookie (config/session.php / .env / Express cookie options) dan seluruh form POST pada proyek saya agar memiliki atribut Secure, HttpOnly (untuk cookie sesi), SameSite=Lax, serta proteksi token CSRF.',
  },
  {
    id: 'cors_whitelist',
    category: 'Kodingan & API',
    severity: 'high',
    title: '7. Konfigurasi CORS Terlalu Longgar (Wildcard * atau origin: true)',
    whyDangerous:
      'Jika backend mengirim `Access-Control-Allow-Origin: *` atau memantulkan origin sembarang bersamaan dengan `Allow-Credentials: true`, website jebakan milik hacker bisa memanggil API privat Anda memakai sesi login admin yang sedang aktif di browser.',
    vulnerableCode: `// SALAH (Express / Laravel config/cors.php):\napp.use(cors({ origin: true, credentials: true }));\n// atau\n'allowed_origins' => ['*'],\n'supports_credentials' => true,`,
    safeCode: `// BENAR — Whitelist ketat HANYA domain frontend resmi Anda:\napp.use(cors({\n  origin: ['https://domain-resmi-anda.com'],\n  credentials: true,\n}));\n// Di Laravel config/cors.php:\n'allowed_origins' => ['https://domain-resmi-anda.com'],\n'supports_credentials' => true,`,
    steps: [
      'Buka `config/cors.php` (Laravel) atau konfigurasi middleware `cors()` (Express.js) dan Nginx `add_header Access-Control-Allow-Origin`.',
      'Hapus `*` dan `origin: true`; daftarkan hanya domain resmi milik Anda sendiri (misal `https://app.domainanda.com`).',
    ],
    aiPrompt:
      'Tolong perketat konfigurasi CORS pada backend dan web server proyek saya agar menggunakan whitelist domain resmi saja, bukan wildcard (*) atau pantulan origin sembarang dengan credentials.',
  },
  {
    id: 'security_headers',
    category: 'Browser & Header',
    severity: 'medium',
    title: '8. Security Headers Wajib (CSP, HSTS, X-Frame-Options, nosniff)',
    whyDangerous:
      'Security header adalah sabuk pengaman di browser pengunjung. Tanpa header ini, website lebih mudah di-embed di situs phishing (Clickjacking), turun ke HTTP di Wi-Fi publik (tanpa HSTS), atau gagal membendung script XSS asing (tanpa CSP).',
    vulnerableCode: `# SALAH — Server mengirim halaman HTML tanpa header pengaman apa pun.`,
    safeCode: `# BENAR — Tambahkan di blok server {} Nginx (atau middleware Helmet di Express):\nadd_header Strict-Transport-Security "max-age=31536000; includeSubDomains" always;\nadd_header X-Frame-Options "SAMEORIGIN" always;\nadd_header X-Content-Type-Options "nosniff" always;\nadd_header Referrer-Policy "strict-origin-when-cross-origin" always;\nadd_header Content-Security-Policy "default-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'self';" always;`,
    steps: [
      'Jika memakai Express.js, pasang middleware `helmet()` di baris awal `app.js`.',
      'Jika memakai Laravel/Nginx/Apache, tambahkan 5 header pengaman di atas di konfigurasi Nginx atau Middleware Laravel.',
      'Aktifkan juga fitur **HSTS** langsung dari dashboard Cloudflare → SSL/TLS → Edge Certificates.',
    ],
    aiPrompt:
      'Tolong tambahkan security headers lengkap (Content-Security-Policy, Strict-Transport-Security, X-Frame-Options, X-Content-Type-Options, Referrer-Policy, Permissions-Policy) pada web server/middleware proyek saya tanpa memblokir aset resmi atau font/API yang dipakai.',
  },
  {
    id: 'sourcemap_debug',
    category: 'Browser & Header',
    severity: 'high',
    title: '9. Kebocoran Source Map (.js.map) & Mode Debug Produksi (APP_DEBUG=true)',
    whyDangerous:
      'File `.js.map` membuat siapa saja bisa melihat seluruh kode asli React/Vue Anda lewat Chrome DevTools → tab Sources. Sementara `APP_DEBUG=true` membocorkan lokasi folder server, kueri SQL, hingga variabel `.env` saat terjadi error 500.',
    vulnerableCode: `# SALAH (.env produksi):\nAPP_ENV=local\nAPP_DEBUG=true\n\n// vite.config.js:\nbuild: { sourcemap: true }`,
    safeCode: `# BENAR (.env produksi):\nAPP_ENV=production\nAPP_DEBUG=false\n\n// vite.config.js:\nexport default defineConfig({\n  build: { sourcemap: false }\n});`,
    steps: [
      'Pastikan di `.env` server produksi tertulis `APP_ENV=production` dan `APP_DEBUG=false`.',
      'Pastikan `build.sourcemap: false` pada `vite.config.js` lalu build ulang dan hapus file `*.js.map` lama di folder `public/assets` atau `dist/assets`.',
    ],
    aiPrompt:
      'Tolong matikan mode debug produksi (APP_DEBUG=false) dan nonaktifkan pembuatan file sourcemap (.js.map) pada konfigurasi build frontend proyek saya.',
  },
  {
    id: 'spf_dmarc_docker',
    category: 'Server & Akses',
    severity: 'medium',
    title: '10. Keamanan Email Domain (SPF/DMARC) & Port Database Docker',
    whyDangerous:
      'Tanpa SPF & DMARC di DNS Cloudflare, penipu bisa mengirim email phishing palsu mengatasnamakan domain Anda. Di Docker, menaruh `ports: "3306:3306"` membuat database server terbuka langsung ke seluruh internet bukan hanya localhost.',
    vulnerableCode: `# SALAH (docker-compose.yml) — Port DB terbuka ke internet (0.0.0.0):\nports:\n  - "3306:3306"\n# DNS Cloudflare tanpa TXT record SPF/DMARC`,
    safeCode: `# BENAR (docker-compose.yml) — Bind ke localhost saja atau pakai network internal:\nports:\n  - "127.0.0.1:3306:3306"\n\n# BENAR (DNS Cloudflare untuk domain tanpa kirim email):\nTXT @      --> "v=spf1 -all"\nTXT _dmarc --> "v=DMARC1; p=reject; pct=100"`,
    steps: [
      'Di `docker-compose.yml`, selalu ikat port database/Redis ke `127.0.0.1:...` atau hapus `ports:` jika cukup diakses lewat Docker network.',
      'Di Cloudflare DNS domain Anda, pastikan terdapat record TXT SPF (`v=spf1 ...`) dan DMARC (`v=DMARC1; ...`).',
    ],
    aiPrompt:
      'Tolong audit file docker-compose.yml dan Dockerfile proyek saya: ikat semua port database/Redis hanya ke 127.0.0.1 (bukan 0.0.0.0), pastikan password tidak hardcoded, dan berikan catatan record SPF/DMARC jika belum terpasang.',
  },
  {
    id: 'login_brute_force_defense',
    category: 'Kodingan & API',
    severity: 'high',
    title: '11. Proteksi Halaman Login (Rate-Limit, Lockout Akun, Bcrypt & Cloudflare Turnstile)',
    whyDangerous:
      'Tanpa rate-limiting dan lockout sementara, halaman login rentan menerima percobaan password berulang otomatis dan membebani CPU server (karena hashing bcrypt sengaja dirancang berat).',
    vulnerableCode: `// SALAH — Route login tanpa pembatasan percobaan:\nRoute::post('/login', [AuthController::class, 'login']);\n// Express:\napp.post('/api/login', loginHandler);`,
    safeCode: `// BENAR (Laravel) — Batasi 5 percobaan/menit per IP + RateLimiter:\nRoute::post('/login', [AuthController::class, 'login'])->middleware('throttle:5,1');\n\n// BENAR (Express) — Pasang express-rate-limit khusus login:\nconst loginLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 10 });\nrouter.post('/login', loginLimiter, loginHandler);\n\n// Tambahan WAF: Aktifkan Rate Limiting Rules di Cloudflare Dashboard (gratis!)`,
    steps: [
      'Pasang middleware `throttle:5,1` (Laravel) atau `express-rate-limit` (Node.js) pada route login dan lupa password.',
      'Terapkan penguncian sementara (mis. tunggu 5–15 menit setelah 3–5 kali gagal login berturut-turut) dan simpan password dengan bcrypt/Argon2.',
      'Aktifkan proteksi anti-bot di depan domain (Cloudflare Bot Fight Mode / Turnstile) serta pantau log login gagal.',
    ],
    aiPrompt:
      'Tolong audit dan perkuat halaman login pada proyek saya: tambahkan rate limiting pada route POST /login (Laravel throttle / express-rate-limit), pastikan password di-hash dengan bcrypt/Argon2, dan tambahkan lockout sementara jika gagal login berulang.',
  },
];

const MASTERED_STORAGE_KEY = 'bugscout_defense_mastered_v1';

export default function DefenseCenterPage() {
  const { user } = useAuth();
  const isAdmin = user?.role === 'admin';
  const [activeTab, setActiveTab] = useState('my_weaknesses'); // 'my_weaknesses' | 'playbook'
  const [loading, setLoading] = useState(true);
  const [defenseUnlocked, setDefenseUnlocked] = useState(true);
  const [summary, setSummary] = useState({ websites: [], sastProjects: [] });
  const [selectedHostFilter, setSelectedHostFilter] = useState('all');
  const [expandedItems, setExpandedItems] = useState({});
  const [copiedId, setCopiedId] = useState(null);
  const [downloadingPdf, setDownloadingPdf] = useState(false);
  const [completePrices, setCompletePrices] = useState({ single: 15000, monthly: 49000 });

  // Playbook filters & learned progress
  const [guideCategory, setGuideCategory] = useState('Semua');
  const [guideSearch, setGuideSearch] = useState('');
  const [masteredIds, setMasteredIds] = useState(() => {
    try {
      const raw = localStorage.getItem(MASTERED_STORAGE_KEY);
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    api
      .getVulnerabilitySummary()
      .then((res) => {
        setDefenseUnlocked(res.defenseUnlocked !== false);
        setSummary({
          websites: res.websites || [],
          sastProjects: res.sastProjects || [],
        });
      })
      .catch(() => {})
      .finally(() => setLoading(false));
    if (!isAdmin) {
      api
        .getPublicBillingConfig()
        .then((res) => {
          const plans = res.plans || [];
          const pSingle = plans.find((x) => x.id === 'complete_single')?.price;
          const pMonth = plans.find((x) => x.id === 'complete_monthly')?.price;
          if (pSingle || pMonth) {
            setCompletePrices({
              single: Number(pSingle || 15000),
              monthly: Number(pMonth || 49000),
            });
          }
        })
        .catch(() => {});
    }
  }, [isAdmin]);

  function toggleExpand(key) {
    setExpandedItems((prev) => ({ ...prev, [key]: !prev[key] }));
  }

  async function handleCopy(id, text) {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 2200);
    } catch {
      // ignore
    }
  }

  function toggleMastered(id) {
    setMasteredIds((prev) => {
      const next = prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id];
      try {
        localStorage.setItem(MASTERED_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  }

  const websites = summary.websites || [];
  const sastProjects = summary.sastProjects || [];

  // Kumpulkan semua temuan aktif ke 3 Zona Prioritas Aksi
  const filteredWebsites =
    selectedHostFilter === 'all'
      ? websites
      : websites.filter((w) => String(w.targetId) === String(selectedHostFilter));

  const allActiveWebFindings = [];
  for (const w of filteredWebsites) {
    for (const f of w.findings || []) {
      allActiveWebFindings.push({ ...f, _host: w.host, _scanId: w.scanId, _domainUrl: w.domainUrl });
    }
  }

  const zoneUrgent = allActiveWebFindings.filter((f) => f.severity === 'critical');
  const zoneAccountBug = allActiveWebFindings.filter(
    (f) => f.severity === 'high' || f.severity === 'medium'
  );
  const zoneHardening = allActiveWebFindings.filter((f) => f.severity === 'low');

  const filteredGuides = PLAYBOOK_GUIDES.filter((g) => {
    if (guideCategory !== 'Semua' && g.category !== guideCategory) return false;
    if (guideSearch.trim()) {
      const q = guideSearch.toLowerCase();
      const hay = `${g.title} ${g.whyDangerous} ${g.steps.join(' ')}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const masteredPct = Math.round((masteredIds.length / PLAYBOOK_GUIDES.length) * 100);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-white flex items-center gap-2.5">
            <ShieldCheck className="h-7 w-7 text-emerald-400" />
            Pusat Penanganan Celah &amp; Peta Kelemahan
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            Lihat bagian mana saja di website Anda yang masih rentan beserta panduan langkah demi langkah cara memperbaikinya.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 self-start">
          {!isAdmin && (
            <Link to="/billing" className="btn-secondary text-xs py-2 border-cyan-500/35 text-cyan-200">
              <CreditCard className="h-4 w-4 text-cyan-400" />
              Riwayat Pembayaran &amp; Kuota
            </Link>
          )}
          <div className="inline-flex items-center gap-2 text-xs px-3.5 py-2 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-200">
            <Sparkles className="h-4 w-4 text-emerald-400" />
            <span>
              Pemahaman Pertahanan: <strong>{masteredIds.length}/{PLAYBOOK_GUIDES.length}</strong> ({masteredPct}%)
            </span>
          </div>

          {defenseUnlocked ? (
            <button
              type="button"
              disabled={downloadingPdf || loading}
              onClick={async () => {
                setDownloadingPdf(true);
                try {
                  await api.downloadExecutiveSummaryPdf();
                } finally {
                  setDownloadingPdf(false);
                }
              }}
              className="btn-primary text-xs py-2"
            >
              <Download className="h-4 w-4" />
              {downloadingPdf ? 'Menyiapkan PDF...' : 'Download PDF Semua Website'}
            </button>
          ) : (
            <Link to="/billing" className="btn-primary text-xs py-2">
              <Lock className="h-4 w-4" />
              Buka PDF Gabungan (Paket Komplit)
            </Link>
          )}
        </div>
      </div>

      {!isAdmin && !defenseUnlocked && (
        <div className="rounded-2xl bg-amber-500/10 border border-amber-500/35 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5 text-xs text-amber-100">
            <Lock className="h-4 w-4 text-amber-400 shrink-0 mt-0.5" />
            <span>
              Anda belum mengaktifkan{' '}
              <strong>Paket Komplit (Rp {Number(completePrices.single).toLocaleString('id-ID')})</strong>{' '}
              atau{' '}
              <strong>
                Paket Komplit Pro Bulanan (Rp {Number(completePrices.monthly).toLocaleString('id-ID')})
              </strong>
              . Anda tetap bisa melihat riwayat scan pribadi di bawah, atau aktifkan Paket Komplit untuk membuka <strong>Download PDF Gabungan</strong> &amp; akses penuh.
            </span>
          </div>
          <Link to="/billing" className="btn-primary text-xs py-2 shrink-0">
            Aktifkan Paket Komplit
          </Link>
        </div>
      )}

      {/* Main 2-Tab Navigation */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <button
          type="button"
          onClick={() => setActiveTab('my_weaknesses')}
          className={`flex items-start gap-3 p-4 rounded-2xl border text-left transition ${
            activeTab === 'my_weaknesses'
              ? 'bg-rose-500/10 border-rose-400/60 ring-1 ring-rose-400/25 shadow-lg'
              : 'bg-slate-900/70 border-slate-800 hover:border-slate-700'
          }`}
        >
          <div
            className={`p-2.5 rounded-xl shrink-0 ${
              activeTab === 'my_weaknesses' ? 'bg-rose-500/20 text-rose-300' : 'bg-slate-800 text-slate-400'
            }`}
          >
            <Radar className="h-5 w-5" />
          </div>
          <div>
            <div className="text-sm font-extrabold text-white">
              Peta Kelemahan Website Saya ({websites.length} Web • {sastProjects.length} Kode)
            </div>
            <p className="text-[11px] text-slate-400 mt-1">
              Rangkuman titik rentan yang perlu diperbaiki sekarang lengkap dengan Prompt AI
            </p>
          </div>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('playbook')}
          className={`flex items-start gap-3 p-4 rounded-2xl border text-left transition ${
            activeTab === 'playbook'
              ? 'bg-emerald-500/12 border-emerald-400/60 ring-1 ring-emerald-400/25 shadow-lg'
              : 'bg-slate-900/70 border-slate-800 hover:border-slate-700'
          }`}
        >
          <div
            className={`p-2.5 rounded-xl shrink-0 ${
              activeTab === 'playbook' ? 'bg-emerald-500/20 text-emerald-300' : 'bg-slate-800 text-slate-400'
            }`}
          >
            <BookOpen className="h-5 w-5" />
          </div>
          <div>
            <div className="text-sm font-extrabold text-white">
              Panduan Cara Menangani Celah (11 Materi Lengkap)
            </div>
            <p className="text-[11px] text-slate-400 mt-1">
              Belajar pola celah, contoh kode Rentan ❌ vs Aman ✅, &amp; cara menambalnya
            </p>
          </div>
        </button>
      </div>

      {/* TAB 1: PETA KELEMAHAN WEBSITE SAYA */}
      {activeTab === 'my_weaknesses' && (
        <div className="space-y-6">
          {loading ? (
            <div className="glass-panel p-8 text-center text-xs text-slate-400">
              Mengumpulkan peta kelemahan dari seluruh hasil scan &amp; audit kodingan...
            </div>
          ) : websites.length === 0 && sastProjects.length === 0 ? (
            <div className="glass-panel p-8 text-center space-y-3">
              <Globe className="h-10 w-10 text-cyan-400 mx-auto opacity-80" />
              <div className="text-base font-bold text-white">
                Belum Ada Data Scan Website atau Audit Kodingan
              </div>
              <p className="text-xs text-slate-400 max-w-md mx-auto">
                Jalankan pemindaian pertama pada link website atau folder kode Anda agar BugScoutWeb bisa memetakan bagian yang rentan dan prioritas perbaikannya di sini.
              </p>
              <div className="flex flex-wrap justify-center gap-2 pt-2">
                <Link to="/targets" className="btn-primary text-xs">
                  Scan Link Website
                </Link>
                <Link to="/code-audit" className="btn-secondary text-xs">
                  Audit Kodingan (SAST)
                </Link>
              </div>
            </div>
          ) : (
            <>
              {/* Filter Website + Kartu Skor Ringkas */}
              {websites.length > 0 && (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="text-sm font-bold uppercase tracking-wider text-slate-300">
                      Ringkasan Kesehatan Website Anda ({websites.length})
                    </h2>
                    <div className="flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        onClick={() => setSelectedHostFilter('all')}
                        className={`px-3 py-1 rounded-lg text-xs font-bold border transition ${
                          selectedHostFilter === 'all'
                            ? 'bg-cyan-500/20 border-cyan-400 text-cyan-200'
                            : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-white'
                        }`}
                      >
                        Semua Website
                      </button>
                      {websites.map((w) => (
                        <button
                          key={w.targetId}
                          type="button"
                          onClick={() => setSelectedHostFilter(String(w.targetId))}
                          className={`px-3 py-1 rounded-lg text-xs font-bold border transition ${
                            String(selectedHostFilter) === String(w.targetId)
                              ? 'bg-cyan-500/20 border-cyan-400 text-cyan-200'
                              : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-white'
                          }`}
                        >
                          {w.host}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                    {filteredWebsites.map((w) => (
                      <div
                        key={w.targetId}
                        className="glass-panel p-4 flex flex-col justify-between gap-3 border-slate-800 hover:border-cyan-500/40 transition"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="font-extrabold text-sm text-white truncate">
                              {w.host}
                            </div>
                            <div className="text-[11px] text-slate-400 mt-0.5 flex flex-wrap gap-1.5">
                              {w.counts.critical > 0 && (
                                <span className="text-rose-300 font-bold">
                                  {w.counts.critical} Critical
                                </span>
                              )}
                              {w.counts.high > 0 && (
                                <span className="text-orange-300 font-bold">
                                  {w.counts.high} High
                                </span>
                              )}
                              {w.counts.medium > 0 && (
                                <span className="text-amber-300">
                                  {w.counts.medium} Medium
                                </span>
                              )}
                              {w.totalActive === 0 && (
                                <span className="text-emerald-300 font-semibold">
                                  ✓ Bersih dari celah aktif
                                </span>
                              )}
                            </div>
                          </div>
                          <GradeBadge grade={w.grade} score={w.score} size="sm" />
                        </div>

                        {w.openDoors?.length > 0 && (
                          <div className="rounded-lg bg-rose-500/10 border border-rose-500/30 px-2.5 py-1.5 text-[11px] text-rose-200 flex items-center gap-1.5">
                            <DoorOpen className="h-3.5 w-3.5 text-rose-400 shrink-0" />
                            <span className="truncate">
                              Pintu perlu perhatian:{' '}
                              <strong>{w.openDoors.map((d) => d.path).join(', ')}</strong>
                            </span>
                          </div>
                        )}

                        <div className="flex items-center justify-between pt-1 border-t border-slate-800/80">
                          <span className="text-[10px] font-mono text-slate-500">
                            Scan #{w.scanId} ({w.scanMode})
                          </span>
                          <Link
                            to={`/scans/${w.scanId}`}
                            className="inline-flex items-center gap-1 text-xs font-bold text-cyan-300 hover:text-cyan-200"
                          >
                            Buka Laporan <ExternalLink className="h-3 w-3" />
                          </Link>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* 3 ZONA PRIORITAS AKSI */}
              <div className="space-y-4">
                {[
                  {
                    id: 'urgent',
                    title: '🔴 Zona 1 — Wajib Perbaiki Sekarang (Bisa Dibobol / Kritis)',
                    desc: 'Celah berisiko paling tinggi (kebocoran file, API tanpa login, panel DB terbuka, atau secret bocor). Tangani ini paling dulu!',
                    items: zoneUrgent,
                    borderCls: 'border-rose-500/40 bg-rose-950/15',
                    emptyText: 'Mantap! Tidak ada temuan Critical yang bisa langsung membobol website Anda.',
                  },
                  {
                    id: 'medium_high',
                    title: '🟠 Zona 2 — Risiko Pembajakan Akun & Celah Fitur (High / Medium)',
                    desc: 'Celah pada cookie sesi, CORS, CSP, atau konfigurasi browser yang dapat dimanfaatkan lewat link jebakan / XSS.',
                    items: zoneAccountBug,
                    borderCls: 'border-amber-500/35 bg-amber-950/10',
                    emptyText: 'Tidak ada temuan High/Medium aktif.',
                  },
                  {
                    id: 'low',
                    title: '🟢 Zona 3 — Penguatan Tambahan (Low / Hardening)',
                    desc: 'Saran penguatan ekstra (Referrer-Policy, info versi server, SPF/DMARC) agar nilai keamanan mendekati 100/100 Grade A.',
                    items: zoneHardening,
                    borderCls: 'border-emerald-500/30 bg-slate-900/70',
                    emptyText: 'Tidak ada saran penguatan tambahan.',
                  },
                ].map((zone) => (
                  <div key={zone.id} className={`rounded-2xl border p-5 space-y-3 ${zone.borderCls}`}>
                    <div>
                      <h3 className="text-base font-extrabold text-white flex items-center justify-between gap-2">
                        <span>{zone.title}</span>
                        <span className="text-xs font-mono px-2.5 py-0.5 rounded-full bg-slate-950/80 border border-slate-700 text-slate-200">
                          {zone.items.length} temuan
                        </span>
                      </h3>
                      <p className="text-xs text-slate-400 mt-0.5">{zone.desc}</p>
                    </div>

                    {zone.items.length === 0 ? (
                      <div className="rounded-xl bg-slate-950/60 border border-slate-800/80 px-4 py-3 text-xs text-emerald-300 flex items-center gap-2">
                        <CheckCircle2 className="h-4 w-4 shrink-0" />
                        <span>{zone.emptyText}</span>
                      </div>
                    ) : (
                      <div className="space-y-2.5">
                        {zone.items.map((f, idx) => {
                          const itemKey = `${zone.id}-${f.id}-${idx}`;
                          const isExpanded = Boolean(expandedItems[itemKey]);
                          return (
                            <div
                              key={itemKey}
                              className="rounded-xl bg-slate-950/85 border border-slate-800 p-4 space-y-3"
                            >
                              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                                <div className="space-y-1 min-w-0">
                                  <div className="flex items-center gap-2 flex-wrap">
                                    <SeverityBadge severity={f.severity} />
                                    <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-slate-900 border border-slate-700 text-cyan-300">
                                      {f._host}
                                    </span>
                                    <span className="text-[10px] font-mono text-slate-400 truncate max-w-xs">
                                      {f.url_affected}
                                    </span>
                                  </div>
                                  <div className="text-sm font-bold text-white">{f.title}</div>
                                </div>

                                <div className="flex items-center gap-2 shrink-0 flex-wrap">
                                  {f.ai_fix_prompt && (
                                    <button
                                      type="button"
                                      onClick={() => handleCopy(itemKey, f.ai_fix_prompt)}
                                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] font-bold bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-200 border border-cyan-500/35 transition"
                                    >
                                      {copiedId === itemKey ? (
                                        <>
                                          <Check className="h-3.5 w-3.5 text-emerald-300" />
                                          Prompt Disalin!
                                        </>
                                      ) : (
                                        <>
                                          <Copy className="h-3.5 w-3.5" />
                                          Salin Prompt AI
                                        </>
                                      )}
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() => toggleExpand(itemKey)}
                                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-[11px] font-semibold bg-slate-900 hover:bg-slate-800 text-slate-200 border border-slate-700 transition"
                                  >
                                    {isExpanded ? (
                                      <>
                                        Tutup Cara Tangani <ChevronUp className="h-3.5 w-3.5" />
                                      </>
                                    ) : (
                                      <>
                                        Cara Tangani <ChevronDown className="h-3.5 w-3.5" />
                                      </>
                                    )}
                                  </button>
                                </div>
                              </div>

                              {isExpanded && (
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-2 border-t border-slate-800/80 text-xs">
                                  <div className="rounded-lg bg-rose-500/5 border border-rose-500/25 p-3 space-y-1">
                                    <div className="font-bold text-rose-300 flex items-center gap-1.5">
                                      <Flame className="h-3.5 w-3.5" /> Akibat Jika Dibiarkan
                                    </div>
                                    <p className="text-slate-300 leading-relaxed">{f.impact_detail}</p>
                                  </div>
                                  <div className="rounded-lg bg-emerald-500/5 border border-emerald-500/25 p-3 space-y-1.5">
                                    <div className="font-bold text-emerald-300 flex items-center gap-1.5">
                                      <Wrench className="h-3.5 w-3.5" /> Cara Menanganinya
                                    </div>
                                    <ol className="list-decimal list-inside space-y-1 text-slate-300">
                                      {(f.solution_steps || [f.remediation]).map((st, sIdx) => (
                                        <li key={sIdx} className="leading-relaxed">
                                          {st}
                                        </li>
                                      ))}
                                    </ol>
                                  </div>
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                ))}
              </div>

              {/* Ringkasan Audit Kodingan (SAST) Terbaru */}
              {sastProjects.length > 0 && (
                <div className="glass-panel p-5 space-y-3">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <h3 className="text-sm font-extrabold text-white flex items-center gap-2">
                      <FileCode2 className="h-4 w-4 text-cyan-400" />
                      Titik Rentan pada Kodingan Proyek Anda (SAST &amp; CVE Terbaru)
                    </h3>
                    <Link to="/code-audit" className="text-xs font-bold text-cyan-300 hover:text-cyan-200">
                      Buka Menu Audit Kodingan →
                    </Link>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {sastProjects.map((proj) => (
                      <div
                        key={proj.runId}
                        className="rounded-xl bg-slate-950/80 border border-slate-800 p-4 space-y-2.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <div className="text-sm font-bold text-white truncate">
                              {proj.projectName}
                            </div>
                            <div className="text-[11px] text-slate-400">
                              {proj.totalFindings} celah kode •{' '}
                              <span className={proj.cveCount > 0 ? 'text-rose-300 font-semibold' : 'text-emerald-400'}>
                                {proj.cveCount} CVE paket
                              </span>
                            </div>
                          </div>
                          <GradeBadge grade={proj.grade} score={proj.score} size="sm" />
                        </div>

                        {proj.findings?.slice(0, 3).map((cf, cIdx) => (
                          <div
                            key={cIdx}
                            className="text-[11px] rounded-lg bg-slate-900/90 border border-slate-800 px-3 py-2 flex items-center justify-between gap-2"
                          >
                            <span className="text-slate-200 truncate">{cf.title}</span>
                            <span className="font-mono text-cyan-300 shrink-0">
                              {cf.file_path?.split('/').pop()}:{cf.line_number}
                            </span>
                          </div>
                        ))}

                        {proj.aiFixPrompt && (
                          <button
                            type="button"
                            onClick={() => handleCopy(`sast-${proj.runId}`, proj.aiFixPrompt)}
                            className="w-full py-2 rounded-lg text-xs font-bold bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-200 border border-cyan-500/35 flex items-center justify-center gap-1.5 transition"
                          >
                            {copiedId === `sast-${proj.runId}` ? (
                              <>
                                <Check className="h-3.5 w-3.5 text-emerald-300" />
                                Master Prompt Perbaikan Kode Disalin!
                              </>
                            ) : (
                              <>
                                <Copy className="h-3.5 w-3.5" />
                                Salin Master Prompt Perbaikan Kodingan
                              </>
                            )}
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* TAB 2: PANDUAN CARA MENANGANI CELAH (EDUKASI DEFENSIF STEP-BY-STEP) */}
      {activeTab === 'playbook' && (
        <div className="space-y-5">
          {/* Progress Bar Belajar & Filter */}
          <div className="glass-panel p-5 space-y-4">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div className="space-y-1 flex-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold text-slate-200">
                    Progres Penguasaan Cara Menangani Celah Keamanan
                  </span>
                  <span className="font-mono font-bold text-emerald-300">
                    {masteredIds.length}/{PLAYBOOK_GUIDES.length} Selesai ({masteredPct}%)
                  </span>
                </div>
                <div className="h-2 rounded-full bg-slate-800 overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-cyan-400 to-emerald-400 transition-all duration-300"
                    style={{ width: `${Math.max(3, masteredPct)}%` }}
                  />
                </div>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row gap-3">
              <div className="relative flex-1">
                <Search className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={guideSearch}
                  onChange={(e) => setGuideSearch(e.target.value)}
                  placeholder="Cari materi... mis. .env, phpmyadmin, SQL, XSS, CORS, cookie, storage"
                  className="w-full rounded-xl bg-slate-950 border border-slate-800 pl-10 pr-4 py-2.5 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-cyan-400"
                />
              </div>

              <div className="flex flex-wrap gap-1.5">
                {['Semua', 'Server & Akses', 'Kodingan & API', 'Browser & Header'].map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setGuideCategory(cat)}
                    className={`px-3 py-2 rounded-xl text-xs font-bold border transition ${
                      guideCategory === cat
                        ? 'bg-emerald-500/20 border-emerald-400 text-emerald-200'
                        : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-white'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Daftar 10 Playbook Penanganan */}
          <div className="space-y-4">
            {filteredGuides.map((g) => {
              const isMastered = masteredIds.includes(g.id);
              return (
                <div
                  key={g.id}
                  className={`rounded-2xl border p-5 sm:p-6 space-y-4 transition ${
                    isMastered
                      ? 'bg-emerald-950/15 border-emerald-500/45'
                      : 'bg-slate-900/80 border-slate-800'
                  }`}
                >
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                    <div className="space-y-1.5">
                      <div className="flex items-center gap-2 flex-wrap">
                        <SeverityBadge severity={g.severity} />
                        <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-slate-800 text-slate-300 border border-slate-700">
                          {g.category}
                        </span>
                      </div>
                      <h3 className="text-base sm:text-lg font-extrabold text-white">{g.title}</h3>
                    </div>

                    <button
                      type="button"
                      onClick={() => toggleMastered(g.id)}
                      className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold border transition shrink-0 ${
                        isMastered
                          ? 'bg-emerald-500/20 border-emerald-400/60 text-emerald-200'
                          : 'bg-slate-950 border-slate-700 text-slate-300 hover:border-emerald-400/50'
                      }`}
                    >
                      <CheckCircle2 className="h-4 w-4" />
                      {isMastered ? 'Sudah Paham / Diterapkan' : 'Tandai Sudah Paham'}
                    </button>
                  </div>

                  {/* Kenapa Berbahaya */}
                  <div className="rounded-xl bg-rose-500/8 border border-rose-500/25 p-3.5 text-xs text-slate-200 leading-relaxed">
                    <strong className="text-rose-300">Kenapa Rentan &amp; Bagaimana Risikonya:</strong>{' '}
                    {g.whyDangerous}
                  </div>

                  {/* Perbandingan Kode Rentan vs Aman */}
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                    <div className="rounded-xl bg-slate-950 border border-rose-500/35 overflow-hidden">
                      <div className="px-3.5 py-2 bg-rose-500/15 border-b border-rose-500/25 text-[11px] font-bold text-rose-200 flex items-center gap-1.5">
                        <ShieldAlert className="h-3.5 w-3.5" />
                        Pola Kode / Konfigurasi RENTAN ❌
                      </div>
                      <pre className="p-3.5 text-[11px] font-mono text-rose-100/90 overflow-x-auto leading-relaxed">
                        {g.vulnerableCode}
                      </pre>
                    </div>

                    <div className="rounded-xl bg-slate-950 border border-emerald-500/35 overflow-hidden">
                      <div className="px-3.5 py-2 bg-emerald-500/15 border-b border-emerald-500/25 text-[11px] font-bold text-emerald-200 flex items-center gap-1.5">
                        <Code2 className="h-3.5 w-3.5" />
                        Cara Menangani yang AMAN ✅
                      </div>
                      <pre className="p-3.5 text-[11px] font-mono text-emerald-100/95 overflow-x-auto leading-relaxed">
                        {g.safeCode}
                      </pre>
                    </div>
                  </div>

                  {/* Langkah-langkah + Prompt AI */}
                  <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pt-1">
                    <div className="space-y-1.5 flex-1">
                      <div className="text-xs font-bold text-cyan-300">
                        Langkah Penanganan Praktis:
                      </div>
                      <ol className="list-decimal list-inside space-y-1 text-xs text-slate-300">
                        {g.steps.map((s, idx) => (
                          <li key={idx} className="leading-relaxed">
                            {s}
                          </li>
                        ))}
                      </ol>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleCopy(`guide-${g.id}`, g.aiPrompt)}
                      className="btn-secondary text-xs shrink-0 border-cyan-500/40 text-cyan-200"
                    >
                      {copiedId === `guide-${g.id}` ? (
                        <>
                          <Check className="h-4 w-4 text-emerald-300" />
                          Prompt AI Disalin!
                        </>
                      ) : (
                        <>
                          <Copy className="h-4 w-4" />
                          Salin Prompt Perbaikan AI
                        </>
                      )}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
