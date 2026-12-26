import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import { env } from './config/env.js';
import apiRoutes from './routes/index.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';
import { verifyStorageSignature } from './utils/storageSigner.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export function createApp() {
  const app = express();

  app.set('trust proxy', 1);

  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'cross-origin' },
      crossOriginOpenerPolicy: { policy: 'same-origin-allow-popups' },
      contentSecurityPolicy: {
        useDefaults: false,
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'", "'wasm-unsafe-eval'", 'https://accounts.google.com'],
          styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com', 'https://accounts.google.com'],
          fontSrc: ["'self'", 'data:', 'https://fonts.gstatic.com'],
          imgSrc: ["'self'", 'data:', 'blob:', 'https:'],
          connectSrc: [
            "'self'",
            'data:',
            'blob:',
            'ws:',
            'wss:',
            'https://accounts.google.com',
            'https://oauth2.googleapis.com',
          ],
          frameSrc: ["'self'", 'https://accounts.google.com'],
          mediaSrc: ["'self'", 'blob:'],
          workerSrc: ["'self'", 'blob:'],
          objectSrc: ["'none'"],
          baseUri: ["'self'"],
          frameAncestors: ["'self'"],
        },
      },
    })
  );

  // Batasi izin perangkat browser (kamera hanya domain sendiri demi Face ID)
  // + X-Robots-Tag: izinkan indeks Google KHUSUS halaman publik (Landing Page /), kunci noindex di Admin, API & aplikasi internal!
  app.use((req, res, next) => {
    res.setHeader(
      'Permissions-Policy',
      'camera=(self), microphone=(), geolocation=(), payment=(), usb=()'
    );
    const p = req.path || '/';
    const isPublicSeoPath =
      p === '/' ||
      p === '/robots.txt' ||
      p === '/sitemap.xml' ||
      p.startsWith('/assets/branding/');
    res.setHeader(
      'X-Robots-Tag',
      isPublicSeoPath ? 'index, follow' : 'noindex, nofollow, noarchive'
    );
    next();
  });

  // Whitelist ketat CORS: hanya domain resmi BugScoutWeb & localhost dev (blokir origin asing!)
  const allowedOrigins = new Set(
    [
      ...String(env.frontendUrl || '')
        .split(',')
        .map((s) => s.trim().replace(/\/$/, ''))
        .filter(Boolean),
      'https://bugscout.xie.my.id',
      'http://192.168.1.100:5001',
      'http://localhost:5173',
      'http://localhost:5001',
    ]
  );

  app.use(
    cors({
      origin(origin, callback) {
        if (!origin) {
          return callback(null, true);
        }
        const normalizedOrigin = origin.replace(/\/$/, '');
        if (allowedOrigins.has(normalizedOrigin)) {
          return callback(null, true);
        }
        // Tolak origin asing agar tidak memantulkan Access-Control-Allow-Origin sembarang
        return callback(null, false);
      },
      credentials: true,
    })
  );

  app.use(express.json({ limit: '2mb' }));
  app.use(express.urlencoded({ extended: true }));

  app.use(
    '/api',
    rateLimit({
      windowMs: 60 * 1000,
      max: 240,
      standardHeaders: true,
      legacyHeaders: false,
      message: {
        success: false,
        code: 'RATE_LIMITED',
        message: 'Terlalu banyak permintaan. Silakan coba lagi sebentar lagi.',
      },
    })
  );

  // Sajikan screenshot hasil bot Playwright HANYA jika membawa tanda tangan HMAC-SHA256 valid (anti akses publik langsung!)
  app.use('/storage', (req, res, next) => {
    const relPath = decodeURIComponent(String(req.path || '')).replace(/^\/+/, '');
    if (relPath.includes('..') || !verifyStorageSignature(relPath, req.query.exp, req.query.sig)) {
      return res.status(403).json({
        success: false,
        code: 'STORAGE_FORBIDDEN',
        message: 'Akses langsung ke file screenshot ditolak (tanda tangan tidak valid atau kedaluwarsa).',
      });
    }
    res.setHeader('Cache-Control', 'private, max-age=1800');
    return next();
  });
  app.use('/storage', express.static(env.storageDir, { dotfiles: 'deny', index: false }));

  // REST API Routes
  app.use('/api', apiRoutes);

  // Mode Produksi / Docker Single-Container: sajikan build React SPA (frontend/dist)
  const frontendDistDir = path.resolve(__dirname, '../../frontend/dist');
  const altFrontendDistDir = path.resolve(__dirname, '../../../frontend/dist');
  const distDir = fs.existsSync(frontendDistDir)
    ? frontendDistDir
    : fs.existsSync(altFrontendDistDir)
    ? altFrontendDistDir
    : null;

  if (distDir) {
    // Sajikan file statis build React SPA (tanpa auto-index agar header no-cache index.html selalu aktif)
    app.use(express.static(distDir, { index: false }));

    app.get('*', (req, res, next) => {
      // Jangan pernah fallback ke index.html untuk API, storage, atau chunk /assets/* yang sudah kedaluwarsa (kembalikan 404 bersih)
      if (
        req.path.startsWith('/api') ||
        req.path.startsWith('/storage') ||
        req.path.startsWith('/assets/')
      ) {
        return next();
      }
      // Jangan pernah cache index.html di browser/Cloudflare agar pasca-deploy selalu memuat chunk terbaru!
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
      res.setHeader('Pragma', 'no-cache');
      res.setHeader('Expires', '0');
      return res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
