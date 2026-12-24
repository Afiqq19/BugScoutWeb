import fs from 'node:fs/promises';
import path from 'node:path';
import { redactSensitiveText } from '../utils/redactor.js';
import { scoreToGrade } from '../utils/scoring.js';

const IGNORED_DIRS = new Set([
  'node_modules',
  '.git',
  'vendor',
  'dist',
  'build',
  '.next',
  '.nuxt',
  'storage',
  'coverage',
  '__pycache__',
  '.venv',
  'venv',
  '.idea',
  '.vscode',
]);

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

const MAX_FILE_BYTES = 512 * 1024; // 512 KB per file
const MAX_FILES = 600;

/**
 * 16 Aturan Audit Kodingan (SAST) dipetakan ke OWASP Top 10 (2021).
 * Setiap temuan menunjuk nama file, nomor baris persis, potongan kode, dan perbaikan aman.
 */
const SAST_RULES = [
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
    id: 'XSS_DANGEROUS_HTML',
    title: 'Potensi Cross-Site Scripting (XSS) via Injeksi HTML Mentah',
    severity: 'high',
    owasp: 'A03:2021 - Injection',
    category: 'xss',
    exts: ['.js', '.jsx', '.ts', '.tsx', '.vue', '.html', '.php'],
    regex:
      /(?:dangerouslySetInnerHTML\s*=\s*\{\{|innerHTML\s*=|outerHTML\s*=|document\.write\s*\(|\{!!\s*\$|echo\s+\$_(?:GET|POST|REQUEST)\b)/i,
    remediation:
      'Hindari merender HTML mentah dari input pengguna. Gunakan escaping otomatis framework (React `{text}`, Blade `{{ $var }}`, PHP `htmlspecialchars($val, ENT_QUOTES, "UTF-8")`) atau sanitasi dengan DOMPurify.',
    safeExample: `// PHP:\necho htmlspecialchars($input, ENT_QUOTES, 'UTF-8');\n// React:\n<div>{userText}</div> // otomatis ter-escape`,
  },
  {
    id: 'CODE_EXEC_EVAL',
    title: 'Eksekusi Kode / Perintah Berbahaya (eval / shell_exec / exec)',
    severity: 'critical',
    owasp: 'A03:2021 - Injection',
    category: 'command_injection',
    exts: ['.js', '.mjs', '.cjs', '.ts', '.php', '.py'],
    regex:
      /(?:(?<![$.])\beval\s*\(|\bnew\s+Function\s*\(|\b(?:shell_exec|passthru|proc_open)\s*\(|\bchild_process\.(?:exec|execSync)\s*\(|\bos\.system\s*\()/i,
    remediation:
      'Hindari penggunaan eval() atau eksekusi shell dengan string dinamis. Jika terpaksa menjalankan proses sistem, gunakan execFile/spawn dengan daftar argumen statis tanpa shell.',
    safeExample: `// Aman (tanpa shell interpolation):\nimport { execFile } from 'node:child_process';\nexecFile('git', ['status'], callback);`,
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
      'Jangan pernah memasukkan parameter user langsung ke include/require/file_get_contents. Gunakan whitelist halaman/file yang diizinkan.',
    safeExample: `// Aman (Whitelist):\n$allowed = ['home' => 'pages/home.php', 'about' => 'pages/about.php'];\n$page = $allowed[$_GET['page'] ?? 'home'] ?? 'pages/home.php';\ninclude $page;`,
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
      'Pindahkan seluruh API key, JWT secret, dan password ke file environment (.env) yang tidak di-commit ke Git, lalu segera rotasi kredensial yang sudah terlanjur tertulis di kode.',
    safeExample: `// Aman:\nconst apiKey = process.env.GEMINI_API_KEY;`,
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
      'Jangan gunakan MD5 atau SHA1 untuk hashing password karena sangat mudah dibobol. Gunakan bcrypt, Argon2id, atau PHP password_hash($pwd, PASSWORD_ARGON2ID).',
    safeExample: `// PHP:\n$hash = password_hash($password, PASSWORD_BCRYPT);\n// Node.js:\nconst hash = await bcrypt.hash(password, 10);`,
  },
  {
    id: 'INSECURE_DESERIALIZE',
    title: 'Potensi Insecure Deserialization (unserialize / pickle.loads / yaml.load)',
    severity: 'critical',
    owasp: 'A08:2021 - Software and Data Integrity Failures',
    category: 'deserialization',
    exts: ['.php', '.py'],
    regex: /(?:\bunserialize\s*\(\s*\$_(?:GET|POST|REQUEST|COOKIE)|\bpickle\.loads\s*\(|\byaml\.load\s*\([^)\n]*(?!SafeLoader))/i,
    remediation:
      'Gunakan format pertukaran data yang aman seperti JSON (`json_decode` / `json.loads`) atau `yaml.safe_load()`.',
    safeExample: `// Aman:\n$data = json_decode($payload, true, 512, JSON_THROW_ON_ERROR);`,
  },
  {
    id: 'SSL_VERIFY_DISABLED',
    title: 'Validasi Sertifikat SSL/TLS Dinonaktifkan di Kode',
    severity: 'high',
    owasp: 'A02:2021 - Cryptographic Failures',
    category: 'ssl_tls',
    exts: ['.js', '.mjs', '.ts', '.php', '.py'],
    regex:
      /(?:NODE_TLS_REJECT_UNAUTHORIZED\s*=\s*['"]?0|CURLOPT_SSL_VERIFYPEER\s*,\s*(?:false|0)|verify\s*=\s*False\b)/i,
    remediation:
      'Jangan menonaktifkan verifikasi sertifikat SSL/TLS pada client HTTP di produksi karena membuka serangan Man-in-the-Middle (MitM).',
    safeExample: `// Aman:\ncurl_setopt($ch, CURLOPT_SSL_VERIFYPEER, true);`,
  },
  {
    id: 'DEBUG_MODE_ENABLED',
    title: 'Mode Debug Aktif (APP_DEBUG / display_errors) — Risiko Kebocoran Stack Trace',
    severity: 'medium',
    owasp: 'A05:2021 - Security Misconfiguration',
    category: 'misconfiguration',
    exts: ['.env', '.php', '.py', '.yml', '.yaml'],
    regex: /(?:^\s*APP_DEBUG\s*=\s*true\b|^\s*DEBUG\s*=\s*True\b|ini_set\s*\(\s*['"]display_errors['"]\s*,\s*['"]?1)/i,
    remediation:
      'Pastikan APP_DEBUG=false dan display_errors=0 di server produksi agar stack trace, query SQL, dan variabel server tidak bocor ke publik.',
    safeExample: `# Produksi (.env)\nAPP_ENV=production\nAPP_DEBUG=false`,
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
      'Hapus seluruh pemanggilan phpinfo() sebelum deploy ke produksi karena menampilkan seluruh environment & konfigurasi server.',
    safeExample: `// Hapus baris phpinfo(); dari file produksi.`,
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
      'Batasi Access-Control-Allow-Origin hanya ke daftar domain frontend resmi milik Anda (whitelist), terutama jika API menggunakan cookie atau token autentikasi.',
    safeExample: `// Express.js Aman:\napp.use(cors({ origin: ['https://domain-anda.com'], credentials: true }));`,
  },
  {
    id: 'INSECURE_COOKIE_FLAG',
    title: 'Atribut Keamanan Cookie Dimatikan (httpOnly: false / secure: false)',
    severity: 'medium',
    owasp: 'A07:2021 - Identification and Authentication Failures',
    category: 'cookie_security',
    exts: ['.js', '.mjs', '.ts', '.php'],
    regex: /(?:httpOnly\s*:\s*false|['"]http_only['"]\s*=>\s*false|['"]secure['"]\s*=>\s*false\b)/i,
    remediation:
      'Aktifkan flag HttpOnly, Secure, dan SameSite=Lax pada cookie sesi agar tidak dapat dibaca oleh JavaScript (XSS).',
    safeExample: `// Aman:\nres.cookie('session', token, { httpOnly: true, secure: true, sameSite: 'lax' });`,
  },
  {
    id: 'OPEN_REDIRECT',
    title: 'Potensi Open Redirect (Redirect Langsung ke Parameter URL User)',
    severity: 'medium',
    owasp: 'A01:2021 - Broken Access Control',
    category: 'open_redirect',
    exts: ['.js', '.ts', '.php', '.py'],
    regex:
      /(?:res\.redirect\s*\(\s*req\.(?:query|body|params)\b|header\s*\(\s*['"]Location:\s*['"]\s*\.\s*\$_(?:GET|POST|REQUEST)\b)/i,
    remediation:
      'Validasi URL tujuan redirect agar hanya mengizinkan path internal yang diawali `/` atau domain yang ada pada whitelist.',
    safeExample: `// Aman:\nconst nextPath = String(req.query.next || '/');\nconst safePath = nextPath.startsWith('/') && !nextPath.startsWith('//') ? nextPath : '/';\nres.redirect(safePath);`,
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
      'Gunakan `$request->validated()` atau `$request->only([...])` serta definisikan `$fillable` secara ketat agar penyerang tidak bisa menyisipkan field sensitif seperti `role` atau `is_admin`.',
    safeExample: `// Laravel Aman:\n$validated = $request->validate(['name' => 'required|string', 'email' => 'required|email']);\nUser::create($validated);`,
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
      'Ganti kunci default dengan string acak kriptografis minimal 32 byte (contoh: `node -e "console.log(require(\'crypto\').randomBytes(32).toString(\'hex\'))"`).',
    safeExample: `# Generate key acak aman:\nnode -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`,
  },
];

async function collectFiles(rootDir, currentDir, bucket) {
  if (bucket.length >= MAX_FILES) return;
  let entries;
  try {
    entries = await fs.readdir(currentDir, { withFileTypes: true });
  } catch {
    return;
  }

  for (const entry of entries) {
    if (bucket.length >= MAX_FILES) break;
    const fullPath = path.join(currentDir, entry.name);

    if (entry.isDirectory()) {
      if (IGNORED_DIRS.has(entry.name)) continue;
      await collectFiles(rootDir, fullPath, bucket);
    } else if (entry.isFile()) {
      const ext = path.extname(entry.name).toLowerCase();
      const lowerName = entry.name.toLowerCase();
      if (
        SCANNABLE_EXTENSIONS.has(ext) ||
        lowerName === '.env' ||
        lowerName === '.htaccess' ||
        lowerName.endsWith('.blade.php')
      ) {
        bucket.push({ fullPath, relPath: path.relative(rootDir, fullPath).replace(/\\/g, '/'), ext: ext || lowerName });
      }
    }
  }
}

export function buildCodeAuditMasterPrompt({ projectPath, score, grade, findings = [] }) {
  if (!findings.length) {
    return `Audit kodingan (SAST) pada proyek ${projectPath} menghasilkan skor ${score}/100 (Grade ${grade}) tanpa temuan pola kerentanan statis. Tolong lakukan review manual pada kontrol otorisasi dan validasi input pada endpoint sensitif.`;
  }

  const list = findings
    .slice(0, 30)
    .map(
      (f, idx) =>
        `${idx + 1}. [${f.severity.toUpperCase()}] ${f.title}\n` +
        `   - File & Baris : ${f.file_path} (Baris ${f.line_number})\n` +
        `   - OWASP        : ${f.owasp_category}\n` +
        `   - Potongan Kode: ${f.matched_line}\n` +
        `   - Perbaikan    : ${f.remediation}`
    )
    .join('\n\n');

  return [
    `Tolong perbaiki celah keamanan kodingan hasil SAST BugScoutWeb pada proyek saya (${projectPath}).`,
    `Skor keamanan kodingan saat ini: ${score}/100 (Grade ${grade}), total ${findings.length} temuan.`,
    '',
    'Instruksi untuk AI:',
    '1. Buka setiap file pada nomor baris yang tercantum di bawah.',
    '2. Perbaiki langsung celah keamanannya tanpa merusak logika bisnis yang ada.',
    '3. Setelah selesai, rangkum daftar file yang diperbaiki agar saya bisa audit ulang.',
    '',
    `=== DAFTAR CELAH KODINGAN (${findings.length} TEMUAN) ===`,
    '',
    list,
  ].join('\n');
}

export async function listSiblingWorkspaces(baseDir) {
  const results = [];
  try {
    const entries = await fs.readdir(baseDir, { withFileTypes: true });
    for (const entry of entries) {
      if (!entry.isDirectory() || entry.name.startsWith('.')) continue;
      results.push({
        name: entry.name,
        path: path.join(baseDir, entry.name),
      });
    }
  } catch {
    // ignore if baseDir unreadable
  }
  return results.sort((a, b) => a.name.localeCompare(b.name));
}

export async function runSourceCodeAudit(projectPath) {
  const resolvedRoot = path.resolve(String(projectPath || '').trim());
  const stat = await fs.stat(resolvedRoot).catch(() => null);
  if (!stat || !stat.isDirectory()) {
    throw new Error(`Folder proyek tidak ditemukan: ${resolvedRoot}`);
  }

  const files = [];
  await collectFiles(resolvedRoot, resolvedRoot, files);

  const findings = [];
  let totalLinesScanned = 0;
  let scannedFilesCount = 0;

  for (const file of files) {
    const fStat = await fs.stat(file.fullPath).catch(() => null);
    if (!fStat || fStat.size > MAX_FILE_BYTES) continue;

    // Jangan flag rule definition di file SAST scanner sendiri agar bebas false-positive
    if (file.relPath.endsWith('codeAuditService.js') || file.relPath.includes('/tests/')) {
      continue;
    }

    const content = await fs.readFile(file.fullPath, 'utf8').catch(() => null);
    if (content === null) continue;

    scannedFilesCount += 1;
    const lines = content.split(/\r?\n/);
    totalLinesScanned += lines.length;

    const effectiveExt = file.relPath.endsWith('.env')
      ? '.env'
      : file.relPath.endsWith('.htaccess')
      ? '.htaccess'
      : file.ext;

    const applicableRules = SAST_RULES.filter((r) => r.exts.includes(effectiveExt));

    for (let i = 0; i < lines.length; i += 1) {
      const lineText = lines[i];
      const trimmed = lineText.trim();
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
          const lineNumber = i + 1;
          const contextStart = Math.max(0, i - 1);
          const contextEnd = Math.min(lines.length - 1, i + 2);
          const snippetLines = [];
          for (let ln = contextStart; ln <= contextEnd; ln += 1) {
            const prefix = ln === i ? '>> ' : '   ';
            snippetLines.push(`${prefix}${ln + 1} | ${redactSensitiveText(lines[ln]).slice(0, 220)}`);
          }

          const safeMatched = redactSensitiveText(trimmed).slice(0, 200);
          const findingObj = {
            id: `${rule.id}-${findings.length + 1}`,
            rule_id: rule.id,
            title: rule.title,
            severity: rule.severity,
            owasp_category: rule.owasp,
            category: rule.category,
            file_path: file.relPath,
            absolute_path: file.fullPath,
            line_number: lineNumber,
            matched_line: safeMatched,
            code_context: snippetLines.join('\n'),
            remediation: rule.remediation,
            safe_example: rule.safeExample,
          };

          findingObj.ai_fix_prompt =
            `Tolong perbaiki celah keamanan di file \`${findingObj.file_path}\` pada baris ${lineNumber}:\n` +
            `- Temuan : ${findingObj.title} (${findingObj.owasp_category})\n` +
            `- Kode   : ${safeMatched}\n` +
            `- Arahan : ${findingObj.remediation}`;

          findings.push(findingObj);
          break; // maks 1 temuan rule per baris agar rapi
        }
      }
    }
  }

  // Sortir berdasarkan tingkat risiko
  const order = { critical: 0, high: 1, medium: 2, low: 3 };
  findings.sort((a, b) => (order[a.severity] ?? 9) - (order[b.severity] ?? 9));

  const counts = {
    critical: findings.filter((f) => f.severity === 'critical').length,
    high: findings.filter((f) => f.severity === 'high').length,
    medium: findings.filter((f) => f.severity === 'medium').length,
    low: findings.filter((f) => f.severity === 'low').length,
  };

  // Hitung skor keamanan kodingan (0-100)
  const deduction =
    counts.critical * 20 + counts.high * 10 + counts.medium * 4 + counts.low * 1.5;
  const score = Math.round(Math.max(0, Math.min(100, 100 - deduction)));
  const grade = scoreToGrade(score);

  const aiFixPrompt = buildCodeAuditMasterPrompt({
    projectPath: resolvedRoot,
    score,
    grade,
    findings,
  });

  return {
    projectPath: resolvedRoot,
    projectName: path.basename(resolvedRoot),
    scannedAt: new Date().toISOString(),
    summary: {
      filesScanned: scannedFilesCount,
      linesScanned: totalLinesScanned,
      totalFindings: findings.length,
      severityBreakdown: counts,
      score,
      grade,
    },
    aiFixPrompt,
    findings: findings.slice(0, 150),
  };
}
