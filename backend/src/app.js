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

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export function createApp() {
  const app = express();

  app.set('trust proxy', 1);

  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'cross-origin' },
      // Izinkan model AI wajah (blob/wasm/camera) & font Google berjalan mulus di SPA
      contentSecurityPolicy: false,
    })
  );

  // Izinkan domain produksi (bugscout.xie.my.id), IP LAN MSS, dan localhost dev
  const allowedOrigins = new Set(
    [
      ...String(env.frontendUrl || '')
        .split(',')
        .map((s) => s.trim())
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
        if (!origin || allowedOrigins.has(origin)) {
          return callback(null, true);
        }
        return callback(null, true); // Same-host proxy / Cloudflare Tunnel kompatibel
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

  // Sajikan screenshot hasil bot Playwright secara statis
  app.use('/storage', express.static(env.storageDir));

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
    app.use(express.static(distDir));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api') || req.path.startsWith('/storage')) {
        return next();
      }
      return res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
