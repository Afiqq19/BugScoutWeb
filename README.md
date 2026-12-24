# BugScoutWeb

**BugScoutWeb** adalah platform pemindaian keamanan dan audit website otomatis berbasis link dengan dukungan **bot terotorisasi (Playwright)** dan **ringkasan laporan AI berbahasa Indonesia** yang dipetakan ke **OWASP Top 10**.

---

## Fitur Utama

- **Verifikasi Kepemilikan Wajib:** DNS TXT record, HTML meta tag, atau upload file verifikasi dengan masa berlaku otomatis yang diperiksa ulang sebelum setiap pemindaian.
- **Proteksi SSRF Ketat:** Menolak `localhost`, IP privat/internal, cloud metadata, serta mengecek ulang DNS pada setiap redirect (mencegah redirect & DNS rebinding).
- **7 Modul Scanner Keamanan:** Security Headers, SSL/TLS & Domain, Tech Stack Detection, Broken Links & Exposed Paths, Cookie & CORS, Outdated JS Library (CVE), dan Email Spoofing (SPF & DMARC) — seluruhnya dipetakan ke **OWASP Top 10**.
- **Authenticated Bot Crawling (Playwright):** Login dengan akun uji coba terenkripsi **AES-256-GCM**, memeriksa console error, status HTTP, header internal, mengambil screenshot setiap halaman, dan menerapkan pagar keamanan ketat (dilarang klik tombol hapus/bayar/kirim/logout dan terkunci pada domain terverifikasi).
- **AI Reporting & Chat per Temuan:** Integrasi **Gemini Flash** / **GPT-4o-mini** dengan penyensoran data sensitif otomatis (*redaction*) sebelum dikirim ke LLM, panduan perbaikan, potongan konfigurasi siap-salin (Nginx/Apache/Laravel `.htaccess`), dan chat tanya-jawab per temuan.
- **Dashboard, Diff antar Scan & Export PDF:** Skor A–F, rincian per kategori, grafik tren, perbandingan temuan (`new`, `existing`, `resolved`), serta unduh laporan PDF.
- **Penjadwalan, Notifikasi & Kontrol Kuota:** Jadwal harian/mingguan, alert Email/Telegram untuk temuan kritis/SSL akan kadaluwarsa, audit log, batas kuota harian, dan tombol pembatalan scan.

---

## Struktur Proyek

```text
BugScoutWeb/
├── .env.example                 # Contoh konfigurasi environment lengkap
├── docker-compose.yml           # Orkestrasi MariaDB + Redis + Backend + Worker + Frontend
├── docs/
│   ├── API_ENDPOINTS.md         # Dokumentasi lengkap REST API
│   └── BOT_ETHICS_AND_BOUNDARIES.md # Batasan etis & keamanan bot Playwright
├── database/
│   ├── migrations/
│   │   ├── 001_initial_schema.sql # Skema lengkap MariaDB v10.5+ (utf8mb4)
│   │   └── 002_seed_demo.sql      # Seed opsional
│   └── migrate.js               # Script runner migrasi SQL
├── backend/                     # Node.js Express REST API + JWT + PDF + AI + Scheduler
│   └── src/
│       ├── config/              # Env, MariaDB pool, Redis/BullMQ queue
│       ├── middleware/          # Auth JWT, Quota harian, Error handler
│       ├── utils/               # AES-256-GCM crypto, SSRF guard, Redactor, Scoring
│       ├── services/            # Verification, AI LLM, PDF, Email/Telegram, Cron, Audit
│       ├── controllers/         # Auth, Dashboard, Target, Scan, AI, Schedule, Audit
│       └── routes/              # REST API router /api/*
├── worker/                      # BullMQ Worker + 7 Modul Scanner + Playwright Bot
│   └── src/
│       ├── scanners/            # Headers, SSL/TLS, TechStack, ExposedPaths, Cookie/CORS, OutdatedJS, Email
│       ├── bot/                 # Playwright authenticated crawler + Bot safety guard
│       ├── services/            # Scan orchestrator, AI report generator, Alert notifier
│       └── utils/               # OWASP mapper, SSRF-safe HTTP client, Redactor, Scoring
└── frontend/                    # React.js + Vite + Tailwind CSS + Recharts
    └── src/
        ├── components/          # Layout, Badges, Charts, CodeSnippet, ChatDrawer, VerificationModal
        ├── context/             # AuthContext
        ├── pages/               # Landing, Auth, Dashboard, Targets & Scan, Scan Detail, History & Audit
        └── services/            # API client & Demo Preview data
```

---

## Panduan Menjalankan Secara Lokal

### Prasyarat
- **Node.js** v18+ (disarankan v20+)
- **MariaDB** v10.5+ (charset `utf8mb4`)
- **Redis** v6+

### 1. Konfigurasi Environment
Salin `.env.example` menjadi `.env` di root proyek (dan bila perlu di `backend/.env` serta `worker/.env`):
```bash
cp .env.example .env
```
Isi kredensial `DB_*`, `REDIS_*`, `JWT_SECRET`, `ENCRYPTION_KEY` (64 karakter hex), dan `GEMINI_API_KEY` (atau `OPENAI_API_KEY`).

### 2. Migrasi Database MariaDB
Impor skema langsung via MariaDB client:
```bash
mysql -u root -p < database/migrations/001_initial_schema.sql
```
Atau gunakan script migrasi Node.js setelah install dependensi backend:
```bash
cd backend && npm install && node ../database/migrate.js
```

### 3. Jalankan Backend API (Termasuk Real Scanner tanpa Redis)
```bash
cd backend
npm install
npm run dev
# Berjalan di http://localhost:4000
# Akun Admin otomatis dibuat sesuai ADMIN_EMAIL & ADMIN_PASSWORD di .env
```

### 4. (Opsional) Jalankan Worker Terpisah (hanya jika `USE_REDIS_QUEUE=true`)
Jika `USE_REDIS_QUEUE=false` (default di `.env`), Backend sudah menjalankan seluruh 7 modul scanner REAL dan bot Playwright secara langsung tanpa perlu menyalakan Redis atau terminal worker terpisah.
Untuk mengaktifkan tangkapan layar Playwright (Deep Scan / Auth Bot), cukup install browser Chromium sekali:
```bash
cd worker
npx playwright install chromium
```

### 5. Jalankan Frontend React.js
```bash
cd frontend
npm install
npm run dev
# Berjalan di http://localhost:5173
```

### Opsi Alternatif: Docker Compose
```bash
cp .env.example .env
docker compose up --build
```

---

## Dokumentasi Tambahan

- **Daftar Lengkap Endpoint REST API:** [docs/API_ENDPOINTS.md](docs/API_ENDPOINTS.md)
- **Batasan Etis & Keamanan Bot:** [docs/BOT_ETHICS_AND_BOUNDARIES.md](docs/BOT_ETHICS_AND_BOUNDARIES.md)
- **Skema Database MariaDB:** [database/migrations/001_initial_schema.sql](database/migrations/001_initial_schema.sql)
