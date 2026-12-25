import * as cheerio from 'cheerio';
import { createFinding } from '../utils/owaspMapper.js';
import { redactSensitiveText } from '../utils/redactor.js';

const SECRET_SIGNATURES = [
  {
    name: 'AWS Access Key ID',
    severity: 'critical',
    owaspKey: 'A02',
    regex: /\bAKIA[0-9A-Z]{16}\b/,
  },
  {
    name: 'Stripe Live Secret Key',
    severity: 'critical',
    owaspKey: 'A02',
    regex: /\bsk_live_[0-9a-zA-Z]{20,}\b/,
  },
  {
    name: 'GitHub Personal Access Token',
    severity: 'critical',
    owaspKey: 'A02',
    regex: /\b(?:ghp|gho|ghu|ghs)_[A-Za-z0-9]{30,}\b/,
  },
  {
    name: 'Private Key PEM Terbuka di Frontend',
    severity: 'critical',
    owaspKey: 'A02',
    regex: /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/,
  },
  {
    name: 'Telegram Bot Token Terbuka di Frontend',
    severity: 'high',
    owaspKey: 'A02',
    regex: /\b\d{8,10}:AA[A-Za-z0-9_-]{30,}\b/,
  },
  {
    name: 'Hardcoded Secret / API Secret Assignment',
    severity: 'high',
    owaspKey: 'A02',
    regex: /\b(?:api_secret|client_secret|db_password|jwt_secret|service_role_key)\s*[:=]\s*['"][A-Za-z0-9_\-.!@#$%^&*]{12,}['"]/i,
  },
  {
    name: 'Google / Firebase API Key Terbuka (Perlu Pembatasan Referrer)',
    severity: 'low',
    owaspKey: 'A05',
    regex: /\bAIza[0-9A-Za-z_-]{35}\b/,
  },
];

/**
 * Modul 8 (Engine v4.0): Client-Side Secret, Sensitive Comment, Insecure Form & Open Redirect Scanner
 * Berjalan pada Quick Scan (HTML + maks 2 bundle JS lokal) dan Deep Scan (HTML + maks 5 bundle JS lokal).
 */
export async function scanApiAndClientSecrets({
  finalUrl,
  origin,
  allowedHost,
  homepageHtml = '',
  httpClient,
  scanMode = 'quick',
  isCancelledFn = async () => false,
}) {
  const findings = [];
  const isHttps = String(finalUrl).startsWith('https://');
  const $ = cheerio.load(homepageHtml || '');

  // 1. Cek Form Password / Input Sensitif di HTTP (tanpa enkripsi TLS)
  if (!isHttps && $('input[type="password"]').length > 0) {
    findings.push(
      createFinding({
        category: 'client_secrets',
        title: 'Form Password Disajikan Melalui HTTP Tanpa Enkripsi HTTPS',
        severity: 'critical',
        owaspKey: 'A02',
        urlAffected: finalUrl,
        evidenceSummary:
          'Ditemukan <input type="password"> pada halaman yang diakses lewat HTTP biasa (plaintext).',
        remediation:
          'Aktifkan HTTPS (SSL/TLS) dan paksa redirect otomatis HTTP -> HTTPS agar password tidak dapat disadap (MITM).',
        configSnippet: `# Nginx paksa HTTPS\nserver {\n    listen 80;\n    return 301 https://$host$request_uri;\n}`,
      })
    );
  }

  // 1b. Cek Form Login/POST di HTML tanpa field CSRF token (pasif Quick Scan)
  let missingCsrfPostForms = 0;
  $('form').each((_, el) => {
    const method = ($(el).attr('method') || 'get').toLowerCase().trim();
    if (method !== 'post') return;
    const hasCsrfField =
      $(el).find('input[name*="csrf" i], input[name*="token" i], input[name="_token"]').length > 0;
    const hasPasswordOrAction = $(el).find('input[type="password"], input[type="email"]').length > 0;
    if (hasPasswordOrAction && !hasCsrfField && !/\/search/i.test($(el).attr('action') || '')) {
      missingCsrfPostForms += 1;
    }
  });
  if (missingCsrfPostForms > 0) {
    findings.push(
      createFinding({
        category: 'client_secrets',
        title: `Form POST Autentikasi Tanpa Hidden CSRF Token (${missingCsrfPostForms} Form)`,
        severity: 'medium',
        owaspKey: 'A01',
        urlAffected: finalUrl,
        evidenceSummary: `Ditemukan ${missingCsrfPostForms} form POST berisi input email/password yang tidak memiliki hidden input _token / csrf_token di HTML awal.`,
        remediation:
          'Pastikan setiap form POST (login/register/ubah data) dilindungi token CSRF (`@csrf` di Laravel Blade atau header `X-CSRF-Token` pada SPA).',
      })
    );
  }

  // 1c. Cek Kebocoran Data Sensitif pada SSR State (__NEXT_DATA__ / window.__INITIAL_STATE__)
  const nextDataText = ($('#__NEXT_DATA__').html() || '').slice(0, 80000);
  if (nextDataText && /"(?:password|password_hash|jwt_secret|api_secret|db_password)"\s*:\s*"[^"]{4,}"/i.test(nextDataText)) {
    findings.push(
      createFinding({
        category: 'client_secrets',
        title: 'Kebocoran Field Sensitif di State SSR Halaman (__NEXT_DATA__)',
        severity: 'critical',
        owaspKey: 'A02',
        urlAffected: finalUrl,
        evidenceSummary: 'Objek __NEXT_DATA__ di HTML mengandung key sensitif (password/secret).',
        remediation:
          'Hapus seluruh field password/secret sebelum mengirim props dari getServerSideProps/SSR ke komponen frontend.',
      })
    );
  }

  // 2. Cek Komentar HTML yang Mengandung Kata Sensitif (password, secret, todo auth, debug, sql)
  const commentMatches = [];
  const htmlComments = homepageHtml.match(/<!--([\s\S]*?)-->/g) || [];
  for (const rawComment of htmlComments) {
    if (/(password|passwd|secret|token|apikey|api_key|admin123|rahasia|select\s+\*\s+from|debug|todo:\s*fix\s*auth)/i.test(rawComment)) {
      commentMatches.push(redactSensitiveText(rawComment.replace(/\s+/g, ' ').trim()).slice(0, 110));
    }
  }
  if (commentMatches.length > 0) {
    findings.push(
      createFinding({
        category: 'client_secrets',
        title: `Komentar HTML Mengandung Informasi Sensitif / Debug (${commentMatches.length} Temuan)`,
        severity: 'low',
        owaspKey: 'A05',
        urlAffected: finalUrl,
        evidenceSummary: `Sampel komentar terdeteksi (disensor): ${commentMatches.slice(0, 2).join(' | ')}`,
        remediation:
          'Hapus komentar HTML yang memuat catatan kredensial, query SQL, atau catatan debug internal sebelum rilis ke produksi.',
      })
    );
  }

  // 3. Cek Pola Open Redirect pada tautan halaman
  const openRedirectSamples = [];
  $('a[href]').each((_, el) => {
    const href = ($(el).attr('href') || '').trim();
    if (/[?&](?:redirect|next|url|return|return_url|goto|dest)=(?:https?:\/\/|\/\/)/i.test(href)) {
      openRedirectSamples.push(href.slice(0, 120));
    }
  });
  if (openRedirectSamples.length > 0) {
    findings.push(
      createFinding({
        category: 'client_secrets',
        title: `Potensi Celah Open Redirect pada Parameter URL (${openRedirectSamples.length} Tautan)`,
        severity: 'medium',
        owaspKey: 'A01',
        urlAffected: finalUrl,
        evidenceSummary: `Tautan dengan parameter redirect eksternal terdeteksi: ${openRedirectSamples.slice(0, 2).join(', ')}`,
        remediation:
          'Validasi parameter redirect di sisi backend dengan daftar whitelist path internal saja (dimulai "/" dan bukan "//") agar tidak dipakai untuk phishing.',
      })
    );
  }

  // 4. Kumpulkan konten untuk dipindai pola Secret/API Key (HTML + same-origin JS bundles)
  const scanSources = [{ sourceUrl: finalUrl, text: homepageHtml.slice(0, 200000) }];
  const scriptUrls = new Set();

  $('script[src]').each((_, el) => {
    const src = ($(el).attr('src') || '').trim();
    if (!src) return;
    try {
      const resolved = new URL(src, origin);
      if (
        resolved.hostname.toLowerCase() === allowedHost &&
        ['http:', 'https:'].includes(resolved.protocol) &&
        !/node_modules|vendor-chunk|face-api|three/i.test(resolved.pathname)
      ) {
        scriptUrls.add(resolved.toString());
      }
    } catch {
      // ignore invalid URL
    }
  });

  const maxBundles = scanMode === 'deep' ? 6 : 3;
  let fetched = 0;
  const exposedSourceMaps = [];
  for (const jsUrl of scriptUrls) {
    if (fetched >= maxBundles || (await isCancelledFn())) break;
    fetched += 1;
    try {
      const { response } = await httpClient.fetch(jsUrl, {
        method: 'GET',
        enforceSameHost: true,
      });
      if (response.status === 200) {
        const jsText = (await response.text()).slice(0, 350000);
        scanSources.push({ sourceUrl: jsUrl, text: jsText });

        // v6.0 DevTools Sources Check: Cek apakah file Source Map (.js.map) bocor ke publik!
        const mapMatch = jsText.match(/\/\/[#@]\s*sourceMappingURL=([^\s'"]+\.map)/i);
        const candidateMapUrl = mapMatch
          ? new URL(mapMatch[1], jsUrl).toString()
          : `${jsUrl}.map`;
        if (
          exposedSourceMaps.length < 3 &&
          new URL(candidateMapUrl).hostname.toLowerCase() === allowedHost
        ) {
          try {
            const { response: mapRes } = await httpClient.fetch(candidateMapUrl, {
              method: 'GET',
              enforceSameHost: true,
            });
            if (mapRes.status === 200) {
              const mapHead = (await mapRes.text()).slice(0, 1200);
              if (/"version"\s*:\s*3/i.test(mapHead) && /"sources"\s*:/i.test(mapHead)) {
                exposedSourceMaps.push(new URL(candidateMapUrl).pathname);
              }
            }
          } catch {
            // tidak ada source map — aman
          }
        }
      }
    } catch {
      // skip unreachable bundle
    }
  }

  if (exposedSourceMaps.length > 0) {
    findings.push(
      createFinding({
        category: 'client_secrets',
        title: `Kebocoran Source Map Produksi (.js.map) Membuka Kodingan Asli Frontend (${exposedSourceMaps.length} File)`,
        severity: 'high',
        owaspKey: 'A05',
        urlAffected: `${origin}${exposedSourceMaps[0]}`,
        evidenceSummary: `File .js.map dapat diunduh publik lewat DevTools Sources: ${exposedSourceMaps.join(', ')}`,
        remediation:
          'Nonaktifkan sourcemap pada build produksi (Vite: `build.sourcemap: false`, Webpack: `devtool: false`, Next.js: `productionBrowserSourceMaps: false`) agar kodingan asli frontend tidak terbuka ke publik.',
        configSnippet: `// vite.config.js\nexport default defineConfig({\n  build: { sourcemap: false }\n});`,
      })
    );
  }

  // v6.0 Cek Kebocoran Hash Password / Debug Stack Trace di HTML/JS publik
  if (/\$2[aby]\$(?:0[4-9]|1[0-4])\$[./A-Za-z0-9]{53}/.test(homepageHtml)) {
    findings.push(
      createFinding({
        category: 'client_secrets',
        title: 'Kebocoran Hash Password (bcrypt) pada Respons Halaman Publik',
        severity: 'critical',
        owaspKey: 'A02',
        urlAffected: finalUrl,
        evidenceSummary: 'Pola hash password bcrypt ($2y$/$2b$) ditemukan langsung di dalam respons HTML publik.',
        remediation:
          'Jangan pernah mengirimkan field password/password_hash ke template frontend atau state SSR (seperti __NEXT_DATA__ / Inertia props).',
      })
    );
  }

  if (/(?:Whoops! There was an error|Illuminate\\Database\\QueryException|Fatal error:.*on line \d+|Stack trace:\s*#0)/i.test(homepageHtml)) {
    findings.push(
      createFinding({
        category: 'client_secrets',
        title: 'Mode Debug / Stack Trace Server Bocor di Halaman Produksi',
        severity: 'high',
        owaspKey: 'A05',
        urlAffected: finalUrl,
        evidenceSummary: 'Halaman produksi menampilkan stack trace error internal (Laravel/PHP/Database).',
        remediation:
          'Matikan mode debug pada produksi (`APP_DEBUG=false`, `display_errors=Off`) agar struktur folder & query SQL tidak bocor ke publik.',
        configSnippet: `# .env Laravel\nAPP_ENV=production\nAPP_DEBUG=false`,
      })
    );
  }

  // 5. Pindai kebocoran API Key / Secret & Sink DOM berbahaya pada HTML & JS bundle
  const detectedSecretNames = new Set();
  let dangerousInlineEvalCount = 0;

  for (const src of scanSources) {
    for (const sig of SECRET_SIGNATURES) {
      if (detectedSecretNames.has(sig.name)) continue;
      if (sig.regex.test(src.text)) {
        detectedSecretNames.add(sig.name);
        findings.push(
          createFinding({
            category: 'client_secrets',
            title: `Kebocoran Kunci / Rahasia: ${sig.name}`,
            severity: sig.severity,
            owaspKey: sig.owaspKey,
            urlAffected: src.sourceUrl,
            evidenceSummary: `Pola ${sig.name} terdeteksi di dalam kode publik ${new URL(src.sourceUrl).pathname} (nilai rahasia disensor otomatis demi keamanan).`,
            remediation:
              sig.severity === 'low'
                ? 'Pastikan kunci API publik tersebut dibatasi ketat (HTTP Referrer Restriction & API Quota) di dashboard penyedia layanan.'
                : 'Segera cabut/rotasi kunci rahasia tersebut dan pindahkan seluruh pemanggilan API ber-secret ke sisi server/backend (.env), jangan pernah simpan di kode frontend.',
          })
        );
      }
    }

    if (/(?:document\.write\s*\(|\beval\s*\(\s*(?:location|window\.location|document\.URL|atob))/.test(src.text)) {
      dangerousInlineEvalCount += 1;
    }
  }

  if (dangerousInlineEvalCount > 0) {
    findings.push(
      createFinding({
        category: 'client_secrets',
        title: 'Penggunaan DOM Sink Berisiko (document.write / eval Dinamis) di Frontend',
        severity: 'medium',
        owaspKey: 'A03',
        urlAffected: finalUrl,
        evidenceSummary: `Ditemukan pola eksekusi dinamis berisiko XSS (document.write / eval berbasis URL) pada ${dangerousInlineEvalCount} sumber HTML/JS.`,
        remediation:
          'Ganti penggunaan document.write() atau eval() dengan manipulasi DOM aman seperti textContent atau templating React/Vue ter-escape.',
      })
    );
  }

  return findings;
}
