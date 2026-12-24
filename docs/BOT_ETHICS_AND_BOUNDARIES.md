# Dokumentasi Batasan Etis & Keamanan Bot BugScoutWeb

Dokumen ini mendefinisikan aturan ketat dan batasan operasional yang diterapkan secara teknis (enforced in code) oleh **BugScoutWeb** untuk memastikan seluruh aktivitas pemindaian bersifat **legal, terotorisasi, non-destruktif, dan aman bagi website lama (*legacy*) maupun modern (SPA)**.

---

## 1. Domain yang Diizinkan untuk Dipindai

1. **Wajib Terverifikasi Kepemilikan:**
   - Bot dan modul scanner **hanya** akan memproses domain dengan status `is_verified = TRUE` di tabel `targets`.
   - Verifikasi wajib dibuktikan melalui salah satu dari 3 mekanisme:
     - **DNS TXT Record:** `bugscout-verify=<token>` pada domain target.
     - **HTML Meta Tag:** `<meta name="bugscout-verification" content="<token>" />` di halaman utama target.
     - **File Verifikasi:** `https://<domain>/.well-known/bugscout-verify-<token>.txt` berisi `<token>`.
2. **Validasi Masa Berlaku Berulang:**
   - Setiap verifikasi memiliki masa berlaku (`verified_until`, default 30 hari).
   - Status verifikasi diperiksa **dua kali**: saat request dibuat di Backend API dan saat job mulai dieksekusi di Worker.
3. **Scope Domain Ketat (Same-Origin / Strict Host Lock):**
   - Bot Playwright memblokir navigasi keluar dari hostname yang terverifikasi (`allowedHost`).
   - Tautan eksternal (pihak ketiga, media sosial, payment gateway, subdomain tak terverifikasi) tidak diikuti oleh crawler.

---

## 2. Proteksi SSRF & Larangan Target Internal

Modul `ssrfGuard.js` (diterapkan di Backend API dan Worker) menolak seluruh permintaan menuju:
- `localhost`, `*.local`, `*.internal`, `*.localhost`
- Loopback IPv4/IPv6 (`127.0.0.0/8`, `::1`)
- IP Privat RFC 1918 (`10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`)
- Link-Local & Cloud Metadata (`169.254.0.0/16`, termasuk `169.254.169.254`, `fe80::/10`)
- Carrier-Grade NAT (`100.64.0.0/10`), Unique Local IPv6 (`fc00::/7`), Multicast, dan Unspecified (`0.0.0.0/8`, `::`)
- Protokol non-HTTP/HTTPS (`file://`, `ftp://`, `gopher://`, `javascript:`)
- **Proteksi Redirect & DNS Rebinding:** Setiap hop redirect HTTP diverifikasi ulang alamat DNS-nya sebelum diikuti.

---

## 3. Aksi yang Dilarang bagi Bot Playwright

Modul `worker/src/bot/botSafetyGuard.js` menerapkan larangan keras berikut selama *authenticated crawling*:

| Kategori Aksi | Kebijakan | Contoh Teks/Atribut yang Diblokir |
| :--- | :--- | :--- |
| **Destruktif / Hapus Data** | **DILARANG** | `hapus`, `delete`, `remove`, `destroy`, `drop`, `truncate`, `reset`, `deactivate`, `archive`, `revoke` |
| **Transaksi / Pembayaran** | **DILARANG** | `bayar`, `pay`, `checkout`, `beli`, `buy`, `purchase`, `transfer`, `withdraw`, `order`, `confirm payment` |
| **Mutasi / Pengiriman Form** | **DILARANG** (kecuali form login test account) | `kirim`, `send`, `submit`, `save`, `simpan`, `publish`, `posting`, `create`, `update`, `approve`, `reject` |
| **Terminasi Sesi** | **DILARANG** | `logout`, `log out`, `sign out`, `keluar` |
| **Request Mutasi HTTP** | **DIBLOKIR DI NETWORK LAYER** | Request `POST`, `PUT`, `PATCH`, `DELETE` non-login di-abort otomatis oleh interceptor Playwright |
| **Eksploitasi Aktif** | **DILARANG** | Tidak ada SQL Injection payload, XSS exploit aktif, brute-force password, atau DoS/stress testing |

---

## 4. Perlindungan Website Lama (*Legacy*)

- **Rate Limiting Terkonfigurasi:** Jeda default `500 ms` (dapat diatur hingga `5000 ms`) antar request agar tidak membebani server dengan sumber daya terbatas.
- **Request Timeout:** Default `10.000 ms` per request untuk mencegah koneksi menggantung.
- **Batas Halaman (*Max Pages*):** Deep Scan membatasi jumlah halaman maksimal (default 15 halaman, maks 50) sehingga tidak terjadi *infinite crawl* pada kalender/paginasi.
- **Pembatalan Instan:** Pengguna dapat menekan tombol **Batalkan Scan** kapan saja; sinyal pembatalan dikirim via Redis dan worker menghentikan crawler secara aman.

---

## 5. Keamanan Kredensial & Privasi Data AI

1. **Enkripsi Kredensial Uji Coba:** Kredensial test account dienkripsi dengan **AES-256-GCM** (random IV + auth tag) sebelum disimpan di MariaDB dan hanya didekripsi di memori saat bot melakukan login.
2. **Redaksi Otomatis Sebelum LLM:** Modul `redactor.js` menyensor nilai `Cookie`, `Set-Cookie`, `Authorization`, JWT, API Key, password, dan session token menjadi `[REDACTED]` sebelum ringkasan temuan dikirim ke API LLM (Gemini / OpenAI).
3. **Jejak Audit Lengkap:** Setiap registrasi target, verifikasi, pemindaian, pembatalan, dan penghapusan dicatat di tabel `audit_logs`.
