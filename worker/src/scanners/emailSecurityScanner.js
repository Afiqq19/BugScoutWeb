import dns from 'node:dns/promises';
import { createFinding } from '../utils/owaspMapper.js';

function getApexDomain(hostname) {
  return hostname.replace(/^www\./i, '');
}

/**
 * 7. Email Spoofing Check Scanner (SPF & DMARC)
 * Memeriksa keberadaan dan kekuatan kebijakan SPF serta DMARC pada DNS domain.
 */
export async function scanEmailSecurity(url, hostname) {
  const findings = [];
  const domain = getApexDomain(hostname);

  // A. Cek SPF (TXT record pada root domain)
  let txtRecords = [];
  try {
    const raw = await dns.resolveTxt(domain);
    txtRecords = raw.map((parts) => parts.join(''));
  } catch {
    txtRecords = [];
  }

  const spfRecord = txtRecords.find((r) => r.toLowerCase().startsWith('v=spf1'));
  if (!spfRecord) {
    findings.push(
      createFinding({
        category: 'email_security',
        title: 'DNS Record SPF Tidak Ditemukan (Rentan Email Spoofing)',
        severity: 'medium',
        owaspKey: 'A05',
        urlAffected: url,
        evidenceSummary: `Tidak ditemukan TXT record v=spf1 pada domain ${domain}.`,
        remediation:
          'Tambahkan DNS TXT record SPF untuk menentukan server pengirim email resmi domain Anda agar pihak luar tidak mudah memalsukan email atas nama domain Anda.',
        configSnippet: `# DNS TXT Record untuk ${domain}\nHost: @\nType: TXT\nValue: v=spf1 include:_spf.google.com ~all`,
      })
    );
  } else if (/\+all\b/i.test(spfRecord)) {
    findings.push(
      createFinding({
        category: 'email_security',
        title: 'Konfigurasi SPF Terlalu Longgar (+all)',
        severity: 'high',
        owaspKey: 'A05',
        urlAffected: url,
        evidenceSummary: `SPF record mengandung "+all" (${spfRecord}) yang mengizinkan server mana pun mengirim email atas nama ${domain}.`,
        remediation: 'Ubah akhiran +all menjadi ~all (SoftFail) atau -all (HardFail).',
        configSnippet: `v=spf1 include:_spf.provider-anda.com -all`,
      })
    );
  }

  // B. Cek DMARC (TXT record pada _dmarc.<domain>)
  let dmarcRecords = [];
  try {
    const rawDmarc = await dns.resolveTxt(`_dmarc.${domain}`);
    dmarcRecords = rawDmarc.map((parts) => parts.join(''));
  } catch {
    dmarcRecords = [];
  }

  const dmarcRecord = dmarcRecords.find((r) => r.toLowerCase().startsWith('v=dmarc1'));
  if (!dmarcRecord) {
    findings.push(
      createFinding({
        category: 'email_security',
        title: 'DNS Record DMARC Tidak Ditemukan',
        severity: 'medium',
        owaspKey: 'A05',
        urlAffected: url,
        evidenceSummary: `Tidak ditemukan TXT record v=DMARC1 pada _dmarc.${domain}.`,
        remediation:
          'Tambahkan record DMARC untuk menginstruksikan penyedia email menolak atau mengkarantina email palsu (phishing/spoofing).',
        configSnippet: `# DNS TXT Record untuk _dmarc.${domain}\nHost: _dmarc\nType: TXT\nValue: v=DMARC1; p=quarantine; rua=mailto:dmarc@${domain}; pct=100`,
      })
    );
  } else if (/p\s*=\s*none\b/i.test(dmarcRecord)) {
    findings.push(
      createFinding({
        category: 'email_security',
        title: 'Kebijakan DMARC Masih dalam Mode Monitoring (p=none)',
        severity: 'low',
        owaspKey: 'A05',
        urlAffected: url,
        evidenceSummary: `Record DMARC saat ini: "${dmarcRecord}". Kebijakan p=none tidak memblokir email spoofing.`,
        remediation:
          'Setelah memantau laporan DMARC, tingkatkan kebijakan secara bertahap dari p=none ke p=quarantine lalu p=reject.',
        configSnippet: `v=DMARC1; p=quarantine; rua=mailto:dmarc@${domain}; adkim=s; aspf=s`,
      })
    );
  }

  return findings;
}
