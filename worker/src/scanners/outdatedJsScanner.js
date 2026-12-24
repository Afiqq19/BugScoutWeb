import * as cheerio from 'cheerio';
import { createFinding } from '../utils/owaspMapper.js';

/**
 * Daftar basis pengetahuan library JavaScript frontend usang dengan CVE publik.
 */
const VULNERABLE_JS_SIGNATURES = [
  {
    name: 'jQuery',
    regex: /jquery(?:[-.](\d+\.\d+\.\d+))(?:\.min)?\.js/i,
    minSafeVersion: '3.5.0',
    cve: 'CVE-2020-11022, CVE-2020-11023 (XSS via HTML manipulation)',
    severity: 'medium',
  },
  {
    name: 'Bootstrap',
    regex: /bootstrap(?:[-.](\d+\.\d+\.\d+))(?:\.bundle)?(?:\.min)?\.js/i,
    minSafeVersion: '4.3.1',
    cve: 'CVE-2019-8331 (XSS pada tooltip/popover data-template)',
    severity: 'medium',
  },
  {
    name: 'AngularJS (1.x)',
    regex: /angular(?:[-.](\d+\.\d+\.\d+))(?:\.min)?\.js/i,
    minSafeVersion: '2.0.0',
    cve: 'End-of-Life & CVE-2022-25869 (XSS / Sandbox Escape)',
    severity: 'high',
  },
  {
    name: 'Lodash',
    regex: /lodash(?:[-.](\d+\.\d+\.\d+))(?:\.min)?\.js/i,
    minSafeVersion: '4.17.21',
    cve: 'CVE-2021-23337, CVE-2020-8203 (Command Injection & Prototype Pollution)',
    severity: 'high',
  },
  {
    name: 'Moment.js',
    regex: /moment(?:[-.](\d+\.\d+\.\d+))(?:\.min)?\.js/i,
    minSafeVersion: '2.29.4',
    cve: 'CVE-2022-31129 (ReDoS pada parsing string tanggal)',
    severity: 'medium',
  },
];

function compareSemver(a, b) {
  const pa = a.split('.').map(Number);
  const pb = b.split('.').map(Number);
  for (let i = 0; i < 3; i += 1) {
    const diff = (pa[i] || 0) - (pb[i] || 0);
    if (diff !== 0) return diff;
  }
  return 0;
}

/**
 * 6. Outdated JS Library Check Scanner
 * Mendeteksi library JavaScript frontend yang sudah usang dan memiliki CVE publik.
 */
export function scanOutdatedJsLibraries(url, html = '') {
  const findings = [];
  const $ = cheerio.load(html || '');
  const seen = new Set();

  $('script[src]').each((_, el) => {
    const src = ($(el).attr('src') || '').trim();
    if (!src) return;

    for (const sig of VULNERABLE_JS_SIGNATURES) {
      const match = src.match(sig.regex);
      if (match && match[1]) {
        const version = match[1];
        const key = `${sig.name}@${version}`;
        if (seen.has(key)) continue;

        if (compareSemver(version, sig.minSafeVersion) < 0) {
          seen.add(key);
          findings.push(
            createFinding({
              category: 'outdated_js',
              title: `Library JavaScript Usang Terdeteksi: ${sig.name} v${version}`,
              severity: sig.severity,
              owaspKey: 'A06',
              urlAffected: url,
              evidenceSummary: `Skrip "${src}" menggunakan ${sig.name} versi ${version} (di bawah versi aman ${sig.minSafeVersion}). Referensi kerentanan: ${sig.cve}.`,
              remediation: `Perbarui ${sig.name} ke versi ${sig.minSafeVersion} atau lebih baru, lalu uji kompatibilitas fitur frontend Anda.`,
              configSnippet: `# Contoh pembaruan via npm\nnpm install ${sig.name.toLowerCase().split(' ')[0]}@latest`,
            })
          );
        }
      }
    }
  });

  return findings;
}
