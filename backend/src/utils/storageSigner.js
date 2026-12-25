import crypto from 'node:crypto';
import { env } from '../config/env.js';

const DEFAULT_TTL_SECONDS = 2 * 60 * 60; // 2 jam

function normalizeStorageRelPath(relPath) {
  return String(relPath || '')
    .replace(/\\/g, '/')
    .replace(/^\/+/, '');
}

function computeSignature(relPath, exp) {
  return crypto
    .createHmac('sha256', `${env.jwt.secret}::storage_v1`)
    .update(`${normalizeStorageRelPath(relPath)}:${exp}`)
    .digest('hex')
    .slice(0, 32);
}

/**
 * Buat URL /storage/<relPath>?exp=...&sig=... bertanda tangan HMAC-SHA256 (berlaku 2 jam)
 * agar tangkapan layar internal bot TIDAK bisa diakses publik tanpa otorisasi!
 */
export function buildSignedStorageUrl(relPath, ttlSeconds = DEFAULT_TTL_SECONDS) {
  const clean = normalizeStorageRelPath(relPath);
  const exp = Math.floor(Date.now() / 1000) + ttlSeconds;
  const sig = computeSignature(clean, exp);
  return `/storage/${clean}?exp=${exp}&sig=${sig}`;
}

export function verifyStorageSignature(relPath, expParam, sigParam) {
  const clean = normalizeStorageRelPath(relPath);
  const exp = Number(expParam);
  if (!clean || !Number.isFinite(exp) || !sigParam) return false;
  if (Math.floor(Date.now() / 1000) > exp) return false;

  const expected = computeSignature(clean, exp);
  const a = Buffer.from(String(sigParam), 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}
