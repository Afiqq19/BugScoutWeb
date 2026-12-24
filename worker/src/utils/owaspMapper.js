import crypto from 'node:crypto';
import { redactSensitiveText } from './redactor.js';

export const OWASP_TOP_10 = {
  A01: 'A01:2021 - Broken Access Control',
  A02: 'A02:2021 - Cryptographic Failures',
  A03: 'A03:2021 - Injection',
  A04: 'A04:2021 - Insecure Design',
  A05: 'A05:2021 - Security Misconfiguration',
  A06: 'A06:2021 - Vulnerable and Outdated Components',
  A07: 'A07:2021 - Identification and Authentication Failures',
  A08: 'A08:2021 - Software and Data Integrity Failures',
  A09: 'A09:2021 - Security Logging and Monitoring Failures',
  A10: 'A10:2021 - Server-Side Request Forgery (SSRF)',
};

export function createFinding({
  category,
  title,
  severity,
  owaspKey = 'A05',
  urlAffected,
  evidenceSummary,
  remediation,
  configSnippet = null,
}) {
  const safeUrl = redactSensitiveText(urlAffected || '');
  const safeEvidence = redactSensitiveText(evidenceSummary || '');
  const fingerprint = crypto
    .createHash('sha256')
    .update(`${category}|${title}|${safeUrl}`)
    .digest('hex');

  return {
    fingerprint,
    category,
    title,
    severity,
    owasp_category: OWASP_TOP_10[owaspKey] || owaspKey,
    url_affected: safeUrl,
    evidence_summary: safeEvidence,
    remediation,
    config_snippet: configSnippet,
    status: 'new',
  };
}
