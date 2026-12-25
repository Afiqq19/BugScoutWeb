import dns from 'node:dns/promises';
import { createFinding } from '../utils/owaspMapper.js';

const TWO_PART_PUBLIC_SUFFIXES = new Set([
  'my.id',
  'co.id',
  'ac.id',
  'go.id',
  'or.id',
  'web.id',
  'sch.id',
  'biz.id',
  'net.id',
  'desa.id',
  'co.uk',
  'org.uk',
  'com.au',
  'com.sg',
  'com.my',
]);

/**
 * Menghasilkan daftar domain kandidat dari subdomain hingga organizational root domain
 * sesuai standar RFC 7489 DMARC (contoh: bugscout.xie.my.id -> ['bugscout.xie.my.id', 'xie.my.id']).
 */
export function getDomainLookupCandidates(hostname) {
  const clean = String(hostname || '')
    .toLowerCase()
    .replace(/^www\./, '')
    .replace(/\.$/, '');
  const parts = clean.split('.').filter(Boolean);
  if (parts.length <= 2) return clean ? [clean] : [];

  const lastTwo = parts.slice(-2).join('.');
  const minLabels = TWO_PART_PUBLIC_SUFFIXES.has(lastTwo) ? 3 : 2;
  if (parts.length <= minLabels) return [clean];

  const candidates = [];
  for (let i = 0; i <= parts.length - minLabels; i += 1) {
    candidates.push(parts.slice(i).join('.'));
  }
  return candidates;
}

async function lookupTxtMatching(domainList, prefix, matcherFn) {
  for (const dom of domainList) {
    const queryHost = prefix ? `${prefix}.${dom}` : dom;
    try {
      const raw = await dns.resolveTxt(queryHost);
      const records = raw.map((parts) => parts.join(''));
      const matched = records.find(matcherFn);
      if (matched) {
        return { record: matched, foundOn: queryHost };
      }
    } catch {
      // lanjut cek domain induk berikutnya
    }
  }
  return { record: null, foundOn: null };
}

/**
 * 7. Email Spoofing Check Scanner (SPF & DMARC) — v4.3.1 (RFC Organizational Domain Fallback)
 * Memeriksa TXT record SPF & DMARC pada subdomain sekaligus domain induknya (kompatibel Cloudflare Tunnel CNAME).
 */
export async function scanEmailSecurity(url, hostname, scanMode = 'quick') {
  const findings = [];
  const candidates = getDomainLookupCandidates(hostname);
  const primaryDomain = candidates[0] || String(hostname || '').replace(/^www\./i, '');
  const rootDomain = candidates[candidates.length - 1] || primaryDomain;

  // A. Cek SPF (cek subdomain dulu lalu domain induk)
  const spfHit = await lookupTxtMatching(candidates, '', (r) =>
    r.toLowerCase().startsWith('v=spf1')
  );

  if (!spfHit.record) {
    findings.push(
      createFinding({
        category: 'email_security',
        title: 'DNS Record SPF Tidak Ditemukan (Rentan Email Spoofing)',
        severity: 'medium',
        owaspKey: 'A05',
        urlAffected: url,
        evidenceSummary: `Tidak ditemukan TXT record v=spf1 pada ${candidates.join(' maupun ')}.`,
        remediation:
          'Tambahkan DNS TXT record SPF pada domain utama Anda di Cloudflare agar pihak luar tidak dapat memalsukan email atas nama domain Anda.',
        configSnippet: `# Cloudflare DNS TXT Record untuk ${rootDomain}\nType: TXT  |  Name: @  |  TTL: Auto\nContent: v=spf1 -all`,
      })
    );
  } else if (/\+all\b/i.test(spfHit.record)) {
    findings.push(
      createFinding({
        category: 'email_security',
        title: 'Konfigurasi SPF Terlalu Longgar (+all)',
        severity: 'high',
        owaspKey: 'A05',
        urlAffected: url,
        evidenceSummary: `SPF record pada ${spfHit.foundOn} mengandung "+all" (${spfHit.record}) yang mengizinkan server mana pun mengirim email atas nama domain Anda.`,
        remediation: 'Ubah akhiran +all menjadi ~all (SoftFail) atau -all (HardFail).',
        configSnippet: `v=spf1 -all`,
      })
    );
  }

  // B. Cek DMARC (cek _dmarc.<subdomain> lalu _dmarc.<domain induk> sesuai RFC 7489)
  const dmarcHit = await lookupTxtMatching(candidates, '_dmarc', (r) =>
    r.toLowerCase().startsWith('v=dmarc1')
  );

  if (!dmarcHit.record) {
    findings.push(
      createFinding({
        category: 'email_security',
        title: 'DNS Record DMARC Tidak Ditemukan',
        severity: 'medium',
        owaspKey: 'A05',
        urlAffected: url,
        evidenceSummary: `Tidak ditemukan TXT record v=DMARC1 pada ${candidates
          .map((c) => `_dmarc.${c}`)
          .join(' maupun ')}.`,
        remediation:
          'Tambahkan record DMARC pada Cloudflare DNS untuk menolak atau mengkarantina email palsu (phishing/spoofing).',
        configSnippet: `# Cloudflare DNS TXT Record untuk _dmarc.${rootDomain}\nType: TXT  |  Name: _dmarc  |  TTL: Auto\nContent: v=DMARC1; p=reject; sp=reject; pct=100`,
      })
    );
  } else if (/\bp\s*=\s*none\b/i.test(dmarcHit.record) && !/\bsp\s*=\s*(?:reject|quarantine)\b/i.test(dmarcHit.record)) {
    findings.push(
      createFinding({
        category: 'email_security',
        title: 'Kebijakan DMARC Masih dalam Mode Monitoring (p=none)',
        severity: 'low',
        owaspKey: 'A05',
        urlAffected: url,
        evidenceSummary: `Record DMARC pada ${dmarcHit.foundOn}: "${dmarcHit.record}". Kebijakan p=none tidak memblokir email spoofing.`,
        remediation:
          'Tingkatkan kebijakan DMARC dari p=none ke p=quarantine atau p=reject; sp=reject.',
        configSnippet: `v=DMARC1; p=reject; sp=reject; pct=100`,
      })
    );
  }

  // C. Deep Scan: Cek DNS CAA Record (mencegah penerbitan sertifikat SSL oleh CA yang tidak berwenang)
  if (scanMode === 'deep' && candidates.length > 0) {
    let hasCaa = false;
    for (const dom of candidates) {
      try {
        const caaRecords = await dns.resolveCaa(dom);
        if (Array.isArray(caaRecords) && caaRecords.length > 0) {
          hasCaa = true;
          break;
        }
      } catch {
        // lanjut cek domain induk
      }
    }
    if (!hasCaa) {
      findings.push(
        createFinding({
          category: 'email_security',
          title: 'DNS CAA Record Belum Dikonfigurasi',
          severity: 'low',
          owaspKey: 'A05',
          urlAffected: url,
          evidenceSummary: `Tidak ditemukan DNS CAA record pada ${candidates.join(' maupun ')}.`,
          remediation:
            'Tambahkan DNS CAA record (misal `0 issue "letsencrypt.org"` / `0 issue "pki.goog"`) agar hanya CA tepercaya yang boleh menerbitkan sertifikat SSL untuk domain Anda.',
        })
      );
    }
  }

  return findings;
}
