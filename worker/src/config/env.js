import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

dotenv.config({ path: path.resolve(__dirname, '../../../.env') });
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

export const env = {
  nodeEnv: process.env.NODE_ENV || 'development',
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
    geminiModel: process.env.GEMINI_MODEL || 'gemini-2.0-flash',
    openaiApiKey:
      process.env.OPENAI_API_KEY && !process.env.OPENAI_API_KEY.includes('your_')
        ? process.env.OPENAI_API_KEY
        : '',
    openaiModel: process.env.OPENAI_MODEL || 'gpt-4o-mini',
  },

  workerConcurrency: Number(process.env.WORKER_CONCURRENCY || 2),
  botHeadless: process.env.BOT_HEADLESS !== 'false',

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
