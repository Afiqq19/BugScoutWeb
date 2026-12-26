import http from 'node:http';
import { createApp } from './app.js';
import { env } from './config/env.js';
import { pool, query } from './config/database.js';
import { closeRedisResources } from './config/redis.js';
import { startScanScheduler } from './services/schedulerService.js';
import { ensureAdminAccount } from './services/adminBootstrapService.js';
import { initSocketServer } from './services/chatSocketService.js';

// Cegah server crash akibat error socket/jaringan dari website target yang dipindai
process.on('unhandledRejection', (reason) => {
  console.error('[BugScoutWeb API] Unhandled Rejection (ditangani aman):', reason?.message || reason);
});

process.on('uncaughtException', (err) => {
  console.error('[BugScoutWeb API] Uncaught Exception (ditangani aman):', err?.message || err);
});

async function startServer() {
  try {
    await ensureAdminAccount();
  } catch (err) {
    console.error('[Startup] Gagal menyiapkan akun Admin di MariaDB:', err.message);
    console.error('[Startup] Pastikan MariaDB aktif dan jalankan: npm.cmd run migrate');
  }

  const app = createApp();
  const httpServer = http.createServer(app);
  initSocketServer(httpServer);

  const server = httpServer.listen(env.port, '0.0.0.0', async () => {
    console.log(`[BugScoutWeb API] Server REAL stabil aktif di http://127.0.0.1:${env.port}`);
    console.log(
      `[BugScoutWeb API] Mode eksekusi scan: ${
        env.useRedisQueue ? 'Redis BullMQ + Worker terpisah' : 'Real In-Process Engine (tanpa Redis)'
      }`
    );

    // Hanya bersihkan scan lama yang benar-benar menggantung (>3 menit) SETELAH server berhasil bind port
    await query(
      `UPDATE scan_jobs
       SET status = 'failed',
           progress_message = 'Terputus saat server restart',
           error_message = 'Server dihentikan saat pemindaian berlangsung. Silakan klik Scan Ulang.',
           finished_at = NOW()
       WHERE status IN ('queued', 'running')
         AND created_at < DATE_SUB(NOW(), INTERVAL 3 MINUTE)`
    ).catch(() => {});
  });

  const scheduler = startScanScheduler();

  async function shutdown(signal) {
    console.log(`[BugScoutWeb API] Menerima sinyal ${signal}, menutup layanan...`);
    scheduler.dailyTask.stop();
    scheduler.weeklyTask.stop();
    server.close(async () => {
      await closeRedisResources();
      await pool.end().catch(() => {});
      process.exit(0);
    });
  }

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

startServer();
