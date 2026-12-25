/**
 * BugScoutWeb Client-Side SAST Engine v4.4 (30 Aturan OWASP Pro)
 * Memindai folder proyek langsung di laptop pengguna menggunakan File System Access API
 * (tanpa upload ke server — selesai dalam 1–2 detik & 100% privat!).
 */

const IGNORED_DIRS = new Set([
  'node_modules',
  '.git',
  'vendor',
  'dist',
  'build',
  '.next',
  '.nuxt',
  'out',
  'storage',
  'coverage',
  '__pycache__',
  '.venv',
  'venv',
  '.idea',
  '.vscode',
  'cache',
]);

const IGNORED_PATH_PATTERNS = [
  /(?:^|\/)public\/assets\//i,
  /(?:^|\/)public\/build\//i,
  /(?:^|\/)bootstrap\/cache\//i,
  /(?:^|\/)assets\/index-[A-Za-z0-9_-]{6,}\.js$/i,
  /\.min\.(?:js|css)$/i,
  /\.bundle\.js$/i,
  /-[A-Za-z0-9_-]{8}\.(?:js|mjs|css)$/i,
];

function isCompiledOrMinifiedPath(relPath) {
  return IGNORED_PATH_PATTERNS.some((re) => re.test(relPath));
}

const SCANNABLE_EXTENSIONS = new Set([
  '.js',
  '.mjs',
  '.cjs',
  '.jsx',
  '.ts',
  '.tsx',
  '.php',
  '.py',
  '.html',
  '.htm',
  '.vue',
  '.svelte',
  '.sql',
  '.conf',
  '.htaccess',
  '.env',
  '.yml',
  '.yaml',
  '.json',
]);

const MAX_FILE_BYTES = 512 * 1024;
const MAX_FILES = 1500;

export const LOCAL_SAST_RULES = [
  {
    id: 'SQLI_CONCAT',
    title: 'Potensi SQL Injection (Penggabungan Variabel Langsung ke Query SQL)',
    severity: 'critical',
    owasp: 'A03:2021 - Injection',
    category: 'sql_injection',
    exts: ['.js', '.mjs', '.cjs', '.ts', '.php', '.py'],
    regex:
      /(?:SELECT|INSERT\s+INTO|UPDATE\s+\w+\s+SET|DELETE\s+FROM)[^\n;]{0,160}(?:\$\{[^}]+\}|\.\s*\$_(?:GET|POST|REQUEST)\b|\+\s*(?:req\.|params\.|query\.|body\.|user)|["']\s*\.\s*\$(?!this\b))/i,
    remediation:
      'Gunakan Prepared Statement / Parameterized Query (tanda `?` atau `:param` pada PDO/mysql2/ORM) dan jangan pernah menyambung input pengguna langsung ke string SQL.',
    safeExample: `// Aman (Prepared Statement):\nconst [rows] = await pool.execute('SELECT * FROM users WHERE email = ?', [email]);`,
  },
  {
    id: 'LARAVEL_RAW_SQL',
    title: 'Potensi SQL Injection di Laravel Raw Query (DB::raw / whereRaw dengan Variabel)',
    severity: 'critical',
    owasp: 'A03:2021 - Injection',
    category: 'sql_injection',
    exts: ['.php'],
    regex:
      /\b(?:DB::raw|whereRaw|orWhereRaw|orderByRaw|havingRaw|selectRaw)\s*\(\s*["'][^"']*\$[a-zA-Z_]/i,
    remediation:
      'Gunakan parameter binding array pada raw query Laravel (`whereRaw("email = ?", [$email])`) alih-alih menyisipkan variabel PHP langsung di dalam string.',
    safeExample: `User::whereRaw('status = ? AND role = ?', [$status, $role])->get();`,
  },
  {
    id: 'XSS_DANGEROUS_HTML',
    title: 'Potensi Cross-Site Scripting (XSS) via Injeksi HTML Mentah',
    severity: 'high',
    owasp: 'A03:2021 - Injection',
    category: 'xss',
    exts: ['.js', '.jsx', '.ts', '.tsx', '.vue', '.html', '.php'],
    regex:
      /(?:dangerouslySetInnerHTML\s*=\s*\{\{|(?:innerHTML|outerHTML)\s*=\s*(?!['"`]\s*['"`]\s*(?:;|$|\)))|document\.write\s*\(|\{!!\s*\$|echo\s+\$_(?:GET|POST|REQUEST)\b)/i,
    remediation:
      'Hindari merender HTML mentah dari input pengguna. Gunakan escaping otomatis framework (React `{text}`, Blade `{{ $var }}`, PHP `htmlspecialchars($val, ENT_QUOTES, "UTF-8")`) atau sanitasi dengan DOMPurify.',
    safeExample: `echo htmlspecialchars($input, ENT_QUOTES, 'UTF-8');`,
  },
  {
    id: 'CODE_EXEC_EVAL',
    title: 'Eksekusi Kode / Perintah Dinamis Berbahaya (eval / shell_exec)',
    severity: 'critical',
    owasp: 'A03:2021 - Injection',
    category: 'command_injection',
    exts: ['.js', '.mjs', '.cjs', '.ts', '.php', '.py'],
    regex:
      /(?:(?<![$.])\beval\s*\(|\bnew\s+Function\s*\(|\b(?:shell_exec|passthru|proc_open)\s*\([^)\n]*(?:\$[a-zA-Z_])|\bchild_process\.(?:exec|execSync)\s*\([^)\n]*(?:\$\{|\+\s*[a-zA-Z_])|\bos\.system\s*\([^)\n]*(?:\+|f['"]|%s|\.format))/i,
    remediation:
      'Hindari eval() atau menyisipkan input user mentah ke shell_exec/exec. Gunakan escapeshellarg() pada setiap argumen PHP atau execFile/spawn dengan array argumen statis tanpa shell.',
    safeExample: `// PHP Aman:\n$safe = escapeshellarg($arg);\n// Node.js Aman:\nexecFile('git', ['status'], callback);`,
  },
  {
    id: 'PHP_LFI',
    title: 'Potensi Local File Inclusion / Path Traversal (include/require Input User)',
    severity: 'critical',
    owasp: 'A01:2021 - Broken Access Control',
    category: 'path_traversal',
    exts: ['.php'],
    regex:
      /\b(?:include|include_once|require|require_once|file_get_contents|readfile)\s*\(?\s*[^;\n]*\$_(?:GET|POST|REQUEST|COOKIE)\b/i,
    remediation:
      'Jangan pernah memasukkan parameter user langsung ke include/require/file_get_contents. Gunakan whitelist halaman yang diizinkan.',
    safeExample: `$allowed = ['home' => 'pages/home.php'];\ninclude $allowed[$_GET['page'] ?? 'home'] ?? 'pages/home.php';`,
  },
  {
    id: 'HARDCODED_SECRET',
    title: 'Kredensial / API Key / Secret Tertanam Langsung di Kode Sumber (Hardcoded)',
    severity: 'high',
    owasp: 'A02:2021 - Cryptographic Failures',
    category: 'hardcoded_secrets',
    exts: ['.js', '.mjs', '.cjs', '.jsx', '.ts', '.tsx', '.php', '.py', '.yml', '.yaml'],
    regex:
      /(?:(?:api[_-]?key|secret[_-]?key|jwt[_-]?secret|db[_-]?pass(?:word)?|private[_-]?key|client[_-]?secret|access[_-]?token)\s*[:=]\s*['"`](?!your_|change_me|example|placeholder|xxx|process\.env)[A-Za-z0-9_\-!@#$%^&*+=]{10,}['"`]|\b(?:sk-[A-Za-z0-9]{20,}|AIza[0-9A-Za-z_-]{30,}|AKIA[0-9A-Z]{16}|ghp_[A-Za-z0-9]{20,})\b)/i,
    remediation:
      'Pindahkan seluruh API key, JWT secret, dan password ke file environment (.env) yang tidak di-commit ke Git, lalu segera rotasi kredensial.',
    safeExample: `const apiKey = process.env.GEMINI_API_KEY;`,
  },
  {
    id: 'WEAK_PASSWORD_HASH',
    title: 'Algoritma Hashing Lemah (MD5 / SHA1) Terdeteksi untuk Password/Auth',
    severity: 'high',
    owasp: 'A02:2021 - Cryptographic Failures',
    category: 'weak_crypto',
    exts: ['.js', '.ts', '.php', '.py'],
    regex:
      /(?:\b(?:md5|sha1)\s*\([^)\n]*(?:pass|pwd|secret|user)|\bcreateHash\s*\(\s*['"](?:md5|sha1)['"]\s*\)[^\n]*(?:pass|pwd))/i,
    remediation:
      'Jangan gunakan MD5 atau SHA1 untuk hashing password. Gunakan bcrypt, Argon2id, atau PHP password_hash($pwd, PASSWORD_BCRYPT).',
    safeExample: `$hash = password_hash($password, PASSWORD_BCRYPT);`,
  },
  {
    id: 'INSECURE_DESERIALIZE',
    title: 'Potensi Insecure Deserialization (unserialize / pickle.loads / yaml.load)',
    severity: 'critical',
    owasp: 'A08:2021 - Software and Data Integrity Failures',
    category: 'deserialization',
    exts: ['.php', '.py'],
    regex:
      /(?:\bunserialize\s*\(\s*\$_(?:GET|POST|REQUEST|COOKIE)|\bpickle\.loads\s*\(|\byaml\.load\s*\([^)\n]*(?!SafeLoader))/i,
    remediation:
      'Gunakan format pertukaran data yang aman seperti JSON (`json_decode` / `json.loads`) atau `yaml.safe_load()`.',
    safeExample: `$data = json_decode($payload, true, 512, JSON_THROW_ON_ERROR);`,
  },
  {
    id: 'SSL_VERIFY_DISABLED',
    title: 'Validasi Sertifikat SSL/TLS Dinonaktifkan di Kode',
    severity: 'high',
    owasp: 'A02:2021 - Cryptographic Failures',
    category: 'ssl_tls',
    exts: ['.js', '.mjs', '.ts', '.php', '.py'],
    regex:
      /(?:NODE_TLS_REJECT_UNAUTHORIZED\s*=\s*['"]?0|CURLOPT_SSL_VERIFYPEER\s*,\s*(?:false|0)|verify\s*=\s*False\b|withoutVerifying\s*\(\s*\))/i,
    remediation:
      'Jangan menonaktifkan verifikasi sertifikat SSL/TLS pada client HTTP di produksi karena membuka serangan Man-in-the-Middle (MitM).',
    safeExample: `curl_setopt($ch, CURLOPT_SSL_VERIFYPEER, true);`,
  },
  {
    id: 'SSRF_DYNAMIC_FETCH',
    title: 'Potensi SSRF (Permintaan HTTP Langsung ke URL Input Pengguna)',
    severity: 'high',
    owasp: 'A10:2021 - Server-Side Request Forgery',
    category: 'ssrf',
    exts: ['.js', '.mjs', '.ts', '.php', '.py'],
    regex:
      /\b(?:fetch|axios\.(?:get|post|request)|Http::(?:get|post)|requests\.(?:get|post))\s*\(\s*(?:req\.(?:body|query|params)|\$request->(?:input|get|query)|\$_(?:GET|POST))/i,
    remediation:
      'Validasi URL tujuan dengan SSRF Guard (tolak localhost, IP privat 127.0.0.0/8, 10.0.0.0/8, 192.168.0.0/16, dan metadata cloud 169.254.169.254).',
    safeExample: `await assertSafeUrl(targetUrl);`,
  },
  {
    id: 'UNSAFE_FILE_UPLOAD',
    title: 'Upload File Memakai Nama File Mentah dari Pengguna (Risiko Eksekusi / Overwrite)',
    severity: 'high',
    owasp: 'A04:2021 - Insecure Design',
    category: 'file_upload',
    exts: ['.php', '.js', '.ts'],
    regex:
      /(?:move_uploaded_file\s*\([^;\n]*\$_FILES|->storeAs\s*\([^;\n]*getClientOriginalName\s*\(\s*\)|->move\s*\([^;\n]*getClientOriginalName\s*\(\s*\))/i,
    remediation:
      'Validasi ekstensi & MIME type di server, lalu simpan file upload menggunakan nama acak (UUID/hash) — jangan gunakan nama asli user.',
    safeExample: `$path = $request->file('file')->store('uploads', 'public');`,
  },
  {
    id: 'JWT_NONE_OR_NO_VERIFY',
    title: 'Verifikasi JWT Tidak Aman (jwt.decode tanpa verify / algoritma none)',
    severity: 'high',
    owasp: 'A07:2021 - Identification and Authentication Failures',
    category: 'auth_jwt',
    exts: ['.js', '.mjs', '.ts', '.php', '.py'],
    regex:
      /(?:\bjwt\.decode\s*\([^)\n]*req\.|algorithms\s*:\s*\[\s*['"]none['"]\s*\]|verify_signature['"]?\s*[:=]\s*False)/i,
    remediation:
      'Selalu gunakan `jwt.verify(token, secret)` dengan algoritma eksplisit (HS256/RS256), jangan hanya `jwt.decode()`.',
    safeExample: `const payload = jwt.verify(token, process.env.JWT_SECRET, { algorithms: ['HS256'] });`,
  },
  {
    id: 'DEBUG_MODE_ENABLED',
    title: 'Mode Debug Aktif (APP_DEBUG / display_errors) — Risiko Kebocoran Stack Trace',
    severity: 'medium',
    owasp: 'A05:2021 - Security Misconfiguration',
    category: 'misconfiguration',
    exts: ['.env', '.php', '.py', '.yml', '.yaml'],
    regex:
      /(?:^\s*APP_DEBUG\s*=\s*true\b|^\s*DEBUG\s*=\s*True\b|ini_set\s*\(\s*['"]display_errors['"]\s*,\s*['"]?1)/i,
    remediation:
      'Pastikan APP_DEBUG=false dan display_errors=0 di server produksi agar stack trace tidak bocor ke publik.',
    safeExample: `APP_ENV=production\nAPP_DEBUG=false`,
  },
  {
    id: 'PHPINFO_LEFT',
    title: 'Fungsi Debug phpinfo() Tertinggal di Kode Sumber',
    severity: 'high',
    owasp: 'A05:2021 - Security Misconfiguration',
    category: 'misconfiguration',
    exts: ['.php'],
    regex: /\bphpinfo\s*\(\s*\)/i,
    remediation:
      'Hapus seluruh pemanggilan phpinfo() sebelum deploy ke produksi.',
    safeExample: `// Hapus phpinfo();`,
  },
  {
    id: 'DEBUG_LEAK_DD_DUMP',
    title: 'Fungsi Debug (dd / dump / var_dump) Tertinggal di Kode PHP/Laravel',
    severity: 'low',
    owasp: 'A05:2021 - Security Misconfiguration',
    category: 'misconfiguration',
    exts: ['.php'],
    regex: /(?:^|[;\s])(?:dd|dump|var_dump|print_r)\s*\(/,
    remediation:
      'Hapus pemanggilan dd(), dump(), var_dump(), atau print_r() sebelum deploy ke produksi.',
    safeExample: `// Gunakan Log::info(...) di server ketimbang dd().`,
  },
  {
    id: 'PERMISSIVE_CORS',
    title: 'Konfigurasi CORS Terlalu Longgar (Wildcard Origin *)',
    severity: 'medium',
    owasp: 'A05:2021 - Security Misconfiguration',
    category: 'cors',
    exts: ['.js', '.mjs', '.ts', '.php', '.py', '.conf', '.htaccess'],
    regex:
      /(?:Access-Control-Allow-Origin['":\s=]+['"]?\*['"]?|origin\s*:\s*['"]\*['"]|allowed_origins['"\s=>]+\[\s*['"]\*['"]\s*\])/i,
    remediation:
      'Batasi Access-Control-Allow-Origin hanya ke daftar domain frontend resmi milik Anda (whitelist).',
    safeExample: `app.use(cors({ origin: ['https://domain-anda.com'], credentials: true }));`,
  },
  {
    id: 'INSECURE_COOKIE_FLAG',
    title: 'Atribut Keamanan Cookie Dimatikan (httpOnly: false / secure: false)',
    severity: 'medium',
    owasp: 'A07:2021 - Identification and Authentication Failures',
    category: 'cookie_security',
    exts: ['.js', '.mjs', '.ts', '.php'],
    regex:
      /(?:httpOnly\s*:\s*false|['"]http_only['"]\s*=>\s*false|['"]secure['"]\s*=>\s*false\b)/i,
    remediation:
      'Aktifkan flag HttpOnly, Secure, dan SameSite=Lax pada cookie sesi.',
    safeExample: `res.cookie('session', token, { httpOnly: true, secure: true, sameSite: 'lax' });`,
  },
  {
    id: 'OPEN_REDIRECT',
    title: 'Potensi Open Redirect (Redirect Langsung ke Parameter URL User)',
    severity: 'medium',
    owasp: 'A01:2021 - Broken Access Control',
    category: 'open_redirect',
    exts: ['.js', '.ts', '.php', '.py'],
    regex:
      /(?:res\.redirect\s*\(\s*req\.(?:query|body|params)\b|header\s*\(\s*['"]Location:\s*['"]\s*\.\s*\$_(?:GET|POST|REQUEST)\b|redirect\s*\(\s*\$request->(?:input|get|query)\b)/i,
    remediation:
      'Validasi URL tujuan redirect agar hanya mengizinkan path internal yang diawali `/` atau domain whitelist.',
    safeExample: `const safePath = nextPath.startsWith('/') && !nextPath.startsWith('//') ? nextPath : '/';`,
  },
  {
    id: 'MASS_ASSIGNMENT_LARAVEL',
    title: 'Potensi Mass Assignment ($request->all() langsung ke Model::create/update)',
    severity: 'medium',
    owasp: 'A01:2021 - Broken Access Control',
    category: 'access_control',
    exts: ['.php'],
    regex: /(?:::create|->update|->fill)\s*\(\s*\$request->all\s*\(\s*\)\s*\)/i,
    remediation:
      'Gunakan `$request->validated()` atau `$request->only([...])` serta definisikan `$fillable` secara ketat.',
    safeExample: `User::create($request->validated());`,
  },
  {
    id: 'LARAVEL_UNGUARDED_MODEL',
    title: 'Model Laravel Tidak Terproteksi ($guarded = [] / Model::unguard())',
    severity: 'medium',
    owasp: 'A01:2021 - Broken Access Control',
    category: 'access_control',
    exts: ['.php'],
    regex: /(?:protected\s+\$guarded\s*=\s*\[\s*\]|Model::unguard\s*\(\s*\))/i,
    remediation:
      'Ganti `protected $guarded = [];` dengan `protected $fillable = [...]` berisi kolom aman saja.',
    safeExample: `protected $fillable = ['name', 'email'];`,
  },
  {
    id: 'CSRF_EXEMPT_WILDCARD',
    title: 'Pengecualian Proteksi CSRF Terlalu Luas (Wildcard * di VerifyCsrfToken)',
    severity: 'high',
    owasp: 'A01:2021 - Broken Access Control',
    category: 'csrf',
    exts: ['.php'],
    regex: /protected\s+\$except\s*=\s*\[\s*['"]\*['"]/i,
    remediation:
      'Jangan menonaktifkan proteksi CSRF secara global (`"*"`). Kecualikan hanya endpoint webhook tertentu.',
    safeExample: `protected $except = ['webhook/payment-callback'];`,
  },
  {
    id: 'DANGEROUS_CHMOD',
    title: 'Izin File/Folder Terlalu Bebas (chmod 0777)',
    severity: 'medium',
    owasp: 'A05:2021 - Security Misconfiguration',
    category: 'misconfiguration',
    exts: ['.php', '.js', '.mjs', '.ts', '.py', '.yml', '.yaml'],
    regex: /\bchmod\s*\([^)\n]*0?777\b|\bchmod\s+(?:-R\s+)?0?777\b/i,
    remediation:
      'Gunakan izin minimal seperti `0755` untuk direktori dan `0644` untuk file.',
    safeExample: `chmod($dir, 0755);`,
  },
  {
    id: 'CONSOLE_SENSITIVE_LOG',
    title: 'Logging Data Sensitif (Password / Token / Secret) ke Console',
    severity: 'low',
    owasp: 'A09:2021 - Security Logging and Monitoring Failures',
    category: 'sensitive_logging',
    exts: ['.js', '.jsx', '.mjs', '.ts', '.tsx', '.vue'],
    regex:
      /\bconsole\.(?:log|debug|info)\s*\([^)\n]*(?:password|passwd|jwt_?secret|access_?token|api_?key|private_?key)\b/i,
    remediation:
      'Hapus console.log yang mencetak password, token, atau API key.',
    safeExample: `// Jangan cetak kredensial ke console.log()`,
  },
  {
    id: 'WEB_STORAGE_SECRET',
    title: 'Menyimpan Token / Data Sensitif di localStorage / sessionStorage',
    severity: 'low',
    owasp: 'A07:2021 - Identification and Authentication Failures',
    category: 'client_storage',
    exts: ['.js', '.jsx', '.ts', '.tsx', '.vue'],
    regex:
      /\b(?:localStorage|sessionStorage)\.setItem\s*\(\s*['"][^'"]*(?:password|secret|private_?key|api_?key)['"]/i,
    remediation:
      'Jangan simpan password, secret key, atau API key di localStorage/sessionStorage.',
    safeExample: `// Simpan kredensial rahasia hanya di backend (.env) atau HttpOnly Cookie.`,
  },
  {
    id: 'WEAK_RANDOM_TOKEN',
    title: 'Generator Acak Tidak Kriptografis (Math.random / rand) Dipakai untuk Token/OTP',
    severity: 'medium',
    owasp: 'A02:2021 - Cryptographic Failures',
    category: 'weak_crypto',
    exts: ['.js', '.mjs', '.ts', '.php'],
    regex:
      /(?:token|otp|secret|reset|verify|nonce|code)[^\n=]{0,25}=\s*[^\n;]*(?:Math\.random\s*\(\s*\)|\b(?:mt_)?rand\s*\()/i,
    remediation:
      'Gunakan `crypto.randomBytes(32)` di Node.js atau `random_bytes(32)` / `Str::random(40)` di PHP/Laravel.',
    safeExample: `const token = crypto.randomBytes(32).toString('hex');`,
  },
  {
    id: 'WEAK_BCRYPT_ROUNDS',
    title: 'Cost Factor Bcrypt Terlalu Rendah (< 8 rounds)',
    severity: 'low',
    owasp: 'A02:2021 - Cryptographic Failures',
    category: 'weak_crypto',
    exts: ['.js', '.mjs', '.ts'],
    regex: /\bbcrypt\.(?:hash|hashSync|genSalt|genSaltSync)\s*\([^)\n]*,\s*[1-7]\s*\)/i,
    remediation:
      'Gunakan cost factor bcrypt minimal 10–12 rounds.',
    safeExample: `const hash = await bcrypt.hash(password, 10);`,
  },
  {
    id: 'TARGET_BLANK_NOOPENER',
    title: 'Tautan target="_blank" Tanpa rel="noopener" (Reverse Tabnabbing)',
    severity: 'low',
    owasp: 'A05:2021 - Security Misconfiguration',
    category: 'xss',
    exts: ['.html', '.htm', '.jsx', '.tsx', '.vue', '.php'],
    regex: /<a\b[^>]*target\s*=\s*["']_blank["'](?![^>]*rel\s*=\s*["'][^"']*noopener)/i,
    remediation:
      'Tambahkan `rel="noopener noreferrer"` pada setiap tag `<a>` yang memakai `target="_blank"`.',
    safeExample: `<a href="https://example.com" target="_blank" rel="noopener noreferrer">Link</a>`,
  },
  {
    id: 'MIXED_CONTENT_HTTP',
    title: 'URL Aset Eksternal Memakai HTTP Tidak Terenkripsi (Mixed Content)',
    severity: 'low',
    owasp: 'A02:2021 - Cryptographic Failures',
    category: 'ssl_tls',
    exts: ['.html', '.htm', '.jsx', '.tsx', '.vue', '.php'],
    regex:
      /<(?:script|iframe|link)\b[^>]*(?:src|href)\s*=\s*["']http:\/\/(?!localhost|127\.0\.0\.1|192\.168\.|www\.w3\.org)/i,
    remediation:
      'Ubah URL aset eksternal dari `http://` menjadi `https://`.',
    safeExample: `<script src="https://cdn.example.com/app.js"></script>`,
  },
  {
    id: 'WEAK_DEFAULT_ENV',
    title: 'Kunci Keamanan Default/Lemah di File Konfigurasi (.env)',
    severity: 'medium',
    owasp: 'A07:2021 - Identification and Authentication Failures',
    category: 'weak_secret',
    exts: ['.env'],
    regex:
      /^\s*(?:JWT_SECRET|APP_KEY|ENCRYPTION_KEY)\s*=\s*(?:change_me|secret|123456|0123456789abcdef)/i,
    remediation:
      'Ganti kunci default dengan string acak kriptografis minimal 32 byte (`openssl rand -hex 32`).',
    safeExample: `openssl rand -hex 32`,
  },
  {
    id: 'SQL_SELECT_STAR_USERS',
    title: 'Query SELECT * pada Tabel Users (Risiko Mengikutsertakan Password Hash/Secret)',
    severity: 'low',
    owasp: 'A01:2021 - Broken Access Control',
    category: 'data_exposure',
    exts: ['.js', '.mjs', '.ts', '.php', '.py'],
    regex: /SELECT\s+\*\s+FROM\s+[`"]?users[`"]?\b/i,
    remediation:
      'Pilih kolom secara eksplisit (misal `SELECT id, name, email, role FROM users`) agar kolom sensitif tidak ikut terkirim.',
    safeExample: `SELECT id, name, email, role FROM users WHERE id = ?`,
  },
  // === v7.0 SENTINEL SAST RULES (Clean, Non-Overlapping) ===
  {
    id: 'PHP_UNSERIALIZE_INPUT',
    title: 'PHP Object Injection Berbahaya (unserialize dengan Variabel Dinamis)',
    severity: 'critical',
    owasp: 'A08:2021 - Software and Data Integrity Failures',
    category: 'deserialization',
    exts: ['.php'],
    regex: /\bunserialize\s*\(\s*\$[a-zA-Z_]/,
    remediation:
      'Ganti `unserialize()` dengan `json_decode()` yang aman, atau minimal wajibkan opsi `[\'allowed_classes\' => false]`.',
    safeExample: `$data = json_decode($payload, true);`,
  },
  {
    id: 'NODE_PATH_TRAVERSAL',
    title: 'Potensi Path Traversal (Akses File Sistem Menggunakan Input User)',
    severity: 'high',
    owasp: 'A01:2021 - Broken Access Control',
    category: 'path_traversal',
    exts: ['.js', '.mjs', '.cjs', '.ts'],
    regex:
      /\b(?:fs\.(?:readFile|readFileSync|createReadStream)|res\.(?:sendFile|download))\s*\([^)\n]*req\.(?:query|params|body)\b/,
    remediation:
      'Validasi nama file dengan `path.basename()` dan pastikan hasil `path.resolve(baseDir, file)` masih diawali `baseDir` agar penyerang tidak bisa membaca `../../.env`.',
    safeExample: `const safe = path.resolve(BASE_DIR, path.basename(req.params.file));`,
  },
  {
    id: 'LARAVEL_GET_MUTATION',
    title: 'Route GET Digunakan untuk Aksi Ubah/Hapus Data (Rentan CSRF & Prefetch)',
    severity: 'medium',
    owasp: 'A01:2021 - Broken Access Control',
    category: 'csrf',
    exts: ['.php'],
    regex: /Route::get\s*\(\s*['"][^'"]*(?:delete|destroy|remove|drop|hapus)[^'"]*['"]/i,
    remediation:
      'Gunakan `Route::delete()` atau `Route::post()` yang terlindungi token CSRF untuk setiap operasi penghapusan/perubahan data.',
    safeExample: `Route::delete('/items/{id}', [ItemController::class, 'destroy'])->middleware('auth');`,
  },
  {
    id: 'LARAVEL_ROUTE_NO_AUTH',
    title: 'Review Manual: Route Sensitif Laravel Belum Terlihat Middleware auth',
    severity: 'medium',
    owasp: 'A01:2021 - Broken Access Control',
    category: 'access_control',
    exts: ['.php'],
    regex:
      /Route::(?:delete|put|patch)\s*\(\s*['"][^'"]*(?:admin|user|users|setting|backup|role|delete|destroy)[^'"]*['"][^\n;]*(?!auth)/i,
    remediation:
      'Pastikan route ubah/hapus/admin di Laravel dibungkus `->middleware(\'auth\')` atau berada di dalam `Route::middleware(\'auth\')->group(...)`.',
    safeExample: `Route::middleware('auth:sanctum')->delete('/users/{id}', [UserController::class, 'destroy']);`,
  },
  {
    id: 'EXPRESS_MUTATION_NO_AUTH',
    title: 'Review Manual: Route Express DELETE/PUT/PATCH Belum Terlihat Middleware Auth',
    severity: 'medium',
    owasp: 'A01:2021 - Broken Access Control',
    category: 'access_control',
    exts: ['.js', '.mjs', '.cjs', '.ts'],
    regex:
      /(?:app|router)\.(?:delete|put|patch)\s*\(\s*['"][^'"]*(?:admin|user|users|setting|backup|role|logs)[^'"]*['"]\s*,(?![^\n;]*(?:auth|requireAuth|verify|protect|guard))/i,
    remediation:
      'Pasang middleware autentikasi (`requireAuth`, `verifyJwt`) sebelum handler pada route mutasi/admin atau di `router.use(requireAuth)` di atasnya.',
    safeExample: `router.delete('/users/:id', requireAuth, requireRole('admin'), deleteUser);`,
  },
  {
    id: 'CORS_ORIGIN_TRUE_CREDS',
    title: 'Konfigurasi Express CORS Berbahaya (origin: true + credentials: true)',
    severity: 'high',
    owasp: 'A05:2021 - Security Misconfiguration',
    category: 'cors',
    exts: ['.js', '.mjs', '.cjs', '.ts'],
    regex: /origin\s*:\s*true[\s\S]{0,80}credentials\s*:\s*true|credentials\s*:\s*true[\s\S]{0,80}origin\s*:\s*true/,
    remediation:
      'Ganti `origin: true` dengan array/fungsi whitelist domain frontend resmi Anda saja.',
    safeExample: `app.use(cors({ origin: ['https://domain-anda.com'], credentials: true }));`,
  },
  {
    id: 'TRUST_PROXY_WILDCARD',
    title: 'Konfigurasi Trust Proxy Wildcard (Risiko IP Spoofing & Bypass Rate-Limit)',
    severity: 'medium',
    owasp: 'A05:2021 - Security Misconfiguration',
    category: 'misconfiguration',
    exts: ['.php', '.js', '.mjs', '.ts'],
    regex: /(?:protected\s+\$proxies\s*=\s*['"]\*['"]|app\.set\s*\(\s*['"]trust proxy['"]\s*,\s*true\s*\))/,
    remediation:
      'Batasi `trust proxy` hanya ke jumlah hop proxy sebenarnya (mis. `app.set(\'trust proxy\', 1)`) atau daftar IP proxy tepercaya agar header `X-Forwarded-For` tidak bisa dipalsukan.',
    safeExample: `app.set('trust proxy', 1);`,
  },
  {
    id: 'DOCKER_EXPOSED_DB_PORT',
    title: 'Docker Compose Membuka Port Database/Redis ke Publik (0.0.0.0)',
    severity: 'high',
    owasp: 'A05:2021 - Security Misconfiguration',
    category: 'docker_security',
    exts: ['.yml', '.yaml'],
    regex: /^\s*-\s*['"]?(?:3306|5432|6379|27017):(?:3306|5432|6379|27017)['"]?/,
    remediation:
      'Bind port database hanya ke localhost (`127.0.0.1:3306:3306`) atau hapus `ports:` dan gunakan Docker internal network saja.',
    safeExample: `ports:\n  - "127.0.0.1:3306:3306"`,
  },
  {
    id: 'DOCKER_WEAK_DB_PASSWORD',
    title: 'Password Database Default/Lemah di File Docker Compose',
    severity: 'high',
    owasp: 'A07:2021 - Identification and Authentication Failures',
    category: 'weak_secret',
    exts: ['.yml', '.yaml'],
    regex:
      /(?:MYSQL_ROOT_PASSWORD|MYSQL_PASSWORD|POSTGRES_PASSWORD|DB_PASSWORD|REDIS_PASSWORD)\s*[:=]\s*['"]?(?:root|password|123456|admin|admin123|secret|rahasia)['"]?\s*$/i,
    remediation:
      'Jangan simpan password lemah di docker-compose.yml. Gunakan variabel `${DB_PASSWORD}` dari file `.env` dengan password acak kuat.',
    safeExample: `MYSQL_PASSWORD: \${DB_PASSWORD}`,
  },
  {
    id: 'DOCKERFILE_HARDCODED_SECRET',
    title: 'Secret / Password Tertanam di Layer Image Dockerfile (ENV)',
    severity: 'high',
    owasp: 'A02:2021 - Cryptographic Failures',
    category: 'hardcoded_secret',
    exts: ['dockerfile'],
    regex: /^\s*ENV\s+(?:[A-Z0-9_]*(?:PASSWORD|SECRET|API_KEY|PRIVATE_KEY|TOKEN)[A-Z0-9_]*)\s*=?\s*\S{6,}/i,
    remediation:
      'Jangan tanam secret lewat `ENV` di Dockerfile karena permanen di history image. Suntikkan saat runtime lewat `env_file: .env` di docker-compose.yml.',
    safeExample: `# Masukkan di docker-compose.yml:\nenv_file:\n  - .env`,
  },
  {
    id: 'DOCKERFILE_OLD_RUNTIME',
    title: 'Base Image Dockerfile Memakai Runtime Kedaluwarsa / EOL (Node <18 / PHP <8.1)',
    severity: 'medium',
    owasp: 'A06:2021 - Vulnerable and Outdated Components',
    category: 'docker_security',
    exts: ['dockerfile'],
    regex: /^\s*FROM\s+(?:node:(?:1[0-7]|[68])(?:\.\d+)?\b|php:(?:5|7)\.\d+)/i,
    remediation:
      'Perbarui base image Dockerfile ke versi LTS yang masih didukung penuh (Node 20/22 atau PHP 8.2/8.3) agar mendapat patch keamanan resmi.',
    safeExample: `FROM node:20-slim`,
  },
  {
    id: 'PLAINTEXT_PASSWORD_COMPARE',
    title: 'Perbandingan Password Teks Biasa (Tanpa bcrypt / password_verify)',
    severity: 'critical',
    owasp: 'A07:2021 - Identification and Authentication Failures',
    category: 'auth_bypass',
    exts: ['.php', '.js', '.mjs', '.cjs', '.ts', '.py'],
    regex:
      /(?:\$user->password|\$row\[['"]password['"]\]|user\.password(?:_hash)?)\s*(?:===?|!==?)\s*(?:\$password|\$input|req\.body\.password|password\b)/i,
    remediation:
      'Jangan pernah membandingkan password langsung dengan `===` atau `==`. Simpan hash bcrypt/Argon2 dan verifikasi dengan `password_verify()`, `Hash::check()`, atau `bcrypt.compare()`.',
    safeExample: `const ok = await bcrypt.compare(password, user.password_hash);`,
  },
  {
    id: 'LARAVEL_LOGIN_NO_THROTTLE',
    title: 'Review Manual: Route Login Laravel Belum Terlihat Middleware throttle',
    severity: 'medium',
    owasp: 'A07:2021 - Identification and Authentication Failures',
    category: 'brute_force_defense',
    exts: ['.php'],
    regex: /Route::post\s*\(\s*['"]\/(?:api\/)?login['"](?![^\n;]*throttle)/i,
    remediation:
      'Pasang middleware `->middleware(\'throttle:5,1\')` (maks 5 percobaan per menit per IP) atau RateLimiter + lockout sementara di controller login agar tahan brute-force.',
    safeExample: `Route::post('/login', [AuthController::class, 'login'])->middleware('throttle:5,1');`,
  },
  {
    id: 'NODE_LOGIN_NO_RATELIMIT',
    title: 'Review Manual: Route Login Express Belum Terlihat Rate-Limiter',
    severity: 'medium',
    owasp: 'A07:2021 - Identification and Authentication Failures',
    category: 'brute_force_defense',
    exts: ['.js', '.mjs', '.cjs', '.ts'],
    regex: /(?:app|router)\.post\s*\(\s*['"]\/(?:api\/)?login['"](?![^\n;]*(?:limit|limiter|rateLimit|throttle))/i,
    remediation:
      'Tambahkan middleware `express-rate-limit` khusus route login (mis. maks 5–10 percobaan per 15 menit per IP) serta lockout akun sementara setelah gagal berulang.',
    safeExample: `router.post('/login', loginRateLimiter, loginHandler);`,
  },
];

function redactLine(text) {
  return String(text || '')
    .replace(/(password|passwd|secret|token|api_?key|jwt_?secret)\s*([:=])\s*(['"`])[^'"`\n]{6,}\3/gi, '$1$2$3[REDACTED]$3')
    .replace(/\b(?:sk-[A-Za-z0-9]{20,}|AIza[0-9A-Za-z_-]{30,}|AKIA[0-9A-Z]{16}|ghp_[A-Za-z0-9]{20,})\b/g, '[REDACTED_KEY]');
}

function scoreToGrade(score) {
  if (score >= 90) return 'A';
  if (score >= 80) return 'B';
  if (score >= 65) return 'C';
  if (score >= 50) return 'D';
  if (score >= 35) return 'E';
  return 'F';
}

function getFileExtension(name) {
  const lower = name.toLowerCase();
  if (lower === '.env' || lower.startsWith('.env.')) return '.env';
  if (lower === '.htaccess') return '.htaccess';
  if (lower === 'dockerfile' || lower.startsWith('dockerfile.')) return 'dockerfile';
  const dot = lower.lastIndexOf('.');
  return dot >= 0 ? lower.slice(dot) : '';
}

function isScannableFileName(name) {
  const lower = name.toLowerCase();
  if (
    lower === '.env' ||
    lower === '.htaccess' ||
    lower === '.gitignore' ||
    lower === 'dockerfile' ||
    lower.startsWith('dockerfile.') ||
    lower.endsWith('.blade.php')
  ) {
    return true;
  }
  const ext = getFileExtension(name);
  return SCANNABLE_EXTENSIONS.has(ext);
}

function scanTextContent({ relPath, ext, content, findings }) {
  if (
    relPath.endsWith('codeAuditService.js') ||
    relPath.endsWith('localSastEngine.js') ||
    /(?:^|\/)tests\//i.test(relPath)
  ) {
    return { linesCount: 0, skippedMinified: false };
  }

  const lines = content.split(/\r?\n/);

  if (relPath === '.gitignore') {
    const ignoresEnv = /^\s*\.env(?:\.\*)?\s*$/m.test(content);
    if (!ignoresEnv) {
      findings.push({
        id: `GITIGNORE_ENV-${findings.length + 1}`,
        rule_id: 'GITIGNORE_MISSING_ENV',
        title: 'File .gitignore Belum Memblokir .env (Risiko Rahasia Ter-push ke Git)',
        severity: 'high',
        owasp_category: 'A05:2021 - Security Misconfiguration',
        category: 'hardcoded_secrets',
        file_path: relPath,
        line_number: 1,
        extra_lines: [],
        matched_line: '.gitignore tidak memuat baris .env',
        code_context: lines.slice(0, 3).map((l, idx) => `   ${idx + 1} | ${l}`).join('\n'),
        remediation:
          'Tambahkan `.env` dan `.env.*` ke dalam file `.gitignore` agar password database dan API key tidak pernah ikut ter-commit ke GitHub.',
        safe_example: `.env\n.env.*\n*.pem\n*.key`,
        ai_fix_prompt:
          'Tolong tambahkan .env, .env.*, *.pem, dan *.key ke dalam file .gitignore proyek saya agar file rahasia tidak ikut ter-push ke Git.',
      });
    }
    return { linesCount: lines.length, skippedMinified: false };
  }
  const avgLineLen = content.length / Math.max(1, lines.length);
  const hasHugeMinifiedLine = lines.some((l) => l.length > 1500);
  if (['.js', '.mjs', '.cjs'].includes(ext) && (avgLineLen > 250 || hasHugeMinifiedLine)) {
    return { linesCount: 0, skippedMinified: true };
  }

  const effectiveExt = relPath.endsWith('.env')
    ? '.env'
    : relPath.endsWith('.htaccess')
    ? '.htaccess'
    : ext;
  const applicableRules = LOCAL_SAST_RULES.filter((r) => r.exts.includes(effectiveExt));
  const fileRuleMap = new Map();
  let inBlockComment = false;

  for (let i = 0; i < lines.length; i += 1) {
    const lineText = lines[i];
    if (lineText.length > 1000) continue; // Lewati baris minified
    const trimmed = lineText.trim();
    if (inBlockComment) {
      if (trimmed.includes('*/')) inBlockComment = false;
      continue;
    }
    if (trimmed.startsWith('/*')) {
      if (!trimmed.includes('*/')) inBlockComment = true;
      continue;
    }
    if (!trimmed || trimmed.startsWith('//') || trimmed.startsWith('*') || trimmed.startsWith('#')) {
      continue;
    }

    const isDocMessageLine =
      /^(?:remediation|evidenceSummary|description|title|message|summary|hint|safeExample)\s*:/i.test(
        trimmed
      ) ||
      (/^['"`]/.test(trimmed) && /['"`],?$/.test(trimmed));

    for (const rule of applicableRules) {
      if (
        isDocMessageLine &&
        !['HARDCODED_SECRET', 'WEAK_DEFAULT_ENV', 'DEBUG_MODE_ENABLED'].includes(rule.id)
      ) {
        continue;
      }
      if (rule.regex.test(lineText)) {
        let effectiveSeverity = rule.severity;
        let effectiveTitle = rule.title;
        let effectiveRemediation = rule.remediation;

        // Taint-Aware Analysis (cek 8 baris konteks sebelumnya)
        if (rule.id === 'CODE_EXEC_EVAL' && !/(?:\beval\s*\(|\bnew\s+Function\s*\()/i.test(lineText)) {
          const lookbackText = lines.slice(Math.max(0, i - 8), i + 1).join('\n');
          const alreadyEscaped =
            /\bescapeshellarg\s*\(/i.test(lookbackText) ||
            /\bescapeshellcmd\s*\(/i.test(lookbackText);
          const hasDirectUserInput =
            /(?:\$_(?:GET|POST|REQUEST|COOKIE)\b|\$request->(?:input|get|query|post|all)\b|req\.(?:body|query|params)\b)/i.test(
              lookbackText
            );

          if (alreadyEscaped && !hasDirectUserInput) {
            continue;
          }
          if (!hasDirectUserInput) {
            effectiveSeverity = 'low';
            effectiveTitle = 'Review Manual: Perintah Shell Menggunakan Variabel Internal';
            effectiveRemediation =
              'Wajar pada aplikasi Server Panel/Admin CLI. Pastikan semua variabel yang masuk ke shell_exec/exec berasal dari whitelist server (bukan input bebas user) dan bungkus argumen dengan escapeshellarg().';
          }
        }

        const lineNumber = i + 1;
        const existingForFile = fileRuleMap.get(rule.id);
        if (existingForFile) {
          existingForFile.extra_lines.push(lineNumber);
          if (effectiveSeverity === 'critical' && existingForFile.severity !== 'critical') {
            existingForFile.severity = 'critical';
            existingForFile.title = effectiveTitle;
          }
          break;
        }

        const contextStart = Math.max(0, i - 1);
        const contextEnd = Math.min(lines.length - 1, i + 2);
        const snippetLines = [];
        for (let ln = contextStart; ln <= contextEnd; ln += 1) {
          const prefix = ln === i ? '>> ' : '   ';
          snippetLines.push(`${prefix}${ln + 1} | ${redactLine(lines[ln]).slice(0, 220)}`);
        }

        const safeMatched = redactLine(trimmed).slice(0, 200);
        const findingObj = {
          id: `${rule.id}-${findings.length + 1}`,
          rule_id: rule.id,
          title: effectiveTitle,
          severity: effectiveSeverity,
          owasp_category: rule.owasp,
          category: rule.category,
          file_path: relPath,
          line_number: lineNumber,
          extra_lines: [],
          matched_line: safeMatched,
          code_context: snippetLines.join('\n'),
          remediation: effectiveRemediation,
          safe_example: rule.safeExample,
        };

        fileRuleMap.set(rule.id, findingObj);
        findings.push(findingObj);
        break;
      }
    }
  }

  for (const f of fileRuleMap.values()) {
    const allLinesLabel = f.extra_lines.length
      ? `${f.line_number} (dan baris ${f.extra_lines.slice(0, 6).join(', ')})`
      : `${f.line_number}`;
    if (f.extra_lines.length) {
      f.title = `${f.title} (${1 + f.extra_lines.length} lokasi di file ini)`;
    }
    f.ai_fix_prompt =
      `Tolong perbaiki celah keamanan di file \`${f.file_path}\` pada baris ${allLinesLabel}:\n` +
      `- Temuan : ${f.title} (${f.owasp_category})\n` +
      `- Kode   : ${f.matched_line}\n` +
      `- Arahan : ${f.remediation}`;
  }

  return { linesCount: lines.length, skippedMinified: false };
}

function extractManifestDeps(relPath, content, depsMap) {
  const lower = relPath.toLowerCase();
  const depth = relPath.split('/').length - 1;
  if (depth > 2) return;

  const addDep = (ecosystem, name, rawVer) => {
    if (!name || name === 'php' || name.startsWith('ext-') || name.startsWith('lib-')) return;
    const match = String(rawVer || '').match(/(\d+\.\d+(?:\.\d+)?)/);
    if (!match) return;
    const parts = match[1].split('.');
    const version = parts.length === 2 ? `${parts[0]}.${parts[1]}.0` : match[1];
    const key = `${ecosystem}::${name.toLowerCase()}`;
    if (!depsMap.has(key)) {
      depsMap.set(key, { ecosystem, name, version, manifest: relPath });
    }
  };

  try {
    if (lower.endsWith('composer.lock')) {
      const lock = JSON.parse(content);
      for (const p of [...(lock.packages || []), ...(lock['packages-dev'] || [])]) {
        addDep('Packagist', p.name, p.version);
      }
    } else if (lower.endsWith('composer.json')) {
      const cj = JSON.parse(content);
      for (const [n, v] of Object.entries(cj.require || {})) {
        addDep('Packagist', n, v);
      }
    } else if (lower.endsWith('package.json')) {
      const pj = JSON.parse(content);
      for (const [n, v] of Object.entries({ ...(pj.dependencies || {}), ...(pj.devDependencies || {}) })) {
        addDep('npm', n, v);
      }
    }
  } catch {
    // abaikan manifest JSON tidak valid
  }
}

export function buildLocalMasterPrompt({ projectPath, score, grade, findings = [], cveVulnerabilities = [] }) {
  if (!findings.length && !cveVulnerabilities.length) {
    return `Audit kodingan lokal (SAST + CVE) pada proyek ${projectPath} menghasilkan skor ${score}/100 (Grade ${grade}) tanpa temuan pola kerentanan statis maupun paket CVE rentan.`;
  }
  const sections = [
    `Tolong perbaiki celah keamanan kodingan & paket rentan (CVE) hasil audit SAST BugScoutWeb pada proyek lokal saya (${projectPath}).`,
    `Skor keamanan kodingan saat ini: ${score}/100 (Grade ${grade}), total ${findings.length} celah kode & ${cveVulnerabilities.length} paket CVE rentan.`,
    '',
    'Instruksi untuk AI:',
    '1. Buka setiap file pada nomor baris yang tercantum di bawah dan perbaiki celah keamanannya.',
    '2. Untuk paket npm/Composer yang memiliki CVE, perbarui ke versi aman yang disarankan.',
    '3. Setelah selesai, rangkum daftar file & paket yang diperbarui agar saya bisa audit ulang.',
  ];
  if (findings.length) {
    sections.push(
      '',
      `=== DAFTAR CELAH KODINGAN (${findings.length} TEMUAN) ===`,
      '',
      findings
        .slice(0, 40)
        .map(
          (f, idx) =>
            `${idx + 1}. [${f.severity.toUpperCase()}] ${f.title}\n` +
            `   - File & Baris : ${f.file_path} (Baris ${f.line_number})\n` +
            `   - OWASP        : ${f.owasp_category}\n` +
            `   - Potongan Kode: ${f.matched_line}\n` +
            `   - Perbaikan    : ${f.remediation}`
        )
        .join('\n\n')
    );
  }
  if (cveVulnerabilities.length) {
    sections.push(
      '',
      `=== PAKET / LIBRARY RENTAN CVE (${cveVulnerabilities.length} PAKET) ===`,
      '',
      cveVulnerabilities
        .slice(0, 20)
        .map(
          (c, idx) =>
            `${idx + 1}. [${String(c.severity || 'medium').toUpperCase()} | ${c.cve_id}] ${c.package_name}@${c.installed_version} (${c.ecosystem})\n` +
            `   - Manifest    : ${c.manifest}\n` +
            `   - Ringkasan   : ${c.summary}\n` +
            `   - Versi Aman  : ${c.fixed_version || 'Terbaru'}\n` +
            `   - Perintah Fix: ${c.update_command}`
        )
        .join('\n\n')
    );
  }
  return sections.join('\n');
}

function finalizeAuditResult({
  projectName,
  projectPath,
  filesScanned,
  skippedCompiledFiles = 0,
  linesScanned,
  findings,
  extractedDependencies = [],
}) {
  const severityOrder = { critical: 0, high: 1, medium: 2, low: 3 };
  findings.sort((a, b) => severityOrder[a.severity] - severityOrder[b.severity]);

  const counts = {
    critical: findings.filter((f) => f.severity === 'critical').length,
    high: findings.filter((f) => f.severity === 'high').length,
    medium: findings.filter((f) => f.severity === 'medium').length,
    low: findings.filter((f) => f.severity === 'low').length,
  };

  const deduction = counts.critical * 20 + counts.high * 10 + counts.medium * 4 + counts.low * 2;
  const score = Math.max(0, Math.min(100, 100 - deduction));
  const grade = scoreToGrade(score);

  const masterPrompt = !findings.length
    ? `Audit kodingan lokal (SAST) pada proyek ${projectPath} menghasilkan skor ${score}/100 (Grade ${grade}) tanpa temuan pola kerentanan statis.`
    : [
        `Tolong perbaiki celah keamanan kodingan hasil SAST BugScoutWeb pada proyek lokal saya (${projectPath}).`,
        `Skor keamanan kodingan saat ini: ${score}/100 (Grade ${grade}), total ${findings.length} temuan.`,
        '',
        'Instruksi untuk AI:',
        '1. Buka setiap file pada nomor baris yang tercantum di bawah.',
        '2. Perbaiki langsung celah keamanannya tanpa merusak logika bisnis yang ada.',
        '3. Setelah selesai, rangkum daftar file yang diperbaiki agar saya bisa audit ulang.',
        '',
        `=== DAFTAR CELAH KODINGAN (${findings.length} TEMUAN) ===`,
        '',
        findings
          .slice(0, 40)
          .map(
            (f, idx) =>
              `${idx + 1}. [${f.severity.toUpperCase()}] ${f.title}\n` +
              `   - File & Baris : ${f.file_path} (Baris ${f.line_number})\n` +
              `   - OWASP        : ${f.owasp_category}\n` +
              `   - Potongan Kode: ${f.matched_line}\n` +
              `   - Perbaikan    : ${f.remediation}`
          )
          .join('\n\n'),
      ].join('\n');

  return {
    sourceType: 'local_laptop',
    projectName,
    projectPath,
    scannedAt: new Date().toISOString(),
    rulesCount: LOCAL_SAST_RULES.length,
    summary: {
      filesScanned,
      skippedCompiledFiles,
      linesScanned,
      totalFindings: findings.length,
      cveCheckedCount: 0,
      cveCount: 0,
      score,
      grade,
      severityBreakdown: counts,
    },
    findings,
    extractedDependencies: extractedDependencies.slice(0, 120),
    cveAudit: { checkedCount: 0, vulnerabilities: [] },
    aiFixPrompt: masterPrompt,
  };
}

const GENERIC_SUBFOLDER_NAMES = new Set([
  'backend',
  'frontend',
  'server',
  'client',
  'web',
  'api',
  'app',
  'src',
  'admin',
  'portal',
  'worker',
  'mobile',
]);

function cleanDetectedProjectName(raw) {
  const s = String(raw || '')
    .replace(/^@[^/]+\//, '')
    .replace(/^["']|["']$/g, '')
    .trim();
  if (!s) return '';
  if (/^(laravel|laravel\/laravel|app|my-app|vite-project|react-app|project|backend|frontend|server|client|api)$/i.test(s)) {
    return '';
  }
  const stripped = s
    .replace(/^(db_|projek_|projeck_|project_)/i, '')
    .replace(/[-_ ](backend|frontend|server|client|web|api|worker|app|admin)$/i, '')
    .trim();
  return stripped || s;
}

function captureProjectHints(relPath, content, hints) {
  const depth = relPath.split('/').length - 1;
  if (depth > 1) return;
  const lower = relPath.toLowerCase();

  try {
    if (lower.endsWith('package.json') && !hints.pkgName) {
      const pkg = JSON.parse(content);
      const cleaned = cleanDetectedProjectName(pkg.name);
      if (cleaned) hints.pkgName = cleaned;
    } else if (lower.endsWith('composer.json') && !hints.composerName) {
      const comp = JSON.parse(content);
      const cleaned = cleanDetectedProjectName(comp.name);
      if (cleaned) hints.composerName = cleaned;
    } else if (lower === '.env' || lower.endsWith('/.env')) {
      const appName = content.match(/^\s*APP_NAME\s*=\s*(.+)$/m)?.[1];
      const dbName = content.match(/^\s*(?:DB_DATABASE|DB_NAME)\s*=\s*(.+)$/m)?.[1];
      if (appName && !hints.envAppName) {
        const cleaned = cleanDetectedProjectName(appName);
        if (cleaned) hints.envAppName = cleaned;
      }
      if (dbName && !hints.envDbName) {
        const cleaned = cleanDetectedProjectName(dbName);
        if (cleaned) hints.envDbName = cleaned;
      }
    } else if (lower === 'readme.md' && !hints.readmeTitle) {
      const h1 = content.match(/^#\s+([^\r\n#]{2,50})/m)?.[1];
      if (h1) {
        const cleaned = cleanDetectedProjectName(h1.replace(/[^\w\s.-]/g, '').trim());
        if (cleaned) hints.readmeTitle = cleaned;
      }
    }
  } catch {
    // abaikan error parsing metadata
  }
}

function resolveLocalProjectIdentity(folderName, hints = {}, manualLabel = '', topSubdirs = []) {
  const cleanFolder = String(folderName || 'Proyek_Lokal').trim();
  const manual = String(manualLabel || '').trim();
  const detectedParent =
    manual ||
    hints.pkgName ||
    hints.envAppName ||
    hints.composerName ||
    hints.envDbName ||
    hints.readmeTitle ||
    '';

  const isGenericFolder = GENERIC_SUBFOLDER_NAMES.has(cleanFolder.toLowerCase());
  const hasDistinctParent =
    detectedParent &&
    detectedParent.toLowerCase() !== cleanFolder.toLowerCase() &&
    (Boolean(manual) || isGenericFolder);

  if (hasDistinctParent) {
    return {
      projectName: `${detectedParent} / ${cleanFolder}`,
      projectPath: `Lokal Laptop: ${detectedParent} → ${cleanFolder}`,
    };
  }

  const notableSubs = topSubdirs
    .filter((d) => GENERIC_SUBFOLDER_NAMES.has(d.toLowerCase()))
    .slice(0, 4);

  return {
    projectName: cleanFolder,
    projectPath: notableSubs.length
      ? `Lokal Laptop: ${cleanFolder} (${notableSubs.join(', ')})`
      : `Lokal Laptop: ${cleanFolder}`,
  };
}

/**
 * Scan folder lokal menggunakan File System Access API (showDirectoryPicker) — 100% instan, ZERO upload!
 */
export async function scanLocalDirectoryHandle(
  dirHandle,
  onProgress = () => {},
  manualProjectLabel = ''
) {
  const findings = [];
  const depsMap = new Map();
  const hints = {};
  const topSubdirs = [];
  let filesScanned = 0;
  let skippedCompiledFiles = 0;
  let linesScanned = 0;

  async function walk(handle, prefix = '') {
    if (filesScanned >= MAX_FILES) return;
    for await (const [name, entry] of handle.entries()) {
      if (filesScanned >= MAX_FILES) break;

      if (entry.kind === 'directory') {
        if (IGNORED_DIRS.has(name)) continue;
        if (!prefix) topSubdirs.push(name);
        await walk(entry, prefix ? `${prefix}/${name}` : name);
      } else if (entry.kind === 'file') {
        const relPath = prefix ? `${prefix}/${name}` : name;
        const lowerName = name.toLowerCase();
        if (lowerName === 'readme.md' && !prefix) {
          try {
            const f = await entry.getFile();
            if (f.size <= 64 * 1024) captureProjectHints(relPath, await f.text(), hints);
          } catch {
            // ignore
          }
          continue;
        }
        if (lowerName === 'composer.lock') {
          try {
            const f = await entry.getFile();
            if (f.size <= 3 * 1024 * 1024) {
              extractManifestDeps(relPath, await f.text(), depsMap);
            }
          } catch {
            // ignore
          }
          continue;
        }
        if (isCompiledOrMinifiedPath(relPath)) {
          skippedCompiledFiles += 1;
          continue;
        }
        if (!isScannableFileName(name)) continue;
        try {
          const file = await entry.getFile();
          if (file.size > MAX_FILE_BYTES) continue;
          const content = await file.text();
          if (lowerName === 'package.json' || lowerName === 'composer.json' || lowerName === '.env') {
            captureProjectHints(relPath, content, hints);
          }
          if (lowerName === 'package.json' || lowerName === 'composer.json') {
            extractManifestDeps(relPath, content, depsMap);
          }
          const res = scanTextContent({
            relPath,
            ext: getFileExtension(name),
            content,
            findings,
          });
          if (res.skippedMinified) {
            skippedCompiledFiles += 1;
          } else {
            filesScanned += 1;
            linesScanned += res.linesCount;
          }
          if ((filesScanned + skippedCompiledFiles) % 10 === 0) {
            onProgress({ filesScanned, skippedCompiledFiles, linesScanned, currentFile: relPath });
          }
        } catch {
          // lewati file yang tidak dapat dibaca
        }
      }
    }
  }

  await walk(dirHandle, '');
  onProgress({ filesScanned, skippedCompiledFiles, linesScanned, currentFile: 'Selesai' });

  const identity = resolveLocalProjectIdentity(
    dirHandle.name,
    hints,
    manualProjectLabel,
    topSubdirs
  );

  return finalizeAuditResult({
    projectName: identity.projectName,
    projectPath: identity.projectPath,
    filesScanned,
    skippedCompiledFiles,
    linesScanned,
    findings,
    extractedDependencies: Array.from(depsMap.values()),
  });
}

/**
 * Fallback scan dari <input type="file" webkitdirectory /> — tetap 100% di browser, ZERO upload!
 */
export async function scanLocalFileList(
  fileList,
  onProgress = () => {},
  manualProjectLabel = ''
) {
  const files = Array.from(fileList || []);
  const findings = [];
  const depsMap = new Map();
  const hints = {};
  const topSubdirsSet = new Set();
  let filesScanned = 0;
  let skippedCompiledFiles = 0;
  let linesScanned = 0;

  const firstRel = files[0]?.webkitRelativePath || '';
  const rootFolderName = firstRel.includes('/') ? firstRel.split('/')[0] : 'Proyek_Lokal';

  for (const file of files) {
    if (filesScanned >= MAX_FILES) break;
    const rawRel = file.webkitRelativePath || file.name;
    const pathParts = rawRel.split('/');
    if (pathParts.some((seg) => IGNORED_DIRS.has(seg))) continue;
    if (pathParts.length > 2) topSubdirsSet.add(pathParts[1]);
    const relPath = pathParts.length > 1 ? pathParts.slice(1).join('/') : rawRel;
    const lowerName = file.name.toLowerCase();
    if (lowerName === 'readme.md' && !relPath.includes('/')) {
      try {
        if (file.size <= 64 * 1024) captureProjectHints(relPath, await file.text(), hints);
      } catch {
        // ignore
      }
      continue;
    }
    if (lowerName === 'composer.lock') {
      try {
        if (file.size <= 3 * 1024 * 1024) {
          extractManifestDeps(relPath, await file.text(), depsMap);
        }
      } catch {
        // ignore
      }
      continue;
    }
    if (isCompiledOrMinifiedPath(relPath)) {
      skippedCompiledFiles += 1;
      continue;
    }
    if (!isScannableFileName(file.name)) continue;
    if (file.size > MAX_FILE_BYTES) continue;

    try {
      const content = await file.text();
      if (lowerName === 'package.json' || lowerName === 'composer.json' || lowerName === '.env') {
        captureProjectHints(relPath, content, hints);
      }
      if (lowerName === 'package.json' || lowerName === 'composer.json') {
        extractManifestDeps(relPath, content, depsMap);
      }
      const res = scanTextContent({
        relPath,
        ext: getFileExtension(file.name),
        content,
        findings,
      });
      if (res.skippedMinified) {
        skippedCompiledFiles += 1;
      } else {
        filesScanned += 1;
        linesScanned += res.linesCount;
      }
      if ((filesScanned + skippedCompiledFiles) % 10 === 0) {
        onProgress({ filesScanned, skippedCompiledFiles, linesScanned, currentFile: relPath });
      }
    } catch {
      // skip unreadable file
    }
  }

  const identity = resolveLocalProjectIdentity(
    rootFolderName,
    hints,
    manualProjectLabel,
    Array.from(topSubdirsSet)
  );

  return finalizeAuditResult({
    projectName: identity.projectName,
    projectPath: identity.projectPath,
    filesScanned,
    skippedCompiledFiles,
    linesScanned,
    findings,
    extractedDependencies: Array.from(depsMap.values()),
  });
}
