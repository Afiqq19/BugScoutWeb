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

  const maxBundles = scanMode === 'deep' ? 5 : 2;
  let fetched = 0;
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
      }
    } catch {
      // skip unreachable bundle
    }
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
