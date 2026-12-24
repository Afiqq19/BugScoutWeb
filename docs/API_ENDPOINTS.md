# Daftar Endpoint REST API — BugScoutWeb

Base URL default lokal: `http://localhost:4000/api`
Semua endpoint (kecuali Auth & Health) memerlukan header:
`Authorization: Bearer <JWT_TOKEN>`

---

## 1. Health Check
| Method | Endpoint | Deskripsi |
| :--- | :--- | :--- |
| `GET` | `/api/health` | Status kesehatan server API, MariaDB, dan Redis |

## 2. Autentikasi (`/api/auth`)
| Method | Endpoint | Deskripsi |
| :--- | :--- | :--- |
| `POST` | `/api/auth/register` | Daftar akun baru (`name`, `email`, `password`) |
| `POST` | `/api/auth/login` | Login dan mendapatkan JWT token |
| `GET` | `/api/auth/me` | Profil pengguna aktif + sisa kuota scan hari ini |
| `PATCH` | `/api/auth/profile` | Perbarui nama atau `telegram_chat_id` untuk notifikasi |

## 3. Dashboard Overview (`/api/dashboard`)
| Method | Endpoint | Deskripsi |
| :--- | :--- | :--- |
| `GET` | `/api/dashboard/overview` | Kartu metrik (total website, skor rata-rata, total kritis, kuota), tren keamanan, dan daftar scan terbaru |

## 4. Target Domain & Verifikasi (`/api/targets`)
| Method | Endpoint | Deskripsi |
| :--- | :--- | :--- |
| `GET` | `/api/targets` | Daftar target milik pengguna beserta status verifikasi & skor terbaru |
| `POST` | `/api/targets` | Daftarkan domain baru (validasi SSRF + buat token verifikasi otomatis) |
| `GET` | `/api/targets/:id` | Detail target + panduan verifikasi DNS TXT / Meta Tag / File |
| `POST` | `/api/targets/:id/verify` | Jalankan verifikasi kepemilikan domain (`method`: `dns_txt` \| `meta_tag` \| `file`) |
| `PUT` | `/api/targets/:id/credentials` | Simpan/perbarui kredensial akun uji coba (dienkripsi AES-256-GCM) |
| `DELETE` | `/api/targets/:id/credentials` | Hapus kredensial akun uji coba dari target |
| `DELETE` | `/api/targets/:id` | Hapus target beserta riwayat scan terkait |

## 5. Pemindaian & Laporan (`/api/scans`)
| Method | Endpoint | Deskripsi |
| :--- | :--- | :--- |
| `GET` | `/api/scans` | Riwayat seluruh scan milik pengguna (mendukung filter `targetId`, `status`) |
| `POST` | `/api/scans` | Mulai scan baru (`targetId`, `scanMode`: `quick`\|`deep`, `useAuthBot`, `rateLimitMs`, `timeoutMs`, `maxPages`). Cek verifikasi + masa berlaku + SSRF + kuota harian. |
| `GET` | `/api/scans/:id` | Detail lengkap scan: skor A-F, rincian kategori, temuan + OWASP + diff status, ringkasan AI, tech stack, dan screenshot bot |
| `POST` | `/api/scans/:id/cancel` | Membatalkan scan yang berstatus `queued` atau `running` |
| `GET` | `/api/scans/:id/compare` | Perbandingan temuan (`new`, `existing`, `resolved`) terhadap scan sebelumnya pada target yang sama |
| `GET` | `/api/scans/:id/pdf` | Unduh laporan keamanan lengkap dalam format **PDF** |

## 6. AI Assistant & Chat per Temuan (`/api/ai`)
| Method | Endpoint | Deskripsi |
| :--- | :--- | :--- |
| `GET` | `/api/ai/findings/:findingId/chat` | Ambil riwayat chat AI untuk satu temuan spesifik |
| `POST` | `/api/ai/findings/:findingId/chat` | Kirim pertanyaan ke AI terkait satu temuan (data sensitif disensor otomatis sebelum dikirim ke LLM) |
| `POST` | `/api/ai/scans/:scanId/regenerate` | Buat ulang ringkasan eksekutif AI untuk sebuah scan |

## 7. Penjadwalan Scan (`/api/schedules`)
| Method | Endpoint | Deskripsi |
| :--- | :--- | :--- |
| `GET` | `/api/schedules` | Daftar seluruh jadwal scan milik pengguna |
| `POST` | `/api/schedules` | Buat jadwal scan berkala (`targetId`, `scanMode`, `frequency`: `daily`\|`weekly`, `notifyChannel`: `email`\|`telegram`) |
| `PATCH` | `/api/schedules/:id` | Aktifkan/nonaktifkan atau ubah frekuensi/kanal notifikasi |
| `DELETE` | `/api/schedules/:id` | Hapus jadwal scan |

## 8. Audit Log & Kuota (`/api/audit`)
| Method | Endpoint | Deskripsi |
| :--- | :--- | :--- |
| `GET` | `/api/audit/logs` | Daftar audit log aktivitas pengguna (siapa memindai apa dan kapan) |
| `GET` | `/api/audit/quota` | Informasi kuota harian terpakai dan sisa kuota |
