import React, { useState } from 'react';
import { ShieldCheck, FileCheck2, Lock, CheckCircle2, AlertTriangle, Loader2, Scale } from 'lucide-react';
import { useAuth } from '../../context/AuthContext.jsx';
import { api } from '../../services/api.js';
import { PRIVACY_SECTIONS, TERMS_SECTIONS } from '../../utils/legalContent.js';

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
      <div className="glass-panel w-full max-w-3xl border-cyan-500/45 shadow-2xl overflow-hidden flex flex-col max-h-[92vh]">
        {/* Header */}
        <div className="px-6 py-4 bg-gradient-to-r from-cyan-950/75 via-slate-900 to-emerald-950/50 border-b border-slate-800 flex items-center gap-3">
          <div className="p-2.5 rounded-xl bg-cyan-500/15 border border-cyan-400/40 text-cyan-300 shrink-0">
            <FileCheck2 className="h-6 w-6" />
          </div>
          <div>
            <h2 className="text-base sm:text-lg font-extrabold text-white">
              Syarat &amp; Ketentuan Layanan, Tanggung Jawab Hukum &amp; Kebijakan Privasi
            </h2>
            <p className="text-xs text-slate-400">
              Akun: <strong className="text-cyan-200">{user.name}</strong> ({user.email}) •{' '}
              <span className="font-mono text-emerald-300">NP: {user.user_code || '-'}</span>
            </p>
          </div>
        </div>

        {/* Scrollable Complete Clauses */}
        <div className="p-5 sm:p-6 overflow-y-auto space-y-3.5 text-xs text-slate-300 leading-relaxed">
          <div className="rounded-xl bg-rose-500/10 border border-rose-500/40 p-3.5 flex items-start gap-2.5 text-rose-100">
            <Scale className="h-4 w-4 text-rose-400 shrink-0 mt-0.5" />
            <div>
              <strong>Peringatan Kepatuhan &amp; Pencatatan Bukti Persetujuan:</strong> Persetujuan
              Anda di bawah ini direkam permanen bersama <strong>NP {user.user_code || '-'}</strong>
              , email, alamat IP, dan waktu persetujuan (WIB). Penyalahgunaan untuk memindai atau
              menyerang situs pihak lain tanpa izin berakibat penonaktifan akun permanen serta
              tanggung jawab hukum pribadi Pengguna.
            </div>
          </div>

          {TERMS_SECTIONS.map((sec) => {
            const borderCls =
              sec.tone === 'rose'
                ? 'border-rose-500/35 bg-rose-500/5'
                : sec.tone === 'amber'
                ? 'border-amber-500/35 bg-amber-500/5'
                : 'border-slate-800 bg-slate-900/90';
            const titleCls =
              sec.tone === 'rose'
                ? 'text-rose-300'
                : sec.tone === 'amber'
                ? 'text-amber-200'
                : 'text-cyan-300';

            return (
              <div key={sec.id} className={`rounded-xl border p-4 space-y-1.5 ${borderCls}`}>
                <div className={`font-bold text-sm flex items-center gap-1.5 ${titleCls}`}>
                  {sec.tone === 'rose' || sec.tone === 'amber' ? (
                    <AlertTriangle className="h-4 w-4 shrink-0" />
                  ) : (
                    <ShieldCheck className="h-4 w-4 shrink-0" />
                  )}
                  <span>{sec.title}</span>
                </div>
                <ul className="list-disc pl-5 space-y-1 text-slate-300">
                  {sec.points.map((pt, i) => (
                    <li key={i}>{pt}</li>
                  ))}
                </ul>
              </div>
            );
          })}

          <div className="rounded-xl bg-slate-900/90 border border-emerald-500/35 p-4 space-y-2">
            <div className="font-bold text-emerald-300 flex items-center gap-1.5 text-sm">
              <Lock className="h-4 w-4" /> Kebijakan Privasi &amp; Keamanan Data
            </div>
            {PRIVACY_SECTIONS.map((ps) => (
              <div key={ps.id} className="space-y-1">
                <div className="font-semibold text-white">{ps.title}</div>
                <ul className="list-disc pl-5 space-y-0.5 text-slate-300">
                  {ps.points.map((p, idx) => (
                    <li key={idx}>{p}</li>
                  ))}
                </ul>
              </div>
            ))}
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
              Saya menyatakan telah membaca seluruh pasal di atas dan menyetujui{' '}
              <strong className="text-cyan-300">
                Syarat &amp; Ketentuan, Tanggung Jawab Hukum (UU ITE), &amp; Kebijakan Privasi
              </strong>
              , serta memahami bahwa persetujuan ini tercatat sebagai bukti elektronik sah.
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
                <Loader2 className="h-4 w-4 animate-spin" /> Mencatat Bukti Persetujuan...
              </>
            ) : (
              <>
                <CheckCircle2 className="h-4 w-4" /> Setujui Ketentuan &amp; Lanjutkan ke Dashboard
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
