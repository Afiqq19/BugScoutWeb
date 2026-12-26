import React, { useState } from 'react';
import { ShieldCheck, FileCheck2, Lock, CheckCircle2, AlertTriangle, Loader2 } from 'lucide-react';
import { useAuth } from '../../context/AuthContext.jsx';
import { api } from '../../services/api.js';

export default function TermsPrivacyGateModal() {
  const { user, refreshProfile } = useAuth();
  const [agreed, setAgreed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState('');

  if (!user || user.role === 'admin' || user.terms_accepted_at) {
    return null;
  }

  async function handleAccept() {
    if (!agreed || saving) return;
    setSaving(true);
    setErr('');
    try {
      await api.acceptTerms();
      await refreshProfile();
    } catch (e) {
      setErr(e.message || 'Gagal menyimpan persetujuan. Coba klik ulang.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-[80] bg-slate-950/92 backdrop-blur-md flex items-center justify-center p-4">
      <div className="glass-panel w-full max-w-2xl border-cyan-500/45 shadow-2xl overflow-hidden flex flex-col max-h-[92vh]">
        {/* Header */}
        <div className="px-6 py-4 bg-gradient-to-r from-cyan-950/70 via-slate-900 to-emerald-950/50 border-b border-slate-800 flex items-center gap-3">
          <div className="p-2.5 rounded-xl bg-cyan-500/15 border border-cyan-400/40 text-cyan-300 shrink-0">
            <FileCheck2 className="h-6 w-6" />
          </div>
          <div>
            <h2 className="text-base sm:text-lg font-extrabold text-white">
              Syarat &amp; Ketentuan Layanan serta Kebijakan Privasi
            </h2>
            <p className="text-xs text-slate-400">
              Selamat datang, <strong className="text-cyan-200">{user.name}</strong> (Nomor Pengguna:{' '}
              <span className="font-mono text-emerald-300">{user.user_code || '-'}</span>). Setujui
              ketentuan sebelum memakai BugScoutWeb.
            </p>
          </div>
        </div>

        {/* Scrollable Legal Content */}
        <div className="p-5 sm:p-6 overflow-y-auto space-y-4 text-xs text-slate-300 leading-relaxed">
          <div className="rounded-xl bg-slate-900/90 border border-slate-800 p-4 space-y-2">
            <div className="font-bold text-cyan-300 flex items-center gap-1.5 text-sm">
              <ShieldCheck className="h-4 w-4" /> 1. Aturan Penggunaan &amp; Etika Keamanan
            </div>
            <ul className="list-disc pl-5 space-y-1 text-slate-300">
              <li>
                Layanan Scan Website (URL) &amp; Audit Kodingan (SAST) hanya boleh digunakan untuk
                menguji website, server, atau source code <strong>milik Anda sendiri</strong> atau
                yang memiliki <strong>izin resmi tertulis</strong> dari pemilik sistem.
              </li>
              <li>
                Dilarang menggunakan fitur BugScoutWeb untuk menyerang, merusak, melakukan DDoS,
                atau memindai situs pihak lain tanpa izin. Penyalahgunaan dapat berakibat
                penonaktifan akun permanen.
              </li>
            </ul>
          </div>

          <div className="rounded-xl bg-slate-900/90 border border-slate-800 p-4 space-y-2">
            <div className="font-bold text-emerald-300 flex items-center gap-1.5 text-sm">
              <Lock className="h-4 w-4" /> 2. Kebijakan Privasi &amp; Keamanan Data Anda
            </div>
            <ul className="list-disc pl-5 space-y-1 text-slate-300">
              <li>
                Data profil Google (Nama, Email, Foto) hanya dipakai untuk membuat akun terisolasi
                dan menerbitkan <strong>Nomor Pengguna (NP) 5 digit</strong> unik milik Anda.
              </li>
              <li>
                Hasil audit kodingan (SAST), laporan PDF, serta bukti pembayaran QRIS tersimpan
                khusus pada ruang akun Anda dengan akses bertanda tangan keamanan (HMAC-SHA256) dan
                dapat Anda hapus dari riwayat kapan saja.
              </li>
            </ul>
          </div>

          <div className="rounded-xl bg-amber-500/10 border border-amber-500/35 p-4 space-y-1.5">
            <div className="font-bold text-amber-200 flex items-center gap-1.5">
              <AlertTriangle className="h-4 w-4" /> 3. Paket Layanan, Masa Aktif &amp; Konfirmasi
            </div>
            <p className="text-slate-300">
              Paket Eceran berlaku sesuai sisa kuota scan/audit, sedangkan{' '}
              <strong>Member Pro Bulanan</strong> aktif tepat <strong>30 hari kalender</strong>{' '}
              (sisa kuota otomatis berakhir saat masa 30 hari habis). Jika mengalami kendala sistem
              atau pembayaran, Anda dapat melaporkannya melalui menu{' '}
              <strong>FAQ &amp; Lapor Bug</strong> atau tombol <strong>Chat Admin</strong>.
            </p>
          </div>

          {err && (
            <div className="rounded-xl bg-rose-500/15 border border-rose-500/40 px-4 py-2.5 text-rose-200">
              {err}
            </div>
          )}
        </div>

        {/* Footer Accept */}
        <div className="px-6 py-4 bg-slate-900/95 border-t border-slate-800 space-y-3">
          <label className="flex items-start gap-2.5 text-xs text-slate-200 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={agreed}
              onChange={(e) => setAgreed(e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded border-slate-600 accent-cyan-400"
            />
            <span>
              Saya telah membaca, memahami, dan menyetujui{' '}
              <strong className="text-cyan-300">Syarat &amp; Ketentuan Layanan</strong> serta{' '}
              <strong className="text-emerald-300">Kebijakan Privasi BugScoutWeb</strong>.
            </span>
          </label>

          <button
            type="button"
            disabled={!agreed || saving}
            onClick={handleAccept}
            className="btn-primary w-full py-3 text-sm disabled:opacity-45"
          >
            {saving ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" /> Menyimpan Persetujuan...
              </>
            ) : (
              <>
                <CheckCircle2 className="h-4 w-4" /> Setujui &amp; Lanjutkan ke Dashboard
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
