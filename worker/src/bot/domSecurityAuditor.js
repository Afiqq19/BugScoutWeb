import { createFinding } from '../utils/owaspMapper.js';
import { redactSensitiveText } from '../utils/redactor.js';

/**
 * Audit Keamanan Penyimpanan Browser (Cookies Pasca-Login, localStorage & sessionStorage)
 * Mendeteksi token JWT/kredensial sensitif di localStorage serta cookie sesi tanpa HttpOnly/Secure/SameSite.
 */
export async function auditBrowserStorageAndCookies({ page, context, url }) {
  const findings = [];
  const isHttps = String(url).startsWith('https://');

  // 1. Audit seluruh cookies sesi pasca-login dari browser context
  try {
    const cookies = await context.cookies();
    for (const c of cookies) {
      const isSessionLike = /(sess|sid|token|auth|jwt|laravel|xsrf|csrf|remember)/i.test(c.name);
      if (!isSessionLike) continue;

      const missing = [];
      if (isHttps && !c.secure) missing.push('Secure');
      if (!c.httpOnly && !/xsrf|csrf/i.test(c.name)) missing.push('HttpOnly');
      if (!c.sameSite || c.sameSite === 'None') missing.push('SameSite');

      if (missing.length > 0) {
        findings.push(
          createFinding({
            category: 'authenticated_bot',
            title: `Cookie Sesi Pasca-Login '${c.name}' Kurang Aman (${missing.join(', ')})`,
            severity: !c.httpOnly && !/xsrf|csrf/i.test(c.name) ? 'high' : 'medium',
            owaspKey: 'A07',
            urlAffected: url,
            evidenceSummary: `Setelah bot login, cookie '${c.name}' (domain ${c.domain}) tercatat tanpa proteksi: ${missing.join(', ')}.`,
            remediation:
              'Aktifkan flag HttpOnly, Secure, dan SameSite=Lax pada cookie autentikasi/sesi agar sesi pengguna tidak bisa dibajak lewat XSS atau jaringan tidak terenkripsi.',
            configSnippet: `# Laravel (.env & config/session.php)\nSESSION_SECURE_COOKIE=true\nSESSION_HTTP_ONLY=true\nSESSION_SAME_SITE=lax`,
          })
        );
      }
    }
  } catch {
    // ignore cookie inspection failure
  }

  // 2. Audit localStorage & sessionStorage (deteksi JWT / secret di client-side storage)
  try {
    const storageReport = await page.evaluate(() => {
      const scanStore = (store, storeName) => {
        const hits = [];
        try {
          for (let i = 0; i < store.length; i += 1) {
            const key = store.key(i);
            const val = String(store.getItem(key) || '');
            const looksJwt = /^eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}$/.test(val);
            const looksSecretKey = /(token|jwt|auth|secret|password|passwd|api_?key|access_?token)/i.test(key);
            if (looksJwt || (looksSecretKey && val.length >= 12)) {
              hits.push({
                store: storeName,
                key,
                type: looksJwt ? 'JWT Token' : 'Sensitive Key/Token',
              });
            }
          }
        } catch {
          // ignore storage access errors
        }
        return hits;
      };
      return [
        ...scanStore(window.localStorage, 'localStorage'),
        ...scanStore(window.sessionStorage, 'sessionStorage'),
      ];
    });

    for (const hit of storageReport.slice(0, 5)) {
      findings.push(
        createFinding({
          category: 'authenticated_bot',
          title: `${hit.type} Disimpan di ${hit.store} (Key: '${hit.key}')`,
          severity: hit.type === 'JWT Token' ? 'medium' : 'low',
          owaspKey: 'A07',
          urlAffected: url,
          evidenceSummary: `Bot mendeteksi data sensitif tersimpan di ${hit.store} pada key '${hit.key}' (nilai disensor [REDACTED]). Data di Web Storage dapat dibaca langsung oleh skrip jika terjadi XSS.`,
          remediation:
            'Untuk keamanan sesi maksimal, simpan token autentikasi di dalam HttpOnly + Secure + SameSite Cookie di sisi server ketimbang localStorage.',
        })
      );
    }
  } catch {
    // ignore storage inspection failure
  }

  return findings;
}

/**
 * Audit Mendalam DOM, Integritas Aset, & Kesehatan QA di Setiap Halaman yang Dikunjungi Bot
 */
export async function auditPageDomAndHealth({ page, url, loadTimeMs = 0 }) {
  const findings = [];
  const isHttps = String(url).startsWith('https://');
  const pageOriginHost = new URL(url).hostname.toLowerCase();

  let metrics = {
    domNodes: 0,
    brokenImagesCount: 0,
    brokenImageSamples: [],
    mixedContentCount: 0,
    mixedContentSamples: [],
    externalScriptsNoSri: 0,
    externalScriptSamples: [],
    tabnabbingLinks: 0,
    formsWithoutCsrf: 0,
    debugLeakMatches: [],
  };

  try {
    metrics = await page.evaluate(
      ({ isHttpsPage, currentHost }) => {
        const domNodes = document.querySelectorAll('*').length;

        // 1. Broken Images
        const brokenImages = [];
        document.querySelectorAll('img').forEach((img) => {
          const src = img.getAttribute('src') || '';
          if (src && !src.startsWith('data:') && img.complete && img.naturalWidth === 0) {
            brokenImages.push(src.slice(0, 140));
          }
        });

        // 2. Mixed Content (HTTPS memuat http://)
        const mixed = [];
        if (isHttpsPage) {
          document.querySelectorAll('script[src], iframe[src], link[href], img[src]').forEach((el) => {
            const attr = el.getAttribute('src') || el.getAttribute('href') || '';
            if (/^http:\/\//i.test(attr)) {
              mixed.push(`${el.tagName.toLowerCase()}: ${attr.slice(0, 120)}`);
            }
          });
        }

        // 3. External Scripts tanpa SRI (Subresource Integrity)
        const noSri = [];
        document.querySelectorAll('script[src]').forEach((sc) => {
          const src = sc.getAttribute('src') || '';
          if (/^https?:\/\//i.test(src)) {
            try {
              const h = new URL(src).hostname.toLowerCase();
              if (h !== currentHost && !sc.getAttribute('integrity')) {
                noSri.push(src.slice(0, 140));
              }
            } catch {
              // ignore
            }
          }
        });

        // 4. Reverse Tabnabbing (target="_blank" tanpa rel="noopener")
        let tabnabbing = 0;
        document.querySelectorAll('a[target="_blank"]').forEach((a) => {
          const rel = (a.getAttribute('rel') || '').toLowerCase();
          if (!rel.includes('noopener')) tabnabbing += 1;
        });

        // 5. POST Forms tanpa token CSRF tersembunyi
        let formsNoCsrf = 0;
        const hasMetaCsrf = Boolean(
          document.querySelector('meta[name="csrf-token"], meta[name="xsrf-token"]')
        );
        document.querySelectorAll('form').forEach((form) => {
          const method = (form.getAttribute('method') || 'GET').toUpperCase();
          if (method === 'POST') {
            const hasTokenInput = Boolean(
              form.querySelector(
                'input[name*="_token" i], input[name*="csrf" i], input[name*="xsrf" i]'
              )
            );
            if (!hasTokenInput && !hasMetaCsrf) {
              formsNoCsrf += 1;
            }
          }
        });

        // 6. Debug Stack Trace / SQL Error Leak pada teks halaman
        const bodyText = (document.body?.innerText || '').slice(0, 15000);
        const leakPatterns = [
          { name: 'SQLSTATE Database Error', regex: /SQLSTATE\[[0-9A-Z]+\]/i },
          { name: 'PHP Fatal/Warning Error', regex: /(?:Fatal error|Parse error|Warning):\s+[^\n]+in\s+\/[^\n]+on line\s+\d+/i },
          { name: 'Laravel/Symfony Debug Exception', regex: /(?:Ignition|Whoops! There was an error|Illuminate\\Database\\QueryException)/i },
          { name: 'Node.js Stack Trace Leak', regex: /\bat\s+[A-Za-z0-9_.]+\s+\(\/[^\n)]+:\d+:\d+\)/ },
        ];
        const leaks = [];
        for (const p of leakPatterns) {
          if (p.regex.test(bodyText)) leaks.push(p.name);
        }

        return {
          domNodes,
          brokenImagesCount: brokenImages.length,
          brokenImageSamples: brokenImages.slice(0, 4),
          mixedContentCount: mixed.length,
          mixedContentSamples: mixed.slice(0, 4),
          externalScriptsNoSri: noSri.length,
          externalScriptSamples: noSri.slice(0, 4),
          tabnabbingLinks: tabnabbing,
          formsWithoutCsrf: formsNoCsrf,
          debugLeakMatches: leaks,
        };
      },
      { isHttpsPage: isHttps, currentHost: pageOriginHost }
    );
  } catch {
    // ignore evaluation errors on restricted pages
  }

  // Buat temuan terstruktur dari hasil audit DOM
  if (metrics.debugLeakMatches.length > 0) {
    findings.push(
      createFinding({
        category: 'authenticated_bot',
        title: `Kebocoran Debug / Stack Trace Terlihat di Halaman (${metrics.debugLeakMatches.join(', ')})`,
        severity: 'high',
        owaspKey: 'A05',
        urlAffected: url,
        evidenceSummary: `Bot mendeteksi pesan error internal tampil langsung di halaman: ${metrics.debugLeakMatches.join(', ')}.`,
        remediation:
          'Matikan mode debug di server produksi (APP_DEBUG=false, display_errors=0) dan gunakan halaman error kustom (404/500) yang ramah pengguna.',
        configSnippet: `# Laravel (.env)\nAPP_ENV=production\nAPP_DEBUG=false`,
      })
    );
  }

  if (metrics.mixedContentCount > 0) {
    findings.push(
      createFinding({
        category: 'ssl_tls',
        title: `Mixed Content Terdeteksi (${metrics.mixedContentCount} Aset HTTP di Halaman HTTPS)`,
        severity: 'medium',
        owaspKey: 'A02',
        urlAffected: url,
        evidenceSummary: `Halaman HTTPS memuat aset tidak terenkripsi: ${redactSensitiveText(metrics.mixedContentSamples.join(', '))}.`,
        remediation:
          'Ubah semua URL aset (script, CSS, gambar, iframe) menjadi HTTPS atau tambahkan direktif CSP upgrade-insecure-requests.',
        configSnippet: `add_header Content-Security-Policy "upgrade-insecure-requests;" always;`,
      })
    );
  }

  if (metrics.formsWithoutCsrf > 0) {
    findings.push(
      createFinding({
        category: 'authenticated_bot',
        title: `Form POST Tanpa Token Proteksi CSRF Terdeteksi (${metrics.formsWithoutCsrf} Form)`,
        severity: 'medium',
        owaspKey: 'A01',
        urlAffected: url,
        evidenceSummary: `Ditemukan ${metrics.formsWithoutCsrf} elemen <form method="POST"> tanpa input hidden CSRF (_token/csrf) maupun meta csrf-token.`,
        remediation:
          'Tambahkan proteksi token CSRF (misal `@csrf` di Laravel Blade atau middleware CSRF di Express/Django) pada setiap form yang mengubah data.',
      })
    );
  }

  if (metrics.externalScriptsNoSri > 0) {
    findings.push(
      createFinding({
        category: 'outdated_js',
        title: `Skrip CDN Eksternal Tanpa Subresource Integrity / SRI (${metrics.externalScriptsNoSri} Skrip)`,
        severity: 'low',
        owaspKey: 'A08',
        urlAffected: url,
        evidenceSummary: `Skrip eksternal dimuat tanpa atribut integrity: ${metrics.externalScriptSamples.join(', ')}.`,
        remediation:
          'Tambahkan atribut `integrity="sha384-..."` dan `crossorigin="anonymous"` pada tag `<script>` CDN pihak ketiga agar browser menolak skrip jika CDN diretas.',
        configSnippet: `<script src="https://cdn.example.com/lib.min.js" integrity="sha384-HASH_RESMI" crossorigin="anonymous"></script>`,
      })
    );
  }

  if (metrics.tabnabbingLinks > 0) {
    findings.push(
      createFinding({
        category: 'authenticated_bot',
        title: `Tautan target="_blank" Tanpa rel="noopener" (${metrics.tabnabbingLinks} Tautan)`,
        severity: 'low',
        owaspKey: 'A05',
        urlAffected: url,
        evidenceSummary: `Terdapat ${metrics.tabnabbingLinks} tautan dengan target="_blank" yang tidak menyertakan rel="noopener noreferrer".`,
        remediation:
          'Tambahkan atribut `rel="noopener noreferrer"` pada setiap tautan yang membuka tab baru untuk mencegah serangan Reverse Tabnabbing.',
      })
    );
  }

  if (metrics.brokenImagesCount > 0) {
    findings.push(
      createFinding({
        category: 'exposed_paths',
        title: `Ditemukan ${metrics.brokenImagesCount} Gambar Rusak (Broken Images) pada Halaman`,
        severity: 'low',
        owaspKey: 'A05',
        urlAffected: url,
        evidenceSummary: `Gambar gagal dimuat (naturalWidth=0): ${metrics.brokenImageSamples.join(', ')}.`,
        remediation:
          'Periksa path file gambar atau izin akses storage/symlink (contoh: `php artisan storage:link` pada Laravel).',
      })
    );
  }

  if (loadTimeMs > 3500) {
    findings.push(
      createFinding({
        category: 'authenticated_bot',
        title: `Waktu Muat Halaman Lambat (${(loadTimeMs / 1000).toFixed(1)} detik)`,
        severity: 'low',
        owaspKey: 'A05',
        urlAffected: url,
        evidenceSummary: `Halaman membutuhkan ${loadTimeMs} ms untuk selesai memuat DOM (ambang nyaman < 3500 ms).`,
        remediation:
          'Optimalkan query database, aktifkan caching/kompresi Gzip/Brotli, dan perkecil ukuran gambar/aset JS.',
      })
    );
  }

  return { findings, metrics };
}

/**
 * Menyisipkan penanda visual sementara (kotak merah + label + HUD error) langsung ke DOM
 * sebelum Playwright mengambil screenshot, lalu langsung dibersihkan setelah foto diambil.
 * Hasilnya: screenshot langsung menunjukkan BAGIAN MANA di halaman yang bermasalah!
 */
export async function injectVisualAuditOverlay(
  page,
  { errors = [], loadTimeMs = 0, httpStatus = 200, phaseLabel = 'Bot Audit' }
) {
  try {
    return await page.evaluate(
      ({ errList, ms, status, phase }) => {
        const ROOT_ID = '__bugscout_visual_overlay_root__';
        const prev = document.getElementById(ROOT_ID);
        if (prev) prev.remove();

        const root = document.createElement('div');
        root.id = ROOT_ID;
        root.style.cssText =
          'position:fixed;inset:0;pointer-events:none;z-index:2147483647;font-family:Inter,Segoe UI,Arial,sans-serif;';

        const highlights = [];

        const drawBox = (el, label, color = '#f43f5e') => {
          const rect = el.getBoundingClientRect();
          if (rect.width < 4 || rect.height < 4) return;
          if (rect.bottom < 0 || rect.top > window.innerHeight) return;

          const box = document.createElement('div');
          box.style.cssText = `
            position:fixed;
            left:${Math.max(2, rect.left - 3)}px;
            top:${Math.max(2, rect.top - 3)}px;
            width:${Math.min(window.innerWidth - 4, rect.width + 6)}px;
            height:${Math.min(window.innerHeight - 4, rect.height + 6)}px;
            border:3px dashed ${color};
            background:${color}18;
            border-radius:6px;
            box-shadow:0 0 12px ${color}88;
          `;

          const tag = document.createElement('div');
          tag.textContent = label;
          tag.style.cssText = `
            position:absolute;
            top:-22px;
            left:0;
            background:${color};
            color:#ffffff;
            font-size:10px;
            font-weight:800;
            padding:2px 7px;
            border-radius:4px;
            white-space:nowrap;
            box-shadow:0 2px 6px rgba(0,0,0,0.45);
          `;
          box.appendChild(tag);
          root.appendChild(box);
          highlights.push(label);
        };

        // 1. Tandai gambar rusak
        document.querySelectorAll('img').forEach((img) => {
          const src = img.getAttribute('src') || '';
          if (src && !src.startsWith('data:') && img.complete && img.naturalWidth === 0) {
            drawBox(img, 'IMG RUSAK', '#f43f5e');
          }
        });

        // 2. Tandai Mixed Content pada halaman HTTPS
        if (window.location.protocol === 'https:') {
          document.querySelectorAll('iframe[src^="http://"], img[src^="http://"]').forEach((el) => {
            drawBox(el, 'MIXED HTTP', '#f97316');
          });
        }

        // 3. Tandai form POST tanpa token CSRF
        const hasMetaCsrf = Boolean(
          document.querySelector('meta[name="csrf-token"], meta[name="xsrf-token"]')
        );
        document.querySelectorAll('form').forEach((form) => {
          const method = (form.getAttribute('method') || 'GET').toUpperCase();
          if (method === 'POST') {
            const hasToken = Boolean(
              form.querySelector('input[name*="_token" i], input[name*="csrf" i], input[name*="xsrf" i]')
            );
            if (!hasToken && !hasMetaCsrf) {
              drawBox(form, 'FORM TANPA CSRF', '#f59e0b');
            }
          }
        });

        // 4. Tandai tautan target="_blank" tanpa rel="noopener" (maks 4 agar rapi)
        let tabCount = 0;
        document.querySelectorAll('a[target="_blank"]').forEach((a) => {
          if (tabCount >= 4) return;
          const rel = (a.getAttribute('rel') || '').toLowerCase();
          if (!rel.includes('noopener')) {
            tabCount += 1;
            drawBox(a, 'NOOPENER HILANG', '#eab308');
          }
        });

        // 5. Floating HUD Banner (Pojok Kiri Bawah) menunjukkan status + detail error di foto
        const totalIssues = errList.length + highlights.length;
        const hud = document.createElement('div');
        const borderCol = totalIssues > 0 ? '#f43f5e' : '#10b981';
        hud.style.cssText = `
          position:fixed;
          left:14px;
          bottom:14px;
          max-width:620px;
          background:rgba(5, 10, 22, 0.92);
          border:2px solid ${borderCol};
          border-radius:12px;
          padding:10px 14px;
          color:#f8fafc;
          box-shadow:0 10px 30px rgba(0,0,0,0.6);
        `;

        const titleLine = document.createElement('div');
        titleLine.style.cssText =
          'display:flex;align-items:center;gap:8px;font-size:12px;font-weight:800;letter-spacing:0.3px;';
        titleLine.innerHTML =
          totalIssues > 0
            ? `<span style="color:#fb7185;">● BUGSCOUT BOT v3 — ${totalIssues} MASALAH TERDETEKSI</span>`
            : `<span style="color:#34d399;">● BUGSCOUT BOT v3 — HALAMAN BERSIH</span>`;

        const metaLine = document.createElement('div');
        metaLine.style.cssText = 'font-size:10px;color:#94a3b8;margin-top:3px;';
        metaLine.textContent = `${phase}  •  HTTP ${status}  •  Muat ${ms} ms  •  Console/API Error: ${errList.length}  •  DOM Sorotan: ${highlights.length}`;

        hud.appendChild(titleLine);
        hud.appendChild(metaLine);

        if (errList.length > 0) {
          const errBox = document.createElement('div');
          errBox.style.cssText =
            'margin-top:7px;padding:6px 8px;background:rgba(244,63,94,0.16);border-left:3px solid #f43f5e;border-radius:4px;font-family:Consolas,monospace;font-size:10px;color:#fecdd3;line-height:1.4;word-break:break-all;';
          errBox.textContent = errList.slice(0, 2).join('\n');
          hud.appendChild(errBox);
        }

        root.appendChild(hud);
        document.body.appendChild(root);
        return highlights;
      },
      { errList: errors, ms: Math.round(loadTimeMs || 0), status: httpStatus, phase: phaseLabel }
    );
  } catch {
    return [];
  }
}

export async function removeVisualAuditOverlay(page) {
  try {
    await page.evaluate(() => {
      const el = document.getElementById('__bugscout_visual_overlay_root__');
      if (el) el.remove();
    });
  } catch {
    // ignore cleanup error
  }
}
