export const TERMS_SECTIONS = [
  {
    id: 'pasal-1',
    title: '1. Kepemilikan Target & Izin Resmi Pengujian (Authorized Use Only)',
    tone: 'cyan',
    points: [
      'Layanan Scan Website (URL), Bot Login/Uji Kredensial, maupun Audit Kodingan (SAST & CVE) hanya boleh digunakan untuk menguji website, server, IP, aplikasi, atau source code milik Anda sendiri atau yang memiliki izin resmi tertulis dari pemilik sah sistem tersebut.',
      'Pengguna wajib memastikan bahwa setiap domain/URL yang dimasukkan ke kolom pemindaian merupakan aset yang berwenang untuk diaudit oleh Pengguna.',
    ],
  },
  {
    id: 'pasal-2',
    title: '2. Larangan Keras Penyalahgunaan, Serangan Siber & DDoS',
    tone: 'rose',
    points: [
      'DILARANG KERAS menggunakan fitur BugScoutWeb untuk menyerang, merusak (defacement), mencuri data/kredensial, melakukan pemindaian massal tanpa izin (unauthorized scanning/reconnaissance), melakukan serangan brute-force akun pihak lain, atau melancarkan gangguan lalu lintas/DDoS terhadap sistem siapa pun.',
      'Dilarang mencoba memanipulasi, membypass, atau mengekstrak kode/infrastruktur server BugScoutWeb maupun akun pengguna lain.',
    ],
  },
  {
    id: 'pasal-3',
    title: '3. Tanggung Jawab Hukum Penuh & Ganti Rugi (Pasal Pertanggungjawaban / UU ITE)',
    tone: 'amber',
    points: [
      'Pengguna memikul TANGGUNG JAWAB HUKUM SEPENUHNYA secara pribadi — baik secara perdata maupun pidana — atas setiap URL, domain, file, dan aktivitas pemindaian yang dijalankan melalui akun miliknya sesuai hukum yang berlaku (termasuk ketentuan UU Informasi dan Transaksi Elektronik / UU ITE mengenai akses ilegal dan gangguan sistem elektronik).',
      'Pengelola/Admin BugScoutWeb bertindak murni sebagai penyedia perangkat lunak audit keamanan dan dibebaskan dari segala tuntutan hukum, klaim ganti rugi, maupun akibat hukum atas pelanggaran yang dilakukan oleh Pengguna.',
    ],
  },
  {
    id: 'pasal-4',
    title: '4. Bukti Persetujuan Elektronik, Pelaporan & Pemblokiran Permanen',
    tone: 'rose',
    points: [
      'Saat Anda mencentang dan menyetujui ketentuan ini, sistem mencatat waktu persetujuan (WIB), alamat IP, informasi perangkat/browser, email Google, dan Nomor Pengguna (NP 5 digit) Anda secara permanen sebagai bukti persetujuan elektronik yang sah dan terverifikasi di basis data.',
      'Apabila ada pihak ketiga, pemilik website, atau otoritas berwenang melaporkan adanya aktivitas pemindaian/serangan tanpa izin dari akun Anda, Admin berhak MENONAKTIFKAN / MEMBLOKIR AKUN SECARA PERMANEN SEKETIKA tanpa pemberitahuan sebelumnya dan tanpa pengembalian dana (no refund), serta dapat menyerahkan log aktivitas terkait kepada penegak hukum apabila diminta secara resmi.',
    ],
  },
  {
    id: 'pasal-5',
    title: '5. Paket Layanan, Kuota Scan/SAST & Masa Aktif 30 Hari',
    tone: 'indigo',
    points: [
      'Paket Eceran (Scan Website 1x, Audit Kodingan 1x, dan Komplit 1 Proyek) berlaku sesuai jumlah sisa kuota masing-masing. Paket Member Pro Bulanan aktif tepat 30 hari kalender sejak tanggal aktivasi (seluruh sisa kuota otomatis berakhir saat masa 30 hari selesai).',
      'Pembelian paket yang sudah dikonfirmasi tidak dapat dibatalkan; kendala transaksi QRIS atau bug sistem dapat dilaporkan melalui menu FAQ & Lapor Bug atau tombol Chat Admin.',
    ],
  },
];

export const PRIVACY_SECTIONS = [
  {
    id: 'privasi-1',
    title: '1. Data Akun Google & Nomor Pengguna (NP 5 Digit)',
    points: [
      'Saat login dengan Akun Google, BugScoutWeb hanya menyimpan nama tampilan, alamat email, foto profil, dan menerbitkan Nomor Pengguna (NP) 5 digit unik untuk isolasi ruang kerja dan identifikasi transaksi.',
    ],
  },
  {
    id: 'privasi-2',
    title: '2. Kerahasiaan Hasil Scan, Source Code SAST & Bukti Pembayaran',
    points: [
      'Kode sumber lokal yang dipindai pada fitur Audit Kodingan (SAST), laporan PDF kerentanan, serta tangkapan layar bukti bayar QRIS hanya dapat diakses oleh akun Anda dan Admin untuk keperluan verifikasi; tidak pernah dibagikan atau dijual ke pihak ketiga.',
      'Seluruh gambar screenshot hasil bot Playwright dilindungi tanda tangan digital HMAC-SHA256 dengan masa kedaluwarsa dan tidak dapat dibuka secara publik tanpa izin. Pengguna dapat menghapus riwayat scan/audit kapan saja.',
    ],
  },
  {
    id: 'privasi-3',
    title: '3. Log Keamanan & Audit Elektronik',
    points: [
      'Demi keamanan sistem dan kepatuhan hukum, sistem mencatat log autentikasi, log persetujuan Syarat & Ketentuan (tanggal, jam WIB, alamat IP, versi), serta riwayat target scan.',
    ],
  },
];
