import React, { Suspense, lazy, useEffect, useRef, useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  Lock,
  Eye,
  EyeOff,
  ScanFace,
  KeyRound,
  ShieldAlert,
  Clock,
  CheckCircle2,
  Loader2,
  QrCode,
  HelpCircle,
  FileText,
  ShieldCheck,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { api } from '../services/api.js';
import FaceScanner from '../components/auth/FaceScanner.jsx';
import { PRIVACY_SECTIONS, TERMS_SECTIONS } from '../utils/legalContent.js';

const BugScoutThreeIntro = lazy(() => import('../components/visuals/BugScoutThreeIntro.jsx'));

export default function AuthPage({ portal = 'user' }) {
  const { user, login, loginWithFace, loginWithGoogle, refreshProfile } = useAuth();
  const navigate = useNavigate();
  const isAdminPortal = portal === 'admin';

  // Tampilkan animasi 3D Three.js bugscout-icon.svg 1x per sesi saat pertama masuk (~2.6 detik)
  const [showIntro, setShowIntro] = useState(() => {
    try {
      return !sessionStorage.getItem('bugscout_intro_seen');
    } catch {
      return false;
    }
  });

  const [googleClientId, setGoogleClientId] = useState('');
  const [publicPlans, setPublicPlans] = useState([]);
  const [publicModal, setPublicModal] = useState(null); // 'faq' | 'terms' | 'privacy' | null
  const googleBtnRef = useRef(null);

  // Status dari server: faceEnrolled, lockout 5 menit, sisa percobaan
  const [statusLoading, setStatusLoading] = useState(true);
  const [faceEnrolled, setFaceEnrolled] = useState(false);
  const [step, setStep] = useState('password'); // 'face_verify' | 'password' | 'face_enroll'
  const [lockedUntilMs, setLockedUntilMs] = useState(null);
  const [remainingSec, setRemainingSec] = useState(0);
  const [remainingAttempts, setRemainingAttempts] = useState(3);
  const [maxAttempts, setMaxAttempts] = useState(3);

  // Form password
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPwd, setShowPwd] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  async function fetchFaceStatus() {
    setStatusLoading(true);
    try {
      const res = await api.getFaceStatus();
      setFaceEnrolled(Boolean(res.faceEnrolled));
      setMaxAttempts(res.maxAttempts || 3);
      setRemainingAttempts(res.remainingAttempts ?? 3);

      if (res.isLocked && res.lockedUntil) {
        const until = new Date(res.lockedUntil).getTime();
        setLockedUntilMs(until);
        setRemainingSec(Math.max(1, Math.ceil((until - Date.now()) / 1000)));
      } else {
        setLockedUntilMs(null);
        setRemainingSec(0);
      }

      if (res.reenrollNotice) {
        setError(res.reenrollNotice);
      }
      setStep(res.faceEnrolled ? 'face_verify' : 'password');
    } catch (err) {
      setError(err.message);
      setStep('password');
    } finally {
      setStatusLoading(false);
    }
  }

  useEffect(() => {
    if (isAdminPortal) {
      fetchFaceStatus();
    } else {
      setStatusLoading(false);
      api
        .getPublicBillingConfig()
        .then((res) => {
          setGoogleClientId(res.googleClientId || '');
          setPublicPlans(res.plans || []);
        })
        .catch(() => {});
    }
  }, [isAdminPortal]);

  // Muat & render tombol Google Identity Services khusus di Portal Akun Google (setelah 3D Intro selesai!)
  const [googleScriptError, setGoogleScriptError] = useState(false);

  useEffect(() => {
    if (isAdminPortal || showIntro || !googleClientId || !googleBtnRef.current) return;
    let cancelled = false;
    setGoogleScriptError(false);

    const initGoogleButton = () => {
      if (cancelled || !window.google?.accounts?.id || !googleBtnRef.current) return;
      window.google.accounts.id.initialize({
        client_id: googleClientId,
        callback: async (response) => {
          if (!response?.credential) return;
          setBusy(true);
          setError('');
          try {
            await loginWithGoogle(response.credential);
            navigate('/dashboard', { replace: true });
          } catch (err) {
            setError(err.message || 'Gagal masuk dengan akun Google.');
          } finally {
            setBusy(false);
          }
        },
      });
      googleBtnRef.current.replaceChildren();
      window.google.accounts.id.renderButton(googleBtnRef.current, {
        theme: 'filled_black',
        size: 'large',
        width: 310,
        text: 'signin_with',
        shape: 'pill',
      });
    };

    if (window.google?.accounts?.id) {
      initGoogleButton();
    } else {
      const existingScript = document.querySelector('script[src="https://accounts.google.com/gsi/client"]');
      if (existingScript) {
        existingScript.addEventListener('load', initGoogleButton);
      } else {
        const s = document.createElement('script');
        s.src = 'https://accounts.google.com/gsi/client';
        s.async = true;
        s.defer = true;
        s.onload = initGoogleButton;
        s.onerror = () => {
          if (!cancelled) setGoogleScriptError(true);
        };
        document.head.appendChild(s);
      }
    }

    return () => {
      cancelled = true;
    };
  }, [isAdminPortal, googleClientId, showIntro]);

  // Countdown timer untuk lockout 5 menit
  useEffect(() => {
    if (!lockedUntilMs) return;
    const tick = () => {
      const sec = Math.max(0, Math.ceil((lockedUntilMs - Date.now()) / 1000));
      setRemainingSec(sec);
      if (sec <= 0) {
        setLockedUntilMs(null);
        setRemainingAttempts(maxAttempts);
        setError('');
        fetchFaceStatus();
      }
    };
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [lockedUntilMs, maxAttempts]);

  // Tampilkan 3D Three.js Intro Splash singkat 1x per sesi saat pertama masuk bugscout.xie.my.id (~2.6 detik)
  if (showIntro) {
    return (
      <Suspense fallback={<div className="min-h-screen bg-[#050a16]" />}>
        <BugScoutThreeIntro onFinish={() => setShowIntro(false)} durationMs={2600} />
      </Suspense>
    );
  }

  // Jika sudah login DAN tidak sedang dalam step pendaftaran wajah wajib -> langsung ke Dashboard
  if (user && step !== 'face_enroll') {
    return <Navigate to="/dashboard" replace />;
  }

  const isLocked = remainingSec > 0;
  const lockMins = String(Math.floor(remainingSec / 60)).padStart(2, '0');
  const lockSecs = String(remainingSec % 60).padStart(2, '0');

  function applyAuthError(err) {
    setError(err.message);
    if (err.code === 'FACE_REENROLL_REQUIRED') {
      setFaceEnrolled(false);
      setStep('password');
      return;
    }
    if (err.code === 'AUTH_LOCKED' && err.details?.lockedUntil) {
      const until = new Date(err.details.lockedUntil).getTime();
      setLockedUntilMs(until);
      setRemainingSec(Math.max(1, Math.ceil((until - Date.now()) / 1000)));
      setRemainingAttempts(0);
    } else if (err.details?.remainingAttempts !== undefined) {
      setRemainingAttempts(err.details.remainingAttempts);
    }
  }

  async function handleFaceVerify(descriptor) {
    setBusy(true);
    setError('');
    setSuccessMsg('');
    try {
      const res = await loginWithFace(descriptor);
      setSuccessMsg(res.message || 'Verifikasi wajah berhasil! Membuka Beranda...');
      setTimeout(() => navigate('/dashboard', { replace: true }), 550);
      return true;
    } catch (err) {
      applyAuthError(err);
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function handlePasswordSubmit(e) {
    e.preventDefault();
    setBusy(true);
    setError('');
    setSuccessMsg('');
    try {
      const res = await login(identifier, password);
      if (res.requiresFaceEnrollment) {
        setStep('face_enroll');
        setSuccessMsg(
          'Login password berhasil! Sekarang daftarkan wajah Anda agar login berikutnya lebih aman.'
        );
      } else {
        navigate('/dashboard', { replace: true });
      }
    } catch (err) {
      applyAuthError(err);
    } finally {
      setBusy(false);
    }
  }

  async function handleFaceEnroll(descriptor) {
    setBusy(true);
    setError('');
    setSuccessMsg('');
    try {
      const res = await api.enrollFace(descriptor);
      await refreshProfile().catch(() => {});
      setSuccessMsg(res.message || 'Wajah berhasil didaftarkan! Masuk ke Beranda...');
      setTimeout(() => navigate('/dashboard', { replace: true }), 900);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="min-h-screen cyber-bg relative overflow-hidden flex flex-col items-center justify-center p-4 sm:p-5">
      {/* Latar Glow CSS Ringan (tanpa beban WebGL 3D ganda agar kamera Face ID super mulus di HP) */}
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          background:
            'radial-gradient(ellipse 65% 45% at 20% 10%, rgba(34,211,238,0.14), transparent 60%), radial-gradient(ellipse 55% 45% at 85% 90%, rgba(16,185,129,0.12), transparent 60%)',
        }}
      />

      <motion.div
        initial={{ opacity: 0, y: 18, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.4 }}
        className="w-full max-w-md relative z-10"
      >
        <div className="neon-frame">
          <div className="rounded-[1.2rem] bg-slate-950/92 backdrop-blur-xl p-6 sm:p-8 space-y-5">
            {/* Brand Header dengan Logo Resmi BugScout */}
            <div className="flex flex-col items-center text-center space-y-3">
              <img
                src="/assets/branding/bugscout-logo.svg"
                alt="BugScout Web Vulnerability Scanner"
                className="w-full max-w-[240px] h-auto rounded-2xl border border-cyan-500/25 shadow-xl shadow-cyan-950/60"
              />
              <p className="text-xs text-slate-400">
                {!isAdminPortal
                  ? 'Portal Scan & Audit Keamanan — Masuk dengan Akun Google'
                  : step === 'face_verify'
                  ? 'Portal Admin — Verifikasi Wajah Biometrik untuk Masuk Beranda'
                  : step === 'face_enroll'
                  ? 'Portal Admin — Langkah Wajib: Daftarkan Wajah Admin Anda'
                  : 'Portal Admin — Masuk dengan Username / Email & Password'}
              </p>
            </div>

            {!isAdminPortal ? (
              <div className="space-y-4">
                {error && (
                  <div className="rounded-xl bg-rose-500/15 border border-rose-500/40 px-3.5 py-2.5 text-xs text-rose-200">
                    {error}
                  </div>
                )}

                <div className="rounded-2xl bg-slate-900/90 border border-cyan-500/25 p-5 text-center space-y-4">
                  <div className="text-xs text-slate-300 leading-relaxed">
                    Masuk dengan <strong>Akun Google</strong> Anda untuk masuk ke dashboard &amp;
                    memilih paket Scan Website / Audit Kodingan / Member Bulanan via QRIS.
                  </div>

                  {googleClientId ? (
                    <div className="flex flex-col items-center justify-center gap-2 min-h-[48px]">
                      <div ref={googleBtnRef} className="flex justify-center" />
                      {googleScriptError && (
                        <div className="text-[11px] text-rose-300">
                          Gagal memuat script Google Sign-In. Pastikan koneksi internet &amp; nonaktifkan pemblokir Google script, lalu muat ulang halaman.
                        </div>
                      )}
                      {busy && (
                        <div className="text-xs text-cyan-300 flex items-center gap-1.5">
                          <Loader2 className="h-3.5 w-3.5 animate-spin" /> Memverifikasi akun Google...
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="rounded-xl bg-amber-500/10 border border-amber-500/35 p-3 text-[11px] text-amber-200 leading-relaxed">
                      <strong>Google Client ID belum diatur Admin.</strong> Admin dapat mengisi{' '}
                      <code>Google Client ID</code> melalui menu <strong>Pengaturan → QRIS &amp; Pembayaran</strong>.
                    </div>
                  )}
                </div>

                {/* Info Ringkas Paket QRIS */}
                {publicPlans.length > 0 && (
                  <div className="rounded-2xl bg-slate-900/70 border border-slate-800 p-4 space-y-2">
                    <div className="text-[11px] font-bold uppercase tracking-wider text-cyan-300 flex items-center gap-1.5">
                      <QrCode className="h-3.5 w-3.5" /> Daftar Paket Bayar via QRIS
                    </div>
                    <div className="grid grid-cols-2 gap-2 text-[11px]">
                      {publicPlans.map((p) => (
                        <div key={p.id} className="rounded-lg bg-slate-950/90 border border-slate-800 p-2.5 space-y-0.5">
                          <div className="flex items-center justify-between gap-1">
                            <span className="font-bold text-white truncate">{p.shortName}</span>
                            {p.discountPercent > 0 && (
                              <span className="px-1.5 py-0.5 rounded bg-rose-500/20 text-rose-300 font-extrabold text-[9px] shrink-0">
                                -{p.discountPercent}%
                              </span>
                            )}
                          </div>
                          {p.originalPrice > p.price && (
                            <div className="text-[10px] text-slate-500 line-through font-mono">
                              Rp {Number(p.originalPrice).toLocaleString('id-ID')}
                            </div>
                          )}
                          <div className="text-emerald-300 font-mono font-bold">
                            Rp {Number(p.price).toLocaleString('id-ID')}
                            {p.billingType === 'monthly' ? '/bln' : ''}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Link Publik FAQ, Syarat & Ketentuan, & Kebijakan Privasi sebelum Login */}
                <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setPublicModal('faq')}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-900/90 border border-slate-800 hover:border-cyan-500/40 text-[11px] text-slate-300 hover:text-cyan-200 transition"
                  >
                    <HelpCircle className="h-3 w-3 text-cyan-400" /> FAQ
                  </button>
                  <button
                    type="button"
                    onClick={() => setPublicModal('terms')}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-900/90 border border-slate-800 hover:border-cyan-500/40 text-[11px] text-slate-300 hover:text-cyan-200 transition"
                  >
                    <FileText className="h-3 w-3 text-amber-300" /> Ketentuan Layanan
                  </button>
                  <button
                    type="button"
                    onClick={() => setPublicModal('privacy')}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-900/90 border border-slate-800 hover:border-cyan-500/40 text-[11px] text-slate-300 hover:text-cyan-200 transition"
                  >
                    <ShieldCheck className="h-3 w-3 text-emerald-400" /> Kebijakan Privasi
                  </button>
                </div>
              </div>
            ) : statusLoading ? (
              <div className="py-12 flex flex-col items-center gap-3 text-xs text-slate-400">
                <Loader2 className="h-7 w-7 text-cyan-400 animate-spin" />
                Memeriksa status keamanan biometrik...
              </div>
            ) : isLocked ? (
              /* LAYAR LOCKOUT 5 MENIT (SETELAH 3X GAGAL) */
              <div className="rounded-2xl bg-rose-500/10 border border-rose-500/40 p-6 text-center space-y-4">
                <div className="h-14 w-14 rounded-2xl bg-rose-500/20 border border-rose-500/40 flex items-center justify-center mx-auto text-rose-400">
                  <ShieldAlert className="h-7 w-7" />
                </div>
                <div>
                  <h2 className="text-base font-extrabold text-rose-200">
                    Akses Login Dikunci Sementara
                  </h2>
                  <p className="text-xs text-slate-300 mt-1.5 leading-relaxed">
                    Terdeteksi <strong>{maxAttempts}x percobaan gagal</strong>. Demi keamanan,
                    sistem mengunci login selama <strong>5 menit</strong>.
                  </p>
                </div>

                <div className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-slate-950 border border-rose-500/30">
                  <Clock className="h-5 w-5 text-rose-400 animate-pulse" />
                  <span className="text-2xl font-mono font-black text-rose-300">
                    {lockMins}:{lockSecs}
                  </span>
                </div>

                <p className="text-[11px] text-slate-400">
                  Halaman akan terbuka otomatis saat hitungan mundur mencapai 00:00.
                </p>
              </div>
            ) : (
              <>
                {/* Pesan Sukses / Error */}
                {successMsg && (
                  <div className="rounded-xl bg-emerald-500/15 border border-emerald-500/40 px-3.5 py-2.5 text-xs text-emerald-200 flex items-center gap-2">
                    <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
                    <span>{successMsg}</span>
                  </div>
                )}

                {error && (
                  <div className="rounded-xl bg-rose-500/15 border border-rose-500/40 px-3.5 py-2.5 text-xs text-rose-200">
                    {error}
                  </div>
                )}

                {/* STEP 1A: VERIFIKASI WAJAH (JIKA WAJAH SUDAH TERDAFTAR) */}
                {step === 'face_verify' && (
                  <div className="space-y-4">
                    <div className="flex items-center justify-between text-xs px-3 py-2 rounded-xl bg-slate-900/90 border border-slate-800">
                      <span className="text-cyan-300 font-semibold flex items-center gap-1.5">
                        <ScanFace className="h-4 w-4" /> Face ID Aktif
                      </span>
                      <span className="font-mono text-slate-300">
                        Sisa percobaan:{' '}
                        <strong
                          className={
                            remainingAttempts <= 1 ? 'text-rose-400' : 'text-emerald-300'
                          }
                        >
                          {remainingAttempts}/{maxAttempts}
                        </strong>
                      </span>
                    </div>

                    <FaceScanner
                      mode="verify"
                      autoVerify
                      busy={busy}
                      disabled={isLocked}
                      onCaptureDescriptor={handleFaceVerify}
                    />

                    <div className="pt-2 border-t border-slate-800/80 text-center">
                      <button
                        type="button"
                        onClick={() => {
                          setError('');
                          setStep('password');
                        }}
                        className="text-xs text-slate-400 hover:text-cyan-300 inline-flex items-center gap-1.5 transition"
                      >
                        <KeyRound className="h-3.5 w-3.5" />
                        Kamera bermasalah? Masuk dengan Username & Password
                      </button>
                    </div>
                  </div>
                )}

                {/* STEP 1B: LOGIN PASSWORD (JIKA WAJAH BELUM TERDAFTAR ATAU FALLBACK) */}
                {step === 'password' && (
                  <div className="space-y-4">
                    {!faceEnrolled && (
                      <div className="rounded-xl bg-cyan-500/10 border border-cyan-500/30 px-3.5 py-2.5 text-xs text-cyan-200 leading-relaxed">
                        <strong>Wajah belum terdaftar:</strong> Masuk dulu dengan Username &
                        Password Anda, setelah itu Anda akan langsung diarahkan untuk mendaftarkan
                        wajah (Face ID).
                      </div>
                    )}

                    <form onSubmit={handlePasswordSubmit} className="space-y-4">
                      <div>
                        <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                          Username atau Email Admin
                        </label>
                        <input
                          type="text"
                          required
                          autoComplete="username"
                          value={identifier}
                          onChange={(e) => setIdentifier(e.target.value)}
                          placeholder="Masukkan username atau email admin"
                          className="input-field py-3"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                          Password Admin
                        </label>
                        <div className="relative">
                          <input
                            type={showPwd ? 'text' : 'password'}
                            required
                            autoComplete="current-password"
                            value={password}
                            onChange={(e) => setPassword(e.target.value)}
                            placeholder="Masukkan password admin"
                            className="input-field py-3 pr-10"
                          />
                          <button
                            type="button"
                            onClick={() => setShowPwd((v) => !v)}
                            className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-200"
                            tabIndex={-1}
                          >
                            {showPwd ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                          </button>
                        </div>
                      </div>

                      <div className="flex items-center justify-between text-[11px] text-slate-400">
                        <span>Proteksi 3x gagal = kunci 5 menit</span>
                        <span className="font-mono">
                          Sisa: <strong className="text-slate-200">{remainingAttempts}/{maxAttempts}</strong>
                        </span>
                      </div>

                      <button type="submit" disabled={busy} className="btn-primary w-full py-3">
                        <Lock className="h-4 w-4" />
                        {busy ? 'Memeriksa...' : 'Masuk ke Command Center'}
                      </button>
                    </form>

                    {faceEnrolled && (
                      <div className="pt-2 border-t border-slate-800/80 text-center">
                        <button
                          type="button"
                          onClick={() => {
                            setError('');
                            setStep('face_verify');
                          }}
                          className="text-xs text-cyan-400 hover:text-cyan-300 inline-flex items-center gap-1.5 font-semibold transition"
                        >
                          <ScanFace className="h-4 w-4" />
                          Kembali ke Verifikasi Wajah (Face ID)
                        </button>
                      </div>
                    )}
                  </div>
                )}

                {/* STEP 2: DAFTARKAN WAJAH (SETELAH LOGIN PERTAMA KALI) */}
                {step === 'face_enroll' && (
                  <div className="space-y-4">
                    <FaceScanner
                      mode="enroll"
                      busy={busy}
                      actionLabel="Daftarkan Wajah Saya & Masuk Beranda"
                      onCaptureDescriptor={handleFaceEnroll}
                    />

                    <div className="text-center">
                      <button
                        type="button"
                        onClick={() => navigate('/dashboard', { replace: true })}
                        className="text-[11px] text-slate-500 hover:text-slate-300 underline"
                      >
                        Lewati dulu (bisa daftar nanti di Pengaturan)
                      </button>
                    </div>
                  </div>
                )}
              </>
            )}

            <div className="pt-3 border-t border-slate-800/70 text-center text-[11px] text-slate-500">
              {isAdminPortal
                ? 'Private Admin Console • Biometrik AES-256-GCM • Wajib Login Ulang Saat Tutup Tab'
                : 'Ruang Kerja Terisolasi • Wajib Login Ulang Saat Tutup Tab • Bayar via QRIS'}
            </div>
          </div>
        </div>
      </motion.div>

      {/* Modal Info Publik: FAQ, Ketentuan Layanan & Kebijakan Privasi di Halaman Login */}
      {publicModal && (
        <div
          onClick={() => setPublicModal(null)}
          className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-md flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="glass-panel w-full max-w-lg max-h-[85vh] flex flex-col border-cyan-500/40 shadow-2xl overflow-hidden"
          >
            <div className="px-5 py-3.5 border-b border-slate-800 flex items-center justify-between gap-2 bg-slate-900/95">
              <div className="text-sm font-extrabold text-white flex items-center gap-2">
                {publicModal === 'faq' ? (
                  <>
                    <HelpCircle className="h-4 w-4 text-cyan-400" /> Pertanyaan Umum (FAQ)
                  </>
                ) : publicModal === 'terms' ? (
                  <>
                    <FileText className="h-4 w-4 text-amber-300" /> Syarat &amp; Ketentuan Layanan
                  </>
                ) : (
                  <>
                    <ShieldCheck className="h-4 w-4 text-emerald-400" /> Kebijakan Privasi Data
                  </>
                )}
              </div>
              <button
                type="button"
                onClick={() => setPublicModal(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto text-xs text-slate-300 leading-relaxed space-y-3">
              {publicModal === 'faq' && (
                <>
                  <div className="rounded-xl bg-slate-900/80 border border-slate-800 p-3 space-y-1">
                    <div className="font-bold text-cyan-300">Bagaimana cara mulai menggunakan BugScoutWeb?</div>
                    <p>Masuk dengan Akun Google Anda di halaman ini, pilih paket Scan/Audit di menu Paket &amp; QRIS, lalu scan QRIS sesuai nominal.</p>
                  </div>
                  <div className="rounded-xl bg-slate-900/80 border border-slate-800 p-3 space-y-1">
                    <div className="font-bold text-cyan-300">Apa itu Nomor Pengguna (NP) 5 angka?</div>
                    <p>Setiap akun yang masuk otomatis mendapat kode NP 5 angka unik untuk mempermudah layanan bantuan via Chat Admin maupun Lapor Bug di dalam dashboard.</p>
                  </div>
                  <div className="rounded-xl bg-slate-900/80 border border-slate-800 p-3 space-y-1">
                    <div className="font-bold text-cyan-300">Di mana menu Lapor Bug &amp; Chat Admin?</div>
                    <p>Setelah masuk dengan Google, Anda langsung bisa memakai menu <strong>FAQ &amp; Lapor Bug</strong> di sidebar dan tombol <strong>Chat Admin</strong> di pojok kanan bawah.</p>
                  </div>
                </>
              )}

              {publicModal === 'terms' && (
                <div className="space-y-3">
                  {TERMS_SECTIONS.map((sec) => (
                    <div
                      key={sec.id}
                      className="rounded-xl bg-slate-900/80 border border-slate-800 p-3 space-y-1"
                    >
                      <div className="font-bold text-cyan-300">{sec.title}</div>
                      <ul className="list-disc pl-4 space-y-1 text-slate-300">
                        {sec.points.map((pt, i) => (
                          <li key={i}>{pt}</li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </div>
              )}

              {publicModal === 'privacy' && (
                <div className="space-y-3">
                  {PRIVACY_SECTIONS.map((ps) => (
                    <div
                      key={ps.id}
                      className="rounded-xl bg-slate-900/80 border border-slate-800 p-3 space-y-1"
                    >
                      <div className="font-bold text-emerald-300">{ps.title}</div>
                      <ul className="list-disc pl-4 space-y-1 text-slate-300">
                        {ps.points.map((pt, i) => (
                          <li key={i}>{pt}</li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
