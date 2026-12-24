# BugScoutWeb — Spesifikasi Proyek & Prompt Pengembangan (v2)

Buat sebuah proyek aplikasi web bernama **BugScoutWeb** (platform pemindaian keamanan dan audit website otomatis berbasis link dengan bantuan bot terotorisasi dan ringkasan laporan AI).

---
buat nama filenya strukturr dan foldernya rapii yaa 
## 1. Tech Stack & Arsitektur

* **Frontend:** React.js + Tailwind CSS + library visualisasi grafik (Recharts atau Chart.js).
* **Backend API:** Python (**FastAPI**) atau **Node.js** (Express/Fastify) dengan autentikasi JWT.
* **Worker & Bot Engine (Background Job):**
  * **Message Queue:** Redis (dengan **Celery/RQ** jika Python, atau **BullMQ** jika Node.js).
  * **Automated Browser / Bot:** **Playwright** untuk *authenticated crawling* menggunakan akun uji coba (*test account*) pada website lama maupun SPA.
* **Database:** **MariaDB** (v10.5+ dengan charset `utf8mb4`).
* **AI Layer:** Integrasi API LLM (Gemini Flash / GPT-4o-mini direkomendasikan untuk efisiensi biaya) untuk mengolah temuan teknis menjadi laporan berbahasa Indonesia yang mudah dipahami.

---

## 2. Fitur Utama (MVP)

1. **Verifikasi Kepemilikan Target (Wajib)**
   * Sebelum pemindaian dijalankan, pengguna wajib membuktikan kepemilikan domain melalui **DNS TXT record**, **HTML meta tag**, atau **upload file verifikasi**.
   * Sistem menolak menjalankan scan pada domain yang belum berstatus `verified`.
   * Status verifikasi memiliki **masa berlaku** dan diperiksa ulang sebelum setiap scan dijalankan.

2. **Input URL & Konfigurasi Scan**
   * Pilihan mode: **Quick Scan** (pemeriksaan pasif cepat) dan **Deep Scan** (crawling halaman internal).
   * Pengaturan *rate limit* dan *timeout* agar aman dijalankan pada website lama (*legacy*).
   * **Proteksi SSRF:** sistem menolak target yang mengarah ke `localhost`, IP privat/internal, atau yang berpindah ke alamat tersebut lewat redirect/DNS rebinding.

3. **Modul Scanner (Passive & Basic Active Analysis)**
   * **Security Headers Check:** Memeriksa keberadaan dan konfigurasi `CSP`, `HSTS`, `X-Frame-Options`, `X-Content-Type-Options`, dan `Referrer-Policy`.
   * **SSL/TLS & Domain Check:** Mengecek masa berlaku sertifikat HTTPS dan protokol yang sudah usang.
   * **Tech Stack Detection:** Mendeteksi CMS, framework, dan versi server dari header/aset publik.
   * **Broken Links & Exposed Paths:** Mendeteksi tautan rusak serta file/direktori sensitif yang tidak sengaja terbuka (misal: `.env`, `phpinfo`, directory listing).
   * **Cookie & CORS Check:** Memeriksa atribut `Secure`, `HttpOnly`, `SameSite` pada cookie, serta konfigurasi CORS yang terlalu longgar.
   * **Outdated JS Library Check:** Mendeteksi library JavaScript usang yang memiliki CVE publik.
   * **Email Spoofing Check:** Memeriksa keberadaan dan konfigurasi SPF dan DMARC pada domain.
   * **OWASP Top 10 Mapping:** Setiap temuan dipetakan ke kategori OWASP Top 10 yang relevan agar laporan terlihat profesional dan mudah dirujuk.

4. **Fitur Bot / Authenticated Crawling**
   * Menggunakan **Playwright** dengan kredensial akun uji coba (*test account*) yang diberikan oleh pemilik website.
   * Kredensial disimpan dalam kondisi **terenkripsi** di MariaDB.
   * Bot masuk ke halaman login dan menelusuri halaman internal untuk memeriksa error console, status HTTP, serta konfigurasi header keamanan.
   * **Batasan aksi bot:** bot dilarang mengklik tombol hapus/bayar/kirim/logout, dan tidak boleh keluar dari domain yang sudah terverifikasi.
   * Bot mengambil **screenshot** setiap halaman yang dikunjungi untuk ditampilkan di laporan.

5. **AI Assistant & Reporting Engine**
   * Merangkum hasil scan mentah menjadi penjelasan berbahasa Indonesia yang ramah dibaca.
   * Mengelompokkan temuan berdasarkan tingkat risiko: `Low`, `Medium`, `High`, dan `Critical`.
   * Menyertakan rekomendasi perbaikan (*remediation guide*) untuk setiap temuan, termasuk **potongan konfigurasi siap-salin** (contoh: Nginx, Apache, Laravel `.htaccess`).
   * **Chat tanya-jawab per temuan:** pengguna bisa bertanya ke AI soal satu temuan spesifik ("ini bahayanya apa?", "cara perbaikinya di cPanel?").
   * Data sensitif (password, cookie, token) **disensor/di-redact** sebelum dikirim ke LLM.

6. **Dashboard, Riwayat Scan & Export PDF**
   * Kartu metrik (Total Website, Skor Keamanan Rata-rata, Total Temuan Kritis).
   * **Skor keamanan A–F** per website dengan rincian per kategori.
   * Grafik tren temuan dari waktu ke waktu dan fitur unduh laporan dalam format **PDF**.
   * **Perbandingan antar scan:** menandai temuan baru, sudah diperbaiki, atau masih ada sejak scan sebelumnya.

7. **Penjadwalan & Notifikasi**
   * Scan terjadwal berkala (harian/mingguan).
   * Notifikasi email/Telegram otomatis saat ditemukan temuan kritis atau sertifikat SSL mendekati kedaluwarsa.

8. **Audit & Kontrol Penggunaan**
   * Audit log: siapa memindai apa dan kapan.
   * Batas kuota jumlah scan per pengguna/hari (mengontrol biaya server & AI).
   * Tombol untuk membatalkan scan yang sedang berjalan.

---

## 3. Alur Sistem (High-Level Flow)

1. **User (React.js)** memasukkan URL target, memilih mode scan, dan (opsional) kredensial akun uji coba.
2. **Backend API** memvalidasi status verifikasi domain di **MariaDB** (termasuk masa berlaku verifikasi dan proteksi SSRF), lalu mengirim tugas ke **Redis Queue** dengan status `Queued`.
3. **Worker Service** mengambil tugas dari antrean, menjalankan modul scanner dan bot **Playwright** (dengan batasan aksi bot yang telah ditentukan).
4. **AI Layer** memproses ringkasan temuan teknis (setelah data sensitif disensor) menjadi rekomendasi perbaikan terstruktur, dipetakan ke OWASP Top 10.
5. Hasil disimpan ke **MariaDB**, dibandingkan dengan scan sebelumnya, dan antarmuka **React.js** diperbarui melalui *polling* atau WebSocket.
6. Jika ditemukan temuan kritis, sistem mengirim notifikasi ke user.

---

## 4. Rancangan Skema Database (MariaDB)

Siapkan tabel-tabel utama berikut:
* `users`: `id`, `name`, `email`, `password_hash`, `role`, `scan_quota_daily`, `created_at`
* `targets`: `id`, `user_id`, `domain_url`, `is_verified`, `verified_until`, `auth_credentials_encrypted`, `created_at`
* `target_verifications`: `id`, `target_id`, `method` (`dns_txt` / `meta_tag` / `file`), `token`, `verified_at`
* `scan_jobs`: `id`, `target_id`, `scan_mode` (`quick` / `deep`), `status` (`queued` / `running` / `completed` / `failed` / `cancelled`), `security_score`, `security_grade` (`A`-`F`), `started_at`, `finished_at`
* `findings`: `id`, `scan_job_id`, `category`, `title`, `severity` (`low` / `medium` / `high` / `critical`), `owasp_category`, `url_affected`, `evidence_summary`, `remediation`, `config_snippet`, `status` (`new` / `existing` / `resolved`)
* `ai_reports`: `id`, `scan_job_id`, `executive_summary`, `recommendations_md`, `created_at`
* `scan_schedules`: `id`, `target_id`, `frequency` (`daily` / `weekly`), `notify_channel` (`email` / `telegram`), `is_active`
* `audit_logs`: `id`, `user_id`, `action`, `target_id`, `scan_job_id`, `created_at`
* `ai_chat_messages`: `id`, `finding_id`, `user_id`, `role` (`user` / `ai`), `message`, `created_at`

---

## 5. Halaman Utama Frontend (React.js)

1. **Landing Page:** Ringkasan **BugScoutWeb**, cara kerja (3 langkah), dan tombol masuk/daftar.
2. **Dashboard Overview:** Kartu metrik utama, grafik tren keamanan, dan daftar scan terbaru.
3. **Targets & New Scan:** Form tambah domain, panduan verifikasi kepemilikan, opsi mode scan, penjadwalan, dan input akun uji coba.
4. **Scan Detail & AI Report:** Daftar temuan per tingkat risiko (dengan badge OWASP), panel chat AI per temuan, perbandingan dengan scan sebelumnya, screenshot bot, dan tombol **Download PDF**.
5. **Riwayat & Audit Log:** Daftar scan sebelumnya beserta log aktivitas pengguna.

---

## 6. Output yang Diharapkan dari Implementasi

* Struktur folder proyek yang rapi (dipisahkan antara `frontend/`, `backend/`, dan `worker/`).
* File migrasi/skema SQL lengkap untuk **MariaDB**.
* Contoh file `.env.example` untuk konfigurasi database, Redis, JWT secret, kunci enkripsi kredensial, dan API key AI.
* Daftar endpoint REST API utama beserta panduan menjalankan proyek secara lokal.
* Dokumentasi batasan etis bot (domain apa saja yang boleh di-crawl, aksi apa yang dilarang).
