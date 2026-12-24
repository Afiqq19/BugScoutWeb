import test from 'node:test';
import assert from 'node:assert/strict';
import { isForbiddenActionText, isSafeCrawlUrl, isMutatingHttpMethod } from '../src/bot/botSafetyGuard.js';
import { scanSecurityHeaders } from '../src/scanners/securityHeadersScanner.js';
import { scanOutdatedJsLibraries } from '../src/scanners/outdatedJsScanner.js';
import { scanTechStack } from '../src/scanners/techStackScanner.js';
import { applyDiffAgainstPrevious, calculateSecurityScores } from '../src/utils/scoring.js';

test('Bot safety guard blocks destructive/payment/logout actions and out-of-scope URLs', () => {
  assert.equal(isForbiddenActionText('Hapus Akun'), true);
  assert.equal(isForbiddenActionText('Delete Item'), true);
  assert.equal(isForbiddenActionText('Bayar Sekarang'), true);
  assert.equal(isForbiddenActionText('Checkout'), true);
  assert.equal(isForbiddenActionText('Kirim Pesan'), true);
  assert.equal(isForbiddenActionText('Logout'), true);
  assert.equal(isForbiddenActionText('Keluar'), true);
  assert.equal(isForbiddenActionText('Lihat Laporan'), false);
  assert.equal(isForbiddenActionText('Dashboard'), false);

  assert.equal(isSafeCrawlUrl('https://shop.example.com/products', 'shop.example.com'), true);
  assert.equal(isSafeCrawlUrl('https://evil.com/products', 'shop.example.com'), false);
  assert.equal(isSafeCrawlUrl('https://shop.example.com/logout', 'shop.example.com'), false);
  assert.equal(isSafeCrawlUrl('https://shop.example.com/checkout', 'shop.example.com'), false);
  assert.equal(isMutatingHttpMethod('DELETE'), true);
  assert.equal(isMutatingHttpMethod('GET'), false);
});

test('Security headers scanner detects missing headers and maps to OWASP Top 10', () => {
  const headers = new Headers();
  const findings = scanSecurityHeaders('https://example.com', headers);
  assert.ok(findings.length >= 4);
  assert.ok(findings.every((f) => f.owasp_category.startsWith('A0')));
  assert.ok(findings.some((f) => f.title.includes('Content-Security-Policy')));
  assert.ok(findings.some((f) => f.title.includes('Strict-Transport-Security')));
});

test('Outdated JS library scanner flags vulnerable jQuery and Lodash versions', () => {
  const html = `
    <html><head>
      <script src="https://cdn.example.com/js/jquery-1.12.4.min.js"></script>
      <script src="/assets/lodash-4.17.15.min.js"></script>
      <script src="/assets/jquery-3.7.1.min.js"></script>
    </head></html>`;
  const findings = scanOutdatedJsLibraries('https://example.com', html);
  assert.equal(findings.length, 2);
  assert.ok(findings.some((f) => f.title.includes('jQuery v1.12.4')));
  assert.ok(findings.some((f) => f.title.includes('Lodash v4.17.15')));
});

test('Tech stack scanner detects server disclosure and CMS', () => {
  const headers = new Headers({
    server: 'Apache/2.4.41 (Ubuntu)',
    'x-powered-by': 'PHP/7.4.3',
  });
  const html = '<html><head><meta name="generator" content="WordPress 6.4" /></head><body><img src="/wp-content/uploads/a.png"/></body></html>';
  const result = scanTechStack('https://example.com', headers, html);
  assert.ok(result.techStack.some((t) => t.name === 'WordPress'));
  assert.equal(result.findings.length, 2);
});

test('Worker diffing marks new, existing, and resolved findings accurately', () => {
  const prev = [
    { fingerprint: 'fp1', category: 'ssl_tls', title: 'Old Issue', severity: 'high', owasp_category: 'A02', url_affected: 'https://a.com', evidence_summary: 'x', remediation: 'y', config_snippet: null, status: 'new' },
    { fingerprint: 'fp2', category: 'security_headers', title: 'Persistent', severity: 'medium', owasp_category: 'A05', url_affected: 'https://a.com', evidence_summary: 'x', remediation: 'y', config_snippet: null, status: 'new' },
  ];
  const curr = [
    { fingerprint: 'fp2', category: 'security_headers', title: 'Persistent', severity: 'medium', owasp_category: 'A05', url_affected: 'https://a.com', evidence_summary: 'x', remediation: 'y', config_snippet: null, status: 'new' },
    { fingerprint: 'fp3', category: 'exposed_paths', title: 'New Issue', severity: 'critical', owasp_category: 'A05', url_affected: 'https://a.com/.env', evidence_summary: 'x', remediation: 'y', config_snippet: null, status: 'new' },
  ];
  const diffed = applyDiffAgainstPrevious(curr, prev);
  assert.equal(diffed.find((f) => f.fingerprint === 'fp1')?.status, 'resolved');
  assert.equal(diffed.find((f) => f.fingerprint === 'fp2')?.status, 'existing');
  assert.equal(diffed.find((f) => f.fingerprint === 'fp3')?.status, 'new');

  const scores = calculateSecurityScores(diffed);
  assert.equal(scores.score, 72);
  assert.equal(scores.grade, 'C');
});
