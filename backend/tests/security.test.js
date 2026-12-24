import test from 'node:test';
import assert from 'node:assert/strict';
import { encryptSecret, decryptSecret } from '../src/utils/crypto.js';
import {
  isPrivateOrReservedIp,
  parseAndValidateUrlSyntax,
} from '../src/utils/ssrfGuard.js';
import { redactSensitiveText, redactObjectDeep } from '../src/utils/redactor.js';
import { calculateSecurityScores, compareScanFindings, scoreToGrade } from '../src/utils/scoring.js';
import { compareFaceDescriptors } from '../src/utils/faceMath.js';

test('AES-256-GCM encryption & decryption round-trip', () => {
  const original = { loginUrl: 'https://example.com/login', username: 'qa@example.com', password: 'SuperSecret!123' };
  const encrypted = encryptSecret(original);
  assert.ok(encrypted.startsWith('v1:'));
  assert.ok(!encrypted.includes('SuperSecret!123'));
  const decrypted = JSON.parse(decryptSecret(encrypted));
  assert.deepEqual(decrypted, original);
});

test('SSRF guard blocks localhost, private IPv4/IPv6, and cloud metadata', () => {
  assert.equal(isPrivateOrReservedIp('127.0.0.1'), true);
  assert.equal(isPrivateOrReservedIp('10.0.0.5'), true);
  assert.equal(isPrivateOrReservedIp('172.16.4.1'), true);
  assert.equal(isPrivateOrReservedIp('192.168.1.10'), true);
  assert.equal(isPrivateOrReservedIp('169.254.169.254'), true);
  assert.equal(isPrivateOrReservedIp('::1'), true);
  assert.equal(isPrivateOrReservedIp('::ffff:127.0.0.1'), true);
  assert.equal(isPrivateOrReservedIp('8.8.8.8'), false);

  assert.throws(() => parseAndValidateUrlSyntax('http://localhost:3000'), /SSRF/);
  assert.throws(() => parseAndValidateUrlSyntax('http://127.0.0.1/admin'), /SSRF/);
  assert.throws(() => parseAndValidateUrlSyntax('http://169.254.169.254/latest/meta-data'), /SSRF/);
  assert.throws(() => parseAndValidateUrlSyntax('file:///etc/passwd'), /HTTP/);

  const valid = parseAndValidateUrlSyntax('https://example.com/app/');
  assert.equal(valid.hostname, 'example.com');
  assert.equal(valid.normalizedUrl, 'https://example.com/app');
});

test('Sensitive data redactor masks passwords, cookies, JWTs, and API keys', () => {
  const raw =
    'Authorization: Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV_adQssw5c\n' +
    'Cookie: PHPSESSID=abc123secret; laravel_session=xyz999\n' +
    'password=MySecretPassword123 api_key=AIzaSyD12345678901234567890123456789';

  const redacted = redactSensitiveText(raw);
  assert.ok(!redacted.includes('SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV_adQssw5c'));
  assert.ok(!redacted.includes('PHPSESSID=abc123secret'));
  assert.ok(!redacted.includes('MySecretPassword123'));
  assert.ok(!redacted.includes('AIzaSyD12345678901234567890123456789'));

  const obj = redactObjectDeep({ title: 'Test', password: 'abc', nested: { token: 'xyz' } });
  assert.equal(obj.password, '[REDACTED]');
  assert.equal(obj.nested.token, '[REDACTED]');
});

test('Security score calculation and scan diffing', () => {
  const current = [
    { fingerprint: 'a', category: 'security_headers', severity: 'high', status: 'new' },
    { fingerprint: 'b', category: 'ssl_tls', severity: 'medium', status: 'existing' },
  ];
  const previous = [
    { fingerprint: 'b', category: 'ssl_tls', severity: 'medium', status: 'new' },
    { fingerprint: 'c', category: 'exposed_paths', severity: 'critical', status: 'new' },
  ];

  const scores = calculateSecurityScores(current);
  assert.equal(scores.score, 82);
  assert.equal(scores.grade, 'B');
  assert.equal(scoreToGrade(95), 'A');
  assert.equal(scoreToGrade(20), 'F');

  const diff = compareScanFindings(current, previous);
  assert.equal(diff.summary.newCount, 1);
  assert.equal(diff.summary.existingCount, 1);
  assert.equal(diff.summary.resolvedCount, 1);
});

test('Face descriptor comparison matches similar vectors and rejects strangers', () => {
  const base = Array.from({ length: 128 }, (_, i) => Math.sin(i) * 0.2);
  const similar = base.map((v) => v + 0.01);
  const stranger = Array.from({ length: 128 }, (_, i) => Math.cos(i) * 0.5);

  const ok = compareFaceDescriptors(base, similar);
  assert.equal(ok.matched, true);
  assert.ok(ok.confidence >= 80);

  const fail = compareFaceDescriptors(base, stranger);
  assert.equal(fail.matched, false);
});
