import React, { useEffect, useState } from 'react';
import {
  HelpCircle,
  Bug,
  FileText,
  ChevronDown,
  ChevronUp,
  Send,
  Upload,
  CheckCircle2,
  Clock,
  XCircle,
  AlertTriangle,
  Loader2,
  MessageSquare,
  ShieldCheck,
} from 'lucide-react';
import { api } from '../services/api.js';
import { useAuth } from '../context/AuthContext.jsx';
import { getSupportSocket } from '../services/socketClient.js';

const FAQ_ITEMS = [
  {
    q: 'Apa itu Nomor Pengguna (NP) 5 digit dan No. Registrasi Pembayaran (#BSW-...)?',
    a: 'NP (Nomor Pengguna) adalah kode unik 5 angka milik akun Anda (contoh: 39250) untuk memudahkan Admin mengenali akun Anda saat chat atau pengecekan saldo. Sedangkan No. Registrasi Pembayaran (#BSW-...) adalah kode unik setiap tagihan/transaksi QRIS yang Anda buat.',
  },
  {
    q: 'Bagaimana jika saya sudah transfer QRIS tetapi kuota belum aktif / sistem sempat error?',
    a: 'Jangan khawatir! Anda bisa menekan tombol "Chat Admin" di pojok kanan bawah atau di halaman Paket & QRIS, lalu sebutkan NP 5 digit Anda. Admin dapat mengecek mutasi dana masuk dan langsung mengaktifkan paket/kuota Anda secara manual beserta No. Reg Pembayaran resmi.',
  },
  {
    q: 'Apakah Chat Admin dijawab oleh AI atau manusia?',
    a: 'Saat Admin sedang online & aktif di ruang chat, pesan Anda langsung ditangani Admin. Agen AI hanya membantu menjawab sementara ketika Admin sedang offline atau belum sempat membalas agar Anda tetap cepat mendapat informasi awal.',
  },
  {
    q: 'Bagaimana perbedaan Paket Eceran vs Member Pro Bulanan (30 Hari)?',
    a: 'Paket Eceran (Scan 1x / Audit 1x / Komplit 1 Proyek) berlaku sesuai jumlah kredit tanpa batas tanggal. Sedangkan Paket Member Pro Bulanan memberi hingga 30x Scan & 30x Audit dengan masa aktif tepat 30 hari kalender (sisa kuota hangus setelah 30 hari berakhir).',
  },
  {
    q: 'Apakah file source code & website yang saya scan aman di BugScoutWeb?',
    a: 'Ya. Untuk Audit Kodingan (SAST) dari folder laptop, pemindaian berjalan aman dengan aturan OWASP & pengecekan CVE resmi OSV.dev, serta data akun dan screenshot Anda terisolasi per user ID dengan tanda tangan keamanan HMAC-SHA256.',
  },
  {
    q: 'Kenapa tiba-tiba muncul error HTTP 502 saat mengakses halaman?',
    a: 'Error 502 sesaat biasanya terjadi selama 2–5 detik ketika server sedang memuat pembaruan versi terbaru BugScoutWeb. Tunggu beberapa detik lalu muat ulang (refresh) atau coba lagi. Jika error terus berulang, kirimkan laporan di tab Lapor Bug!',
  },
];

async function compressBugScreenshot(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const maxDim = 1200;
        let { width: w, height: h } = img;
        if (w > maxDim || h > maxDim) {
          const r = Math.min(maxDim / w, maxDim / h);
          w = Math.round(w * r);
          h = Math.round(h * r);
        }
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        canvas.getContext('2d').drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL('image/jpeg', 0.8));
      };
      img.onerror = () => reject(new Error('File gambar tidak valid.'));
      img.src = reader.result;
    };
    reader.onerror = () => reject(new Error('Gagal membaca file screenshot.'));
    reader.readAsDataURL(file);
  });
}

export default function SupportCenterPage() {
  const { user } = useAuth();
  const [tab, setTab] = useState('faq'); // 'faq' | 'bug' | 'terms'
  const [openFaq, setOpenFaq] = useState(0);
  const [reports, setReports] = useState([]);
  const [loadingReports, setLoadingReports] = useState(false);

  const [category, setCategory] = useState('error_sistem');
  const [title, setTitle] = useState('');
  const [pageUrl, setPageUrl] = useState('');
  const [description, setDescription] = useState('');
  const [screenshotData, setScreenshotData] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  async function loadReports() {
    setLoadingReports(true);
    try {
      const res = await api.listMyBugReports();
      setReports(res.reports || []);
    } catch (e) {
      setErr(e.message);
    } finally {
      setLoadingReports(false);
    }
  }

  useEffect(() => {
    loadReports();
    const token = sessionStorage.getItem('bugscout_token');
    const socket = token ? getSupportSocket(token) : null;
    if (!socket) return undefined;

    const onUpdated = (updatedReport) => {
      setReports((prev) =>
        prev.map((r) => (r.id === updatedReport.id ? updatedReport : r))
      );
    };
    socket.on('bug_report:updated', onUpdated);
    return () => socket.off('bug_report:updated', onUpdated);
  }, []);

  async function handleFileChange(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    setErr('');
    try {
      const compressed = await compressBugScreenshot(file);
      setScreenshotData(compressed);
    } catch (ex) {
      setErr(ex.message);
    } finally {
      e.target.value = '';
    }
  }

  async function handleSubmitBug(e) {
    e.preventDefault();
    setErr('');
    setMsg('');
    if (title.trim().length < 4 || description.trim().length < 10) {
      setErr('Mohon isi judul singkat (min 4 huruf) dan detail error (min 10 huruf).');
      return;
    }
    setSubmitting(true);
    try {
      const res = await api.createMyBugReport({
        category,
        title: title.trim(),
        pageUrl: pageUrl.trim(),
        description: description.trim(),
        screenshotData: screenshotData || null,
      });
      setMsg(res.message);
      setTitle('');
      setPageUrl('');
      setDescription('');
      setScreenshotData('');
      await loadReports();
    } catch (ex) {
      setErr(ex.message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-white flex items-center gap-2.5">
            <HelpCircle className="h-7 w-7 text-cyan-400" />
            Pusat Bantuan, FAQ &amp; Lapor Bug
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            Temukan jawaban cepat, laporkan bug/error sistem langsung ke Admin, atau baca Syarat &amp; Ketentuan Layanan.
          </p>
        </div>

        {user?.role !== 'admin' && (
          <button
            type="button"
            onClick={() => window.dispatchEvent(new CustomEvent('bugscout:open-chat'))}
            className="btn-secondary text-xs py-2.5 px-4 border-cyan-500/40 text-cyan-200 shrink-0"
          >
            <MessageSquare className="h-4 w-4 text-cyan-400" />
            Chat Admin Langsung
          </button>
        )}
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setTab('faq')}
          className={`px-4 py-2.5 rounded-xl text-xs font-bold border flex items-center gap-2 transition ${
            tab === 'faq'
              ? 'bg-cyan-500/20 border-cyan-400/60 text-cyan-200'
              : 'bg-slate-900/70 border-slate-800 text-slate-400 hover:text-white'
          }`}
        >
          <HelpCircle className="h-4 w-4" />
          FAQ (Tanya Jawab)
        </button>

        <button
          type="button"
          onClick={() => setTab('bug')}
          className={`px-4 py-2.5 rounded-xl text-xs font-bold border flex items-center gap-2 transition ${
            tab === 'bug'
              ? 'bg-rose-500/20 border-rose-400/60 text-rose-200'
              : 'bg-slate-900/70 border-slate-800 text-slate-400 hover:text-white'
          }`}
        >
          <Bug className="h-4 w-4" />
          Lapor Bug / Error Sistem ({reports.length})
        </button>

        <button
          type="button"
          onClick={() => setTab('terms')}
          className={`px-4 py-2.5 rounded-xl text-xs font-bold border flex items-center gap-2 transition ${
            tab === 'terms'
              ? 'bg-emerald-500/20 border-emerald-400/60 text-emerald-200'
              : 'bg-slate-900/70 border-slate-800 text-slate-400 hover:text-white'
          }`}
        >
          <FileText className="h-4 w-4" />
          Ketentuan &amp; Kebijakan Privasi
        </button>
      </div>

      {/* TAB 1: FAQ */}
      {tab === 'faq' && (
        <div className="space-y-3">
          {FAQ_ITEMS.map((item, idx) => {
            const opened = openFaq === idx;
            return (
              <div
                key={idx}
                className={`glass-panel overflow-hidden border transition ${
                  opened ? 'border-cyan-500/45' : 'border-slate-800'
                }`}
              >
                <button
                  type="button"
                  onClick={() => setOpenFaq(opened ? -1 : idx)}
                  className="w-full px-5 py-4 text-left flex items-center justify-between gap-3 hover:bg-slate-900/50 transition"
                >
                  <span className="text-sm font-bold text-white">{item.q}</span>
                  {opened ? (
                    <ChevronUp className="h-4 w-4 text-cyan-400 shrink-0" />
                  ) : (
                    <ChevronDown className="h-4 w-4 text-slate-400 shrink-0" />
                  )}
                </button>
                {opened && (
                  <div className="px-5 pb-4 pt-1 text-xs text-slate-300 leading-relaxed border-t border-slate-800/70">
                    {item.a}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* TAB 2: LAPOR BUG / ERROR SISTEM */}
      {tab === 'bug' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Form Kirim Laporan */}
          <form onSubmit={handleSubmitBug} className="lg:col-span-6 glass-panel p-6 space-y-4">
            <div>
              <h2 className="text-base font-extrabold text-white flex items-center gap-2">
                <Bug className="h-5 w-5 text-rose-400" />
                Kirim Laporan Bug / Error Sistem ke Admin
              </h2>
              <p className="text-xs text-slate-400 mt-1">
                Laporan Anda otomatis disertai <strong>Nomor Pengguna (NP: {user?.user_code || '-'})</strong> dan masuk ke dasbor Admin.
              </p>
            </div>

            {msg && (
              <div className="rounded-xl bg-emerald-500/15 border border-emerald-500/40 px-4 py-3 text-xs text-emerald-200">
                {msg}
              </div>
            )}
            {err && (
              <div className="rounded-xl bg-rose-500/15 border border-rose-500/40 px-4 py-3 text-xs text-rose-200">
                {err}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-slate-300 mb-1">Kategori Kendala</label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="input-field py-2.5 text-xs"
                >
                  <option value="error_sistem">Error Sistem / HTTP 500 / 502</option>
                  <option value="pembayaran_qris">Kendala Pembayaran QRIS</option>
                  <option value="bug_tampilan">Bug Tampilan / Tombol Macet</option>
                  <option value="scan_sast">Masalah Hasil Scan / Audit SAST</option>
                  <option value="lainnya">Lainnya / Saran Fitur</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-300 mb-1">
                  Halaman / Menu Terkait (Opsional)
                </label>
                <input
                  type="text"
                  value={pageUrl}
                  onChange={(e) => setPageUrl(e.target.value)}
                  placeholder="Mis. /billing atau /targets"
                  className="input-field py-2.5 text-xs"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-300 mb-1">
                Judul Singkat Masalah <span className="text-rose-400">*</span>
              </label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Mis. Error HTTP 502 saat kirim chat atau gagal scan URL"
                className="input-field py-2.5 text-xs"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-300 mb-1">
                Detail Kejadian / Pesan Error <span className="text-rose-400">*</span>
              </label>
              <textarea
                rows={4}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Jelaskan langkah yang Anda klik dan pesan error yang muncul..."
                className="input-field py-2.5 text-xs"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-300 mb-1">
                Screenshot Error (Opsional)
              </label>
              <label className="flex items-center justify-center gap-2 rounded-xl border border-dashed border-slate-700 hover:border-cyan-400 bg-slate-950/70 px-4 py-3 text-xs text-slate-300 cursor-pointer transition">
                <Upload className="h-4 w-4 text-cyan-400" />
                <span>{screenshotData ? 'Ganti Screenshot Error' : 'Upload Screenshot Error'}</span>
                <input type="file" accept="image/*" className="hidden" onChange={handleFileChange} />
              </label>
              {screenshotData && (
                <div className="mt-2 flex items-center gap-3">
                  <img
                    src={screenshotData}
                    alt="Preview"
                    className="h-20 rounded-lg border border-slate-700 bg-white object-contain"
                  />
                  <button
                    type="button"
                    onClick={() => setScreenshotData('')}
                    className="text-xs text-rose-300 underline"
                  >
                    Hapus Gambar
                  </button>
                </div>
              )}
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="btn-primary w-full py-3 text-xs disabled:opacity-50"
            >
              {submitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" /> Mengirim Laporan ke Admin...
                </>
              ) : (
                <>
                  <Send className="h-4 w-4" /> Kirim Laporan Bug ke Admin
                </>
              )}
            </button>
          </form>

          {/* Riwayat Laporan User */}
          <div className="lg:col-span-6 glass-panel p-6 space-y-4">
            <h2 className="text-base font-extrabold text-white">
              Riwayat Laporan Bug Saya ({reports.length})
            </h2>

            {loadingReports && reports.length === 0 ? (
              <div className="text-xs text-slate-400 py-4">Memuat laporan...</div>
            ) : reports.length === 0 ? (
              <div className="rounded-xl bg-slate-950/70 border border-slate-800 p-6 text-center text-xs text-slate-400">
                Belum ada laporan bug yang dikirim. Jika Anda menemukan error, silakan laporkan lewat formulir di samping.
              </div>
            ) : (
              <div className="space-y-3 max-h-[540px] overflow-y-auto pr-1">
                {reports.map((r) => {
                  const stMap = {
                    open: { label: 'Menunggu Admin', cls: 'bg-amber-500/20 text-amber-200 border-amber-500/40', Icon: Clock },
                    in_progress: { label: 'Sedang Dicek', cls: 'bg-cyan-500/20 text-cyan-200 border-cyan-500/40', Icon: AlertTriangle },
                    resolved: { label: 'Selesai Diperbaiki', cls: 'bg-emerald-500/20 text-emerald-200 border-emerald-500/40', Icon: CheckCircle2 },
                    rejected: { label: 'Ditutup', cls: 'bg-rose-500/20 text-rose-200 border-rose-500/40', Icon: XCircle },
                  };
                  const st = stMap[r.status] || stMap.open;
                  const StIcon = st.Icon;

                  return (
                    <div
                      key={r.id}
                      className="rounded-xl bg-slate-950/80 border border-slate-800 p-4 space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <span className="font-mono text-xs font-bold text-cyan-300">
                          #{r.report_code}
                        </span>
                        <span
                          className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold border ${st.cls}`}
                        >
                          <StIcon className="h-3 w-3" /> {st.label}
                        </span>
                      </div>
                      <div className="text-sm font-bold text-white">{r.title}</div>
                      <div className="text-xs text-slate-300 whitespace-pre-line">{r.description}</div>
                      <div className="text-[10px] font-mono text-slate-500">
                        {r.category} {r.page_url ? `• ${r.page_url}` : ''} •{' '}
                        {new Date(r.created_at).toLocaleString('id-ID', { timeZone: 'Asia/Jakarta' })} WIB
                      </div>
                      {r.admin_reply && (
                        <div className="rounded-lg bg-emerald-500/10 border border-emerald-500/30 p-2.5 text-xs text-emerald-200">
                          <strong>Balasan Admin:</strong> {r.admin_reply}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: KETENTUAN & PRIVASI */}
      {tab === 'terms' && (
        <div className="glass-panel p-6 space-y-4 text-xs text-slate-300 leading-relaxed">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-3">
            <h2 className="text-base font-extrabold text-white flex items-center gap-2">
              <ShieldCheck className="h-5 w-5 text-emerald-400" />
              Syarat &amp; Ketentuan Layanan serta Kebijakan Privasi BugScoutWeb
            </h2>
            {user?.terms_accepted_at && (
              <span className="px-2.5 py-1 rounded-full bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 font-mono text-[11px]">
                ✓ Disetujui pada{' '}
                {new Date(user.terms_accepted_at).toLocaleDateString('id-ID', {
                  timeZone: 'Asia/Jakarta',
                })}
              </span>
            )}
          </div>

          <div className="space-y-3">
            <p>
              <strong className="text-cyan-300">1. Lingkup Penggunaan Sah:</strong> Pengguna wajib
              memastikan domain/URL dan repositori kode yang dipindai melalui BugScoutWeb adalah
              milik sendiri atau telah memperoleh izin resmi tertulis. Segala bentuk penyalahgunaan
              untuk serangan siber pihak ketiga berada di luar tanggung jawab pengelola sistem.
            </p>
            <p>
              <strong className="text-emerald-300">2. Privasi Akun &amp; Nomor Pengguna (NP):</strong>{' '}
              Informasi login Google hanya digunakan untuk autentikasi sesi, penerbitan{' '}
              <strong>Nomor Pengguna (NP) 5 digit</strong>, dan pencatatan transaksi/kuota Anda.
            </p>
            <p>
              <strong className="text-amber-200">3. Masa Aktif Paket &amp; Pembayaran:</strong>{' '}
              Paket Member Pro Bulanan aktif tepat 30 hari kalender sejak tanggal ACC/aktivasi. Sisa
              kuota paket bulanan otomatis berakhir saat masa 30 hari habis. Pembayaran QRIS yang
              terkendala dapat dilaporkan melalui Chat Admin atau menu Lapor Bug.
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
