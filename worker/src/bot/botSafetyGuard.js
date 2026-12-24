/**
 * BugScoutWeb — Bot Ethical & Safety Guard
 * Memastikan bot Playwright:
 * 1. Tidak pernah mengklik tombol/tautan berbahaya (hapus, bayar, kirim, logout, dll.)
 * 2. Tidak pernah keluar dari domain yang terverifikasi (allowedHost)
 * 3. Tidak mengirim request mutasi HTTP (POST/PUT/PATCH/DELETE) selain proses login yang diizinkan
 */

const FORBIDDEN_ACTION_KEYWORDS = [
  // Hapus / destruktif
  'hapus',
  'delete',
  'remove',
  'destroy',
  'drop',
  'truncate',
  'reset',
  'deactivate',
  'revoke',
  'terminate',
  // Pembayaran / finansial
  'bayar',
  'pay',
  'payment',
  'checkout',
  'beli',
  'buy',
  'purchase',
  'transfer',
  'withdraw',
  'order',
  'confirm order',
  // Pengiriman / mutasi / pembuatan data
  'kirim',
  'send',
  'submit',
  'simpan',
  'save',
  'publish',
  'posting',
  'approve',
  'reject',
  'buat',
  'create',
  'tambah',
  'add new',
  'edit',
  'ubah',
  // Sesi / keluar
  'logout',
  'log out',
  'sign out',
  'signout',
  'keluar',
];

const FORBIDDEN_URL_SEGMENTS = [
  '/logout',
  '/signout',
  '/sign-out',
  '/keluar',
  '/delete',
  '/remove',
  '/destroy',
  '/checkout',
  '/payment',
  '/pay',
  '/transfer',
];

export function isForbiddenActionText(label = '') {
  const normalized = String(label).toLowerCase().trim();
  if (!normalized) return false;
  return FORBIDDEN_ACTION_KEYWORDS.some((kw) => {
    const escaped = kw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp(`(^|\\b|\\s)${escaped}(\\b|\\s|$)`, 'i').test(normalized);
  });
}

export function isSafeCrawlUrl(rawUrl, allowedHost) {
  try {
    const parsed = new URL(rawUrl);
    if (!['http:', 'https:'].includes(parsed.protocol)) return false;
    if (parsed.hostname.toLowerCase() !== allowedHost.toLowerCase()) return false;

    const pathLower = parsed.pathname.toLowerCase();
    if (FORBIDDEN_URL_SEGMENTS.some((seg) => pathLower.includes(seg))) {
      return false;
    }

    // Hindari mengunduh file biner besar
    if (/\.(zip|tar|gz|exe|dmg|pdf|mp4|mp3|avi|iso|sql|bak)$/i.test(pathLower)) {
      return false;
    }

    return true;
  } catch {
    return false;
  }
}

export function isMutatingHttpMethod(method = 'GET') {
  return ['POST', 'PUT', 'PATCH', 'DELETE'].includes(String(method).toUpperCase());
}
