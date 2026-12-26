import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Muat .env dari root proyek lalu override jika ada backend/.env
dotenv.config({ path: path.resolve(__dirname, '../../../.env') });
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

export const env = {
  nodeEnv: process.env.NODE_ENV || 'development',
  port: Number(process.env.PORT || 4000),
  frontendUrl: process.env.FRONTEND_URL || 'http://localhost:5173',
  deployKey: process.env.DEPLOY_KEY || 'mss-191204',
  sastBaseDir: process.env.SAST_BASE_DIR || '',
  storageDir: path.resolve(
    __dirname,
    '../../../',
    process.env.STORAGE_DIR || 'storage'
  ),

  db: {
    host: process.env.DB_HOST || '127.0.0.1',
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER || 'bugscout_user',
    password: process.env.DB_PASSWORD || '',
    database: process.env.DB_NAME || 'bugscoutweb',
    connectionLimit: Number(process.env.DB_POOL_LIMIT || 10),
  },

  redis: {
    host: process.env.REDIS_HOST || '127.0.0.1',
    port: Number(process.env.REDIS_PORT || 6379),
    password: process.env.REDIS_PASSWORD || undefined,
  },

  jwt: {
    secret: process.env.JWT_SECRET || 'dev_insecure_jwt_secret_change_in_prod',
    expiresIn: process.env.JWT_EXPIRES_IN || '7d',
  },

  googleClientId: (process.env.GOOGLE_CLIENT_ID || '').trim(),
  paymentGatewayWebhookSecret: (process.env.PAYMENT_GATEWAY_WEBHOOK_SECRET || '').trim(),

  admin: {
    name: process.env.ADMIN_NAME || 'Admin BugScoutWeb',
    username: (process.env.ADMIN_USERNAME || 'admin').trim().toLowerCase(),
    email: (process.env.ADMIN_EMAIL || 'admin@bugscoutweb.local').trim().toLowerCase(),
    password: process.env.ADMIN_PASSWORD || 'AdminBugScout123!',
    dailyQuota: Number(process.env.ADMIN_DAILY_SCAN_QUOTA || 999),
  },

  useRedisQueue: process.env.USE_REDIS_QUEUE === 'true',

  encryptionKey:
    process.env.ENCRYPTION_KEY ||
    '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef',

  ai: {
    provider: (process.env.AI_PROVIDER || 'gemini').toLowerCase(),
    geminiApiKey:
      process.env.GEMINI_API_KEY && !process.env.GEMINI_API_KEY.includes('your_')
        ? process.env.GEMINI_API_KEY
        : '',
    geminiModel:
      process.env.GEMINI_MODEL && !process.env.GEMINI_MODEL.startsWith('gemini-2.0-flash')
        ? process.env.GEMINI_MODEL
        : 'gemini-3.8-flash',
    openaiApiKey:
      process.env.OPENAI_API_KEY && !process.env.OPENAI_API_KEY.includes('your_')
        ? process.env.OPENAI_API_KEY
        : '',
    openaiModel: process.env.OPENAI_MODEL || 'gpt-4o-mini',
  },

  verificationValidityDays: Number(process.env.VERIFICATION_VALIDITY_DAYS || 30),
  defaultDailyScanQuota: Number(process.env.DEFAULT_DAILY_SCAN_QUOTA || 10),
  defaultRateLimitMs: Number(process.env.DEFAULT_RATE_LIMIT_MS || 500),
  defaultRequestTimeoutMs: Number(process.env.DEFAULT_REQUEST_TIMEOUT_MS || 10000),
  deepScanMaxPages: Number(process.env.DEEP_SCAN_MAX_PAGES || 15),

  smtp: {
    host: process.env.SMTP_HOST || '',
    port: Number(process.env.SMTP_PORT || 587),
    secure: process.env.SMTP_SECURE === 'true',
    user: process.env.SMTP_USER || '',
    pass: process.env.SMTP_PASS || '',
    from: process.env.SMTP_FROM || 'BugScoutWeb <no-reply@bugscoutweb.local>',
  },

  telegram: {
    botToken: process.env.TELEGRAM_BOT_TOKEN || '',
    defaultChatId: process.env.TELEGRAM_DEFAULT_CHAT_ID || '',
  },
};
