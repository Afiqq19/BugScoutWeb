/**
 * BugScoutWeb — Database Migration Runner (MariaDB)
 * Otomatis membuat database sesuai DB_NAME di .env (misal: db_bugscoutweb)
 * Jalankan dari folder backend: npm.cmd run migrate
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import mysql from 'mysql2/promise';
import dotenv from 'dotenv';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

dotenv.config({ path: path.resolve(__dirname, '../../../.env') });
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

async function runMigrations() {
  const host = process.env.DB_HOST || '127.0.0.1';
  const port = Number(process.env.DB_PORT || 3306);
  const user = process.env.DB_USER || 'root';
  const password = process.env.DB_PASSWORD || '';
  const dbName = (process.env.DB_NAME || 'bugscoutweb').replace(/[^a-zA-Z0-9_]/g, '');

  console.log(`[Migration] Menghubungkan ke MariaDB di ${host}:${port} (DB: ${dbName})...`);

  const connection = await mysql.createConnection({
    host,
    port,
    user,
    password,
    multipleStatements: true,
    charset: 'utf8mb4',
  });

  try {
    await connection.query(
      `CREATE DATABASE IF NOT EXISTS \`${dbName}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;`
    );
    await connection.query(`USE \`${dbName}\`;`);

    const migrationsDir = path.resolve(__dirname, '../../../database/migrations');
    const files = (await fs.readdir(migrationsDir))
      .filter((f) => f.endsWith('.sql') && !f.includes('seed'))
      .sort();

    for (const file of files) {
      const sqlPath = path.join(migrationsDir, file);
      const sql = await fs.readFile(sqlPath, 'utf8');
      console.log(`[Migration] Menjalankan ${file} ke database '${dbName}'...`);
      await connection.query(sql);
      console.log(`[Migration] Selesai: ${file}`);
    }

    console.log(`[Migration] Semua tabel di database '${dbName}' berhasil dibuat/diperbarui.`);
  } finally {
    await connection.end();
  }
}

runMigrations().catch((err) => {
  console.error('[Migration] Gagal menjalankan migrasi:', err.message);
  if (err.code === 'ECONNREFUSED') {
    console.error(
      '[Migration] Pastikan layanan MariaDB/MySQL (Laragon / XAMPP / MariaDB) sudah menyala.'
    );
  } else if (err.code === 'ER_ACCESS_DENIED_ERROR') {
    console.error(
      '[Migration] Username/password MariaDB ditolak. Periksa DB_USER dan DB_PASSWORD di .env.'
    );
  }
  process.exit(1);
});
