import dns from 'node:dns/promises';
import net from 'node:net';

const BLOCKED_HOSTNAMES = new Set([
  'localhost',
  'localhost.localdomain',
  'ip6-localhost',
  'ip6-loopback',
  'metadata.google.internal',
  'metadata',
]);

const BLOCKED_SUFFIXES = ['.localhost', '.local', '.internal', '.home.arpa'];

function ipv4ToInt(ip) {
  const parts = ip.split('.').map(Number);
  if (parts.length !== 4 || parts.some((n) => Number.isNaN(n) || n < 0 || n > 255)) {
    return null;
  }
  return ((parts[0] << 24) >>> 0) + (parts[1] << 16) + (parts[2] << 8) + parts[3];
}

function inCidrV4(ipInt, baseStr, prefixLen) {
  const baseInt = ipv4ToInt(baseStr);
  if (baseInt === null) return false;
  const mask = prefixLen === 0 ? 0 : (~0 << (32 - prefixLen)) >>> 0;
  return (ipInt & mask) === (baseInt & mask);
}

export function isPrivateOrReservedIPv4(ip) {
  const ipInt = ipv4ToInt(ip);
  if (ipInt === null) return true;

  const blockedRanges = [
    ['0.0.0.0', 8],       // Current network / Unspecified
    ['10.0.0.0', 8],      // RFC1918 private
    ['100.64.0.0', 10],   // Carrier-Grade NAT (RFC6598)
    ['127.0.0.0', 8],     // Loopback
    ['169.254.0.0', 16],  // Link-local & Cloud metadata (169.254.169.254)
    ['172.16.0.0', 12],   // RFC1918 private
    ['192.0.0.0', 24],    // IETF Protocol Assignments
    ['192.0.2.0', 24],    // TEST-NET-1
    ['192.168.0.0', 16],  // RFC1918 private
    ['198.18.0.0', 15],   // Benchmarking
    ['198.51.100.0', 24], // TEST-NET-2
    ['203.0.113.0', 24],  // TEST-NET-3
    ['224.0.0.0', 4],     // Multicast
    ['240.0.0.0', 4],     // Reserved / Broadcast
  ];

  return blockedRanges.some(([base, prefix]) => inCidrV4(ipInt, base, prefix));
}

export function isPrivateOrReservedIPv6(ip) {
  const normalized = ip.toLowerCase().split('%')[0];
  if (normalized === '::' || normalized === '::1') return true;

  // IPv4-mapped IPv6 (e.g. ::ffff:127.0.0.1 or ::ffff:7f00:1)
  if (normalized.startsWith('::ffff:')) {
    const tail = normalized.slice(7);
    if (net.isIPv4(tail)) {
      return isPrivateOrReservedIPv4(tail);
    }
    const hexMatch = tail.match(/^([0-9a-f]{1,4}):([0-9a-f]{1,4})$/);
    if (hexMatch) {
      const hi = parseInt(hexMatch[1], 16);
      const lo = parseInt(hexMatch[2], 16);
      const mapped = `${(hi >> 8) & 255}.${hi & 255}.${(lo >> 8) & 255}.${lo & 255}`;
      return isPrivateOrReservedIPv4(mapped);
    }
  }

  // Unique Local Addresses (fc00::/7 => fc.. atau fd..)
  if (/^f[cd][0-9a-f]{2}:/.test(normalized)) return true;
  // Link-Local (fe80::/10 => fe8., fe9., fea., feb.)
  if (/^fe[89ab][0-9a-f]:/.test(normalized)) return true;
  // Multicast (ff00::/8)
  if (normalized.startsWith('ff')) return true;
  // Documentation 2001:db8::/32
  if (normalized.startsWith('2001:db8:')) return true;

  return false;
}

export function isPrivateOrReservedIp(ip) {
  const version = net.isIP(ip);
  if (version === 4) return isPrivateOrReservedIPv4(ip);
  if (version === 6) return isPrivateOrReservedIPv6(ip);
  return true;
}

/**
 * Validasi sintaks & hostname URL secara sinkron (tanpa DNS lookup).
 */
export function parseAndValidateUrlSyntax(rawUrl) {
  let parsed;
  try {
    const trimmed = String(rawUrl || '').trim();
    const hasScheme = /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed);
    const withScheme = hasScheme ? trimmed : `https://${trimmed}`;
    parsed = new URL(withScheme);
  } catch {
    throw new Error('Format URL target tidak valid.');
  }

  if (!['http:', 'https:'].includes(parsed.protocol)) {
    throw new Error('Hanya protokol HTTP dan HTTPS yang diizinkan.');
  }

  if (parsed.username || parsed.password) {
    throw new Error('Kredensial inline pada URL tidak diizinkan.');
  }

  const hostname = parsed.hostname.toLowerCase().replace(/\.$/, '');
  if (!hostname) {
    throw new Error('Hostname target tidak valid.');
  }

  if (
    BLOCKED_HOSTNAMES.has(hostname) ||
    BLOCKED_SUFFIXES.some((suffix) => hostname.endsWith(suffix))
  ) {
    throw new Error(`Akses ditolak oleh proteksi SSRF: hostname '${hostname}' bersifat internal/lokal.`);
  }

  if (net.isIP(hostname) && isPrivateOrReservedIp(hostname)) {
    throw new Error(`Akses ditolak oleh proteksi SSRF: IP '${hostname}' merupakan alamat privat/internal.`);
  }

  return {
    normalizedUrl: `${parsed.protocol}//${parsed.host}${parsed.pathname === '/' ? '' : parsed.pathname}`.replace(/\/$/, ''),
    origin: parsed.origin,
    hostname,
    port: parsed.port ? Number(parsed.port) : parsed.protocol === 'https:' ? 443 : 80,
    protocol: parsed.protocol,
    urlObject: parsed,
  };
}

/**
 * Validasi SSRF penuh termasuk resolusi DNS (mencegah DNS rebinding / domain ke IP privat).
 */
export async function assertSafeTargetUrl(rawUrl, options = {}) {
  const { skipDnsLookup = false } = options;
  const parsed = parseAndValidateUrlSyntax(rawUrl);

  if (skipDnsLookup || net.isIP(parsed.hostname)) {
    return { ...parsed, resolvedAddresses: net.isIP(parsed.hostname) ? [parsed.hostname] : [] };
  }

  let records;
  try {
    records = await dns.lookup(parsed.hostname, { all: true, verbatim: true });
  } catch {
    throw new Error(`Domain '${parsed.hostname}' tidak dapat diresolusi melalui DNS.`);
  }

  if (!records || records.length === 0) {
    throw new Error(`Domain '${parsed.hostname}' tidak memiliki alamat IP publik.`);
  }

  for (const record of records) {
    if (isPrivateOrReservedIp(record.address)) {
      throw new Error(
        `Akses ditolak oleh proteksi SSRF: domain '${parsed.hostname}' mengarah ke IP privat/internal (${record.address}).`
      );
    }
  }

  return {
    ...parsed,
    resolvedAddresses: records.map((r) => r.address),
  };
}

/**
 * Fetch HTTP yang aman terhadap SSRF redirect (memverifikasi setiap hop 3xx).
 */
export async function safeFetch(url, options = {}) {
  const { maxRedirects = 5, timeoutMs = 10000, headers = {}, method = 'GET' } = options;
  let currentUrl = url;
  const visited = [];

  for (let hop = 0; hop <= maxRedirects; hop += 1) {
    await assertSafeTargetUrl(currentUrl);
    visited.push(currentUrl);

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const response = await fetch(currentUrl, {
        method,
        headers: {
          'User-Agent': 'BugScoutWeb-Verifier/1.0 (+https://bugscoutweb.local/bot-policy)',
          ...headers,
        },
        redirect: 'manual',
        signal: controller.signal,
      });

      if (response.status >= 300 && response.status < 400) {
        const location = response.headers.get('location');
        if (!location) {
          return { response, finalUrl: currentUrl, redirectChain: visited };
        }
        currentUrl = new URL(location, currentUrl).toString();
        continue;
      }

      return { response, finalUrl: currentUrl, redirectChain: visited };
    } finally {
      clearTimeout(timer);
    }
  }

  throw new Error(`Terlalu banyak redirect (> ${maxRedirects} hop).`);
}
