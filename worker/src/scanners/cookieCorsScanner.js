import { createFinding } from '../utils/owaspMapper.js';

function getSetCookieHeaders(headers) {
  if (typeof headers.getSetCookie === 'function') {
    return headers.getSetCookie();
  }
  const single = headers.get('set-cookie');
  return single ? [single] : [];
}

/**
 * 5. Cookie & CORS Security Scanner
 * Memeriksa atribut Secure, HttpOnly, SameSite pada cookie dan konfigurasi CORS.
 */
export async function scanCookiesAndCors(url, headers, httpClient) {
  const findings = [];
  const isHttps = url.startsWith('https://');
  const setCookies = getSetCookieHeaders(headers);

  for (const rawCookie of setCookies) {
    const cookieName = rawCookie.split('=')[0]?.trim() || 'cookie';
    const lower = rawCookie.toLowerCase();
    // Cookie XSRF-TOKEN / CSRF-TOKEN di Laravel/Angular/Axios MEMANG sengaja tanpa HttpOnly agar JS frontend bisa membacanya!
    const isCsrfClientCookie = /^(xsrf[-_]?token|csrf[-_]?token|_csrf)$/i.test(cookieName);
    const missingFlags = [];

    if (isHttps && !lower.includes('secure')) missingFlags.push('Secure');
    if (!isCsrfClientCookie && !lower.includes('httponly')) missingFlags.push('HttpOnly');
    if (!lower.includes('samesite=')) missingFlags.push('SameSite');

    if (missingFlags.length > 0) {
      const isSessionLike =
        !isCsrfClientCookie && /(sess|sid|token|auth|jwt|laravel|wp_logged_in)/i.test(cookieName);
      findings.push(
        createFinding({
          category: 'cookie_cors',
          title: `Atribut Keamanan Cookie '${cookieName}' Tidak Lengkap`,
          severity: isSessionLike ? 'high' : 'medium',
          owaspKey: 'A07',
          urlAffected: url,
          evidenceSummary: `Cookie '${cookieName}' tidak memiliki atribut: ${missingFlags.join(', ')}.`,
          remediation: isCsrfClientCookie
            ? 'Tambahkan atribut Secure dan SameSite=Lax pada cookie XSRF-TOKEN (biarkan HttpOnly=false agar JavaScript/Axios tetap bisa membaca token anti-CSRF).'
            : 'Tambahkan atribut Secure, HttpOnly, dan SameSite=Lax (atau Strict) pada setiap cookie sesi agar tidak dapat dicuri via JavaScript (XSS) maupun CSRF.',
          configSnippet: `# Laravel (.env & config/session.php)\nSESSION_SECURE_COOKIE=true\n'http_only' => true,\n'same_site' => 'lax',\n\n# Express.js\nres.cookie('${cookieName}', value, { httpOnly: ${isCsrfClientCookie ? 'false' : 'true'}, secure: true, sameSite: 'lax' });`,
        })
      );
    }

    // Cek apakah cookie sesi memakai Domain=.induk.com yang terlalu lebar ke semua subdomain
    if (isSessionLike && /;\s*domain\s*=\s*\./i.test(rawCookie)) {
      findings.push(
        createFinding({
          category: 'cookie_cors',
          title: `Scope Domain Cookie Sesi '${cookieName}' Terlalu Lebar (Wildcard Subdomain)`,
          severity: 'low',
          owaspKey: 'A07',
          urlAffected: url,
          evidenceSummary: `Cookie '${cookieName}' disetel dengan atribut Domain=.xxx sehingga ikut terkirim ke seluruh subdomain lain.`,
          remediation:
            'Kosongkan atribut `Domain` pada cookie sesi (host-only cookie) kecuali memang sengaja dibutuhkan untuk Single Sign-On antar subdomain.',
        })
      );
    }
  }

  // Cek CORS misconfiguration dengan Origin uji coba tidak terpercaya
  try {
    const testOrigin = 'https://evil-cors-check.invalid';
    const { response } = await httpClient.fetch(url, {
      method: 'GET',
      headers: { Origin: testOrigin },
    });
    const acao = response.headers.get('access-control-allow-origin');
    const acac = response.headers.get('access-control-allow-credentials');

    if (acao === testOrigin && acac?.toLowerCase() === 'true') {
      findings.push(
        createFinding({
          category: 'cookie_cors',
          title: 'Konfigurasi CORS Berbahaya: Arbitrary Origin Reflection dengan Credentials',
          severity: 'critical',
          owaspKey: 'A01',
          urlAffected: url,
          evidenceSummary: `Server memantulkan Origin sembarang (${testOrigin}) bersamaan dengan Access-Control-Allow-Credentials: true.`,
          remediation:
            'Gunakan whitelist domain yang eksplisit untuk Access-Control-Allow-Origin dan jangan pernah memantulkan header Origin secara otomatis jika credentials diaktifkan.',
          configSnippet: `# Nginx whitelist CORS\nset $cors_origin "";\nif ($http_origin ~* "^https://(app|admin)\\.domain-anda\\.com$") {\n    set $cors_origin $http_origin;\n}\nadd_header Access-Control-Allow-Origin $cors_origin always;`,
        })
      );
    } else if (acao === '*') {
      findings.push(
        createFinding({
          category: 'cookie_cors',
          title: 'Konfigurasi CORS Menggunakan Wildcard (*)',
          severity: acac?.toLowerCase() === 'true' ? 'high' : 'low',
          owaspKey: 'A05',
          urlAffected: url,
          evidenceSummary: `Server mengirimkan Access-Control-Allow-Origin: * (Allow-Credentials: ${acac || 'tidak ada'}).`,
          remediation:
            'Jika endpoint mengembalikan data privat/internal, batasi Access-Control-Allow-Origin hanya pada domain frontend resmi Anda.',
        })
      );
    }

    // Cek apakah cookie sesi memakai Domain=.induk.com yang terlalu lebar ke semua subdomain
    if (isSessionLike && /;\s*domain\s*=\s*\./i.test(rawCookie)) {
      findings.push(
        createFinding({
          category: 'cookie_cors',
          title: `Scope Domain Cookie Sesi '${cookieName}' Terlalu Lebar (Wildcard Subdomain)`,
          severity: 'low',
          owaspKey: 'A07',
          urlAffected: url,
          evidenceSummary: `Cookie '${cookieName}' disetel dengan atribut Domain=.xxx sehingga ikut terkirim ke seluruh subdomain lain.`,
          remediation:
            'Kosongkan atribut `Domain` pada cookie sesi (host-only cookie) kecuali memang sengaja dibutuhkan untuk Single Sign-On antar subdomain.',
        })
      );
    }
  } catch {
    // Abaikan jika gagal test CORS
  }

  return findings;
}
