import React, { useEffect, useRef, useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import {
  ShieldCheck,
  Crosshair,
  FileCode2,
  Sparkles,
  QrCode,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  HelpCircle,
  FileText,
  Lock,
  Loader2,
  LogIn,
  Menu,
  FileDown,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { api } from '../services/api.js';
import { PRIVACY_SECTIONS, TERMS_SECTIONS } from '../utils/legalContent.js';

const FEATURES = [
  {
    icon: Crosshair,
    color: 'cyan',
    title: 'Scan Keamanan Website (URL)',
    desc: 'Quick Scan & Deep Scan otomatis mengecek Header CSP/HSTS, SSL/TLS, Cookie & CORS, kebocoran path sensitif, serta peta pintu masuk website Anda.',
  },
  {
    icon: FileCode2,
    color: 'emerald',
    title: 'Audit Kodingan Lokal (SAST & CVE)',
    desc: 'Pindai folder proyek langsung dari laptop terhadap 44+ aturan kerentanan OWASP Top 10 serta cek paket rentan CVE resmi dari database OSV.dev.',
  },
  {
    icon: Sparkles,
    color: 'indigo',
    title: 'Penanganan Celah & Prompt AI Fix',
    desc: 'Setiap temuan disertai bukti baris kode, panduan perbaikan praktis, dan Master Prompt AI siap-salin untuk langsung memperbaiki celah.',
  },
  {
    icon: FileDown,
    color: 'amber',
    title: 'Laporan PDF & Live Chat Support',
    desc: 'Unduh laporan audit PDF profesional, dapatkan Nomor Pengguna (NP) 5 digit permanen, serta dukungan Live Chat real-time dibantu Agen AI.',
  },
];

const LANDING_FAQS = [
  {
    q: 'Apa itu BugScoutWeb?',
    a: 'BugScoutWeb adalah platform pemindai keamanan website dan audit kodingan (SAST) berbasis OWASP Top 10 & CVE OSV.dev yang dirancang agar developer dan pemilik website mudah menemukan serta menambal celah keamanan secara cepat.',
  },
  {
    q: 'Bagaimana cara mulai memindai website atau kodingan saya?',
    a: 'Cukup klik tombol Masuk dengan Akun Google pada halaman ini, setujui Syarat & Ketentuan Layanan, pilih paket di menu Paket & QRIS, lalu scan barcode QRIS Dinamis sesuai nominal.',
  },
  {
    q: 'Apakah website atau source code saya aman saat diaudit?',
    a: 'Ya. Ruang kerja terisolasi per akun menggunakan Nomor Pengguna (NP) 5 digit unik. Kode sumber SAST dipindai aman tanpa dipublikasikan dan seluruh bukti screenshot dilindungi tanda tangan digital HMAC-SHA256.',
  },
  {
    q: 'Apakah ada batasan hukum pemakaian BugScoutWeb?',
    a: 'Ya. Layanan ini khusus untuk menguji website atau kode milik Anda sendiri atau yang memiliki izin resmi tertulis. Penyalahgunaan untuk memindai/menyerang situs pihak ketiga berakibat penonaktifan akun permanen.',
  },
];

function formatRupiah(val) {
  return `Rp ${Number(val || 0).toLocaleString('id-ID')}`;
}

export default function LandingPage() {
  const { user, loginWithGoogle } = useAuth();
  const navigate = useNavigate();

  const [googleClientId, setGoogleClientId] = useState('');
  const [plans, setPlans] = useState([]);
  const [versionTag, setVersionTag] = useState('v8.9.1');
  const [googleScriptError, setGoogleScriptError] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [openFaq, setOpenFaq] = useState(0);
  const [legalModal, setLegalModal] = useState(null); // 'terms' | 'privacy' | null
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const googleBtnRef = useRef(null);
  const loginCardRef = useRef(null);

  useEffect(() => {
    api
      .getPublicBillingConfig()
      .then((res) => {
        setGoogleClientId(res.googleClientId || '');
        setPlans(res.plans || []);
      })
      .catch(() => {});

    api
      .getVersion()
      .then((res) => {
        if (res?.tag) setVersionTag(res.tag);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!googleClientId || !googleBtnRef.current) return;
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
        width: 300,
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
        const script = document.createElement('script');
        script.src = 'https://accounts.google.com/gsi/client';
        script.async = true;
        script.defer = true;
        script.onload = initGoogleButton;
        script.onerror = () => {
          if (!cancelled) setGoogleScriptError(true);
        };
        document.head.appendChild(script);
      }
    }

    return () => {
      cancelled = true;
    };
  }, [googleClientId, loginWithGoogle, navigate]);

  if (user) {
    return <Navigate to="/dashboard" replace />;
  }

  function scrollToLogin() {
    loginCardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  return (
    <div className="min-h-screen cyber-bg text-slate-100 relative overflow-x-clip">
      {/* Glow Hero Ringan (absolute agar tidak repaint saat scroll) */}
      <div
        aria-hidden="true"
        className="absolute inset-x-0 top-0 h-[560px] pointer-events-none"
        style={{
          background:
            'radial-gradient(ellipse 65% 55% at 18% 12%, rgba(34,211,238,0.11), transparent 65%), radial-gradient(ellipse 50% 50% at 85% 25%, rgba(16,185,129,0.08), transparent 65%)',
        }}
      />

      {/* Public Navbar (Khusus Pengguna — tanpa tautan Admin) */}
      <header className="sticky top-0 z-40 bg-slate-950/95 border-b border-slate-800/85">
        <div className="max-w-7xl mx-auto px-4 sm:px-8 h-20 flex items-center justify-between gap-4">
          <a href="#top" className="flex items-center gap-3 sm:gap-3.5 shrink-0">
            <img
              src="/assets/branding/bugscout-icon.svg"
              alt="Logo BugScoutWeb"
              className="h-11 w-11 sm:h-12 sm:w-12 shrink-0 drop-shadow-[0_0_12px_rgba(34,211,238,0.28)]"
            />
            <div className="flex flex-col">
              <span className="text-xl sm:text-[26px] font-black tracking-tight leading-none">
                <span className="text-[#ff5a4d]">Bug</span>
                <span className="text-white">Scout</span>
              </span>
              <span className="text-[9px] sm:text-[10px] font-bold tracking-[0.2em] text-cyan-300 uppercase mt-1 leading-none">
                WEB VULNERABILITY SCANNER
              </span>
            </div>
          </a>

          <nav className="hidden md:flex items-center gap-1 lg:gap-2 text-sm font-semibold text-slate-300">
            <a
              href="#fitur"
              className="px-3.5 py-2 rounded-xl hover:bg-slate-800/75 hover:text-cyan-300 transition"
            >
              Fitur
            </a>
            <a
              href="#cara-kerja"
              className="px-3.5 py-2 rounded-xl hover:bg-slate-800/75 hover:text-cyan-300 transition"
            >
              Cara Kerja
            </a>
            <a
              href="#paket"
              className="px-3.5 py-2 rounded-xl hover:bg-slate-800/75 hover:text-cyan-300 transition"
            >
              Paket &amp; Harga
            </a>
            <a
              href="#faq"
              className="px-3.5 py-2 rounded-xl hover:bg-slate-800/75 hover:text-cyan-300 transition"
            >
              FAQ
            </a>
            <button
              type="button"
              onClick={() => setLegalModal('terms')}
              className="px-3.5 py-2 rounded-xl hover:bg-slate-800/75 hover:text-cyan-300 transition"
            >
              Ketentuan
            </button>
          </nav>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              aria-label="Toggle menu navigasi"
              className="md:hidden p-2.5 rounded-xl bg-slate-900 border border-slate-800 text-slate-300 hover:text-cyan-300"
            >
              {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>

            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                scrollToLogin();
              }}
              className="btn-primary text-sm font-bold py-2.5 px-5 shrink-0"
            >
              <LogIn className="h-4 w-4" />
              Login
            </button>
          </div>
        </div>

        {/* Menu Navigasi Mobile */}
        {mobileMenuOpen && (
          <div className="md:hidden border-t border-slate-800/80 bg-slate-950 px-4 py-3 flex flex-col gap-1 text-sm font-semibold text-slate-200">
            <a
              href="#fitur"
              onClick={() => setMobileMenuOpen(false)}
              className="px-3 py-2.5 rounded-xl hover:bg-slate-900 hover:text-cyan-300"
            >
              Fitur
            </a>
            <a
              href="#cara-kerja"
              onClick={() => setMobileMenuOpen(false)}
              className="px-3 py-2.5 rounded-xl hover:bg-slate-900 hover:text-cyan-300"
            >
              Cara Kerja
            </a>
            <a
              href="#paket"
              onClick={() => setMobileMenuOpen(false)}
              className="px-3 py-2.5 rounded-xl hover:bg-slate-900 hover:text-cyan-300"
            >
              Paket &amp; Harga
            </a>
            <a
              href="#faq"
              onClick={() => setMobileMenuOpen(false)}
              className="px-3 py-2.5 rounded-xl hover:bg-slate-900 hover:text-cyan-300"
            >
              FAQ
            </a>
            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                setLegalModal('terms');
              }}
              className="px-3 py-2.5 rounded-xl text-left hover:bg-slate-900 hover:text-cyan-300"
            >
              Ketentuan
            </button>
          </div>
        )}
      </header>

      <main id="top" className="relative z-10 max-w-7xl mx-auto px-4 sm:px-8 py-10 lg:py-16 space-y-20">
        {/* HERO SECTION + GOOGLE LOGIN CARD */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
          <div className="lg:col-span-7 space-y-6">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-cyan-500/15 border border-cyan-400/40 text-cyan-200 text-xs font-bold">
              <ShieldCheck className="h-4 w-4 text-cyan-300" />
              <span>BugScoutWeb {versionTag} • Platform Keamanan Website &amp; SAST AI</span>
            </div>

            <h1 className="text-3xl sm:text-5xl font-black text-white leading-tight tracking-tight">
              Temukan Celah Keamanan{' '}
              <span className="bg-gradient-to-r from-cyan-300 via-teal-300 to-emerald-400 bg-clip-text text-transparent">
                Website &amp; Kodingan
              </span>{' '}
              Sebelum Diserang
            </h1>

            <p className="text-sm sm:text-base text-slate-300 leading-relaxed max-w-2xl">
              <strong>BugScoutWeb (BugScout)</strong> membantu developer, agensi, dan pemilik bisnis
              melakukan pemindaian keamanan website otomatis, audit source code lokal SAST + CVE resmi
              OSV.dev, serta menghasilkan laporan PDF eksekutif dan Master Prompt AI siap-pakai.
            </p>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1">
              {[
                { label: 'Aturan SAST OWASP', val: '44+' },
                { label: 'Database CVE Resmi', val: 'OSV.dev' },
                { label: 'Laporan & AI Fix', val: 'PDF + AI' },
                { label: 'Aktivasi Instan', val: 'QRIS' },
              ].map((st) => (
                <div
                  key={st.label}
                  className="rounded-xl bg-slate-900/80 border border-slate-800 px-3.5 py-3"
                >
                  <div className="text-lg font-black text-cyan-300 font-mono">{st.val}</div>
                  <div className="text-[11px] text-slate-400">{st.label}</div>
                </div>
              ))}
            </div>
          </div>

          {/* Kartu Login Member Google (Di Halaman Depan agar praktis!) */}
          <div ref={loginCardRef} className="lg:col-span-5">
            <div className="neon-frame">
              <div className="rounded-[1.2rem] bg-slate-950 p-6 sm:p-7 space-y-5">
                <div className="text-center space-y-2">
                  <img
                    src="/assets/branding/bugscout-icon.svg"
                    alt="Ikon BugScout"
                    className="h-14 w-14 mx-auto rounded-2xl shadow-lg shadow-cyan-500/20"
                  />
                  <h2 className="text-lg font-extrabold text-white">
                    Masuk Portal Pengguna BugScoutWeb
                  </h2>
                  <p className="text-xs text-slate-400">
                    Masuk cepat dengan Akun Google untuk memulai scan website, audit kodingan SAST, dan
                    pemilihan paket QRIS.
                  </p>
                </div>

                {error && (
                  <div className="rounded-xl bg-rose-500/15 border border-rose-500/40 px-3.5 py-2.5 text-xs text-rose-200">
                    {error}
                  </div>
                )}

                <div className="rounded-2xl bg-slate-900/90 border border-cyan-500/25 p-5 text-center space-y-3">
                  {googleClientId ? (
                    <div className="flex flex-col items-center justify-center gap-2 min-h-[48px]">
                      <div ref={googleBtnRef} className="flex justify-center" />
                      {googleScriptError && (
                        <div className="text-[11px] text-rose-300">
                          Gagal memuat tombol Google Sign-In. Nonaktifkan pemblokir script Google lalu
                          muat ulang halaman.
                        </div>
                      )}
                      {busy && (
                        <div className="text-xs text-cyan-300 flex items-center gap-1.5">
                          <Loader2 className="h-3.5 w-3.5 animate-spin" /> Memverifikasi akun Google...
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="text-xs text-amber-200">
                      Memuat layanan Google Sign-In...
                    </div>
                  )}

                  <div className="text-[11px] text-slate-400">
                    Akun baru otomatis mendapat <strong>Nomor Pengguna (NP) 5 digit permanen</strong>{' '}
                    &amp; ruang kerja terisolasi.
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-center gap-2 text-[11px]">
                  <button
                    type="button"
                    onClick={() => setLegalModal('terms')}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-800 hover:border-cyan-500/40 text-slate-300 hover:text-cyan-200"
                  >
                    <FileText className="h-3 w-3 text-amber-300" /> Syarat &amp; Ketentuan
                  </button>
                  <button
                    type="button"
                    onClick={() => setLegalModal('privacy')}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-800 hover:border-cyan-500/40 text-slate-300 hover:text-cyan-200"
                  >
                    <Lock className="h-3 w-3 text-emerald-400" /> Kebijakan Privasi
                  </button>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* FITUR UNGGULAN */}
        <section id="fitur" className="space-y-8 scroll-mt-20">
          <div className="text-center max-w-2xl mx-auto space-y-2">
            <div className="text-xs font-extrabold uppercase tracking-widest text-cyan-400">
              Fitur Platform
            </div>
            <h2 className="text-2xl sm:text-3xl font-black text-white">
              Semua Kebutuhan Audit Keamanan dalam Satu Dasbor
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
            {FEATURES.map((f) => {
              const Icon = f.icon;
              return (
                <article
                  key={f.title}
                  className="glass-panel p-5 space-y-3 border-slate-800 hover:border-cyan-500/40 transition"
                >
                  <div className="h-10 w-10 rounded-xl bg-cyan-500/15 border border-cyan-500/35 flex items-center justify-center text-cyan-300">
                    <Icon className="h-5 w-5" />
                  </div>
                  <h3 className="text-base font-extrabold text-white">{f.title}</h3>
                  <p className="text-xs text-slate-400 leading-relaxed">{f.desc}</p>
                </article>
              );
            })}
          </div>
        </section>

        {/* CARA KERJA */}
        <section id="cara-kerja" className="glass-panel p-6 sm:p-8 space-y-6 scroll-mt-20">
          <div className="text-center space-y-1.5">
            <div className="text-xs font-extrabold uppercase tracking-widest text-emerald-400">
              Alur Penggunaan
            </div>
            <h2 className="text-2xl font-black text-white">3 Langkah Mudah Mengamankan Website Anda</h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
            {[
              {
                step: '01',
                title: 'Login Akun Google',
                desc: 'Masuk dengan Google Sign-In, setujui Syarat & Ketentuan Layanan 1x, dan dapatkan NP 5 angka unik milik Anda.',
              },
              {
                step: '02',
                title: 'Pilih Paket & Scan QRIS',
                desc: 'Pilih paket sekali pakai atau Member Pro 30 hari, scan barcode QRIS Dinamis, dan unggah bukti transaksi.',
              },
              {
                step: '03',
                title: 'Scan & Download Laporan',
                desc: 'Jalankan Quick/Deep Scan URL atau Audit Kodingan SAST, lalu unduh Laporan PDF dan Prompt Perbaikan AI.',
              },
            ].map((item) => (
              <div
                key={item.step}
                className="rounded-xl bg-slate-950/80 border border-slate-800 p-5 space-y-2"
              >
                <span className="inline-block px-2.5 py-1 rounded-lg bg-cyan-500/15 border border-cyan-500/40 font-mono font-black text-cyan-300">
                  LANGKAH {item.step}
                </span>
                <div className="text-sm font-extrabold text-white">{item.title}</div>
                <p className="text-slate-400 leading-relaxed">{item.desc}</p>
              </div>
            ))}
          </div>
        </section>

        {/* PAKET & HARGA QRIS */}
        {plans.length > 0 && (
          <section id="paket" className="space-y-8 scroll-mt-20">
            <div className="text-center max-w-2xl mx-auto space-y-2">
              <div className="text-xs font-extrabold uppercase tracking-widest text-cyan-400 flex items-center justify-center gap-1.5">
                <QrCode className="h-4 w-4" /> Paket Layanan Fleksibel
              </div>
              <h2 className="text-2xl sm:text-3xl font-black text-white">
                Harga Terjangkau via QRIS Otomatis
              </h2>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
              {plans.map((p) => {
                const isMonthly = p.id === 'complete_monthly';
                return (
                  <div
                    key={p.id}
                    className={`rounded-2xl border p-5 flex flex-col justify-between gap-4 ${
                      isMonthly
                        ? 'bg-gradient-to-b from-cyan-950/50 to-slate-900 border-cyan-400/60 shadow-lg shadow-cyan-950/40'
                        : 'bg-slate-900/80 border-slate-800'
                    }`}
                  >
                    <div className="space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <span className="px-2.5 py-0.5 rounded-full text-[10px] font-extrabold uppercase bg-cyan-500/20 text-cyan-200 border border-cyan-400/40">
                          {p.badge}
                        </span>
                        <span className="text-[10px] font-mono text-slate-400">
                          {p.billingType === 'monthly' ? '30 HARI' : 'SEKALI PAKAI'}
                        </span>
                      </div>
                      <h3 className="text-base font-extrabold text-white">{p.name}</h3>
                      {p.originalPrice > p.price && (
                        <div className="flex items-center gap-2">
                          <span className="text-xs text-slate-500 line-through font-mono">
                            {formatRupiah(p.originalPrice)}
                          </span>
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-rose-500/20 text-rose-300">
                            {p.promoLabel || `DISKON ${p.discountPercent}%`}
                          </span>
                        </div>
                      )}
                      <div className="text-2xl font-black text-cyan-300">
                        {formatRupiah(p.price)}
                      </div>
                      <p className="text-xs text-slate-400 leading-relaxed">{p.description}</p>
                      <ul className="space-y-1.5 text-xs text-slate-200">
                        {(p.features || []).map((feat, i) => (
                          <li key={i} className="flex items-start gap-2">
                            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400 shrink-0 mt-0.5" />
                            <span>{feat}</span>
                          </li>
                        ))}
                      </ul>
                    </div>

                    <button
                      type="button"
                      onClick={scrollToLogin}
                      className="btn-primary w-full py-2.5 text-xs"
                    >
                      Pilih Paket
                    </button>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* FAQ */}
        <section id="faq" className="max-w-3xl mx-auto space-y-5 scroll-mt-20">
          <div className="text-center space-y-1.5">
            <div className="text-xs font-extrabold uppercase tracking-widest text-cyan-400 flex items-center justify-center gap-1.5">
              <HelpCircle className="h-4 w-4" /> Pertanyaan Umum
            </div>
            <h2 className="text-2xl font-black text-white">FAQ BugScoutWeb</h2>
          </div>

          <div className="space-y-3">
            {LANDING_FAQS.map((item, idx) => {
              const opened = openFaq === idx;
              return (
                <div
                  key={idx}
                  className={`glass-panel border overflow-hidden ${
                    opened ? 'border-cyan-500/45' : 'border-slate-800'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setOpenFaq(opened ? -1 : idx)}
                    className="w-full px-5 py-4 text-left flex items-center justify-between gap-3"
                  >
                    <span className="text-sm font-bold text-white">{item.q}</span>
                    {opened ? (
                      <ChevronUp className="h-4 w-4 text-cyan-400 shrink-0" />
                    ) : (
                      <ChevronDown className="h-4 w-4 text-slate-400 shrink-0" />
                    )}
                  </button>
                  {opened && (
                    <div className="px-5 pb-4 text-xs text-slate-300 leading-relaxed border-t border-slate-800/70 pt-2">
                      {item.a}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      </main>

      {/* Public Footer (Hanya untuk pengguna — tanpa tautan Admin) */}
      <footer className="relative z-10 border-t border-slate-800/80 bg-slate-950/90 mt-12">
        <div className="max-w-7xl mx-auto px-4 sm:px-8 py-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-400">
          <div className="flex items-center gap-2.5">
            <img
              src="/assets/branding/bugscout-icon.svg"
              alt="BugScout"
              className="h-6 w-6 rounded-lg"
            />
            <span>
              © {new Date().getFullYear()} <strong className="text-white">BugScoutWeb</strong> — Web
              Vulnerability &amp; SAST Security Scanner
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-4">
            <a href="#fitur" className="hover:text-cyan-300">
              Fitur
            </a>
            <a href="#paket" className="hover:text-cyan-300">
              Paket QRIS
            </a>
            <a href="#faq" className="hover:text-cyan-300">
              FAQ
            </a>
            <button
              type="button"
              onClick={() => setLegalModal('terms')}
              className="hover:text-cyan-300"
            >
              Syarat &amp; Ketentuan
            </button>
            <button
              type="button"
              onClick={() => setLegalModal('privacy')}
              className="hover:text-cyan-300"
            >
              Kebijakan Privasi
            </button>
          </div>
        </div>
      </footer>

      {/* Modal Syarat & Ketentuan / Kebijakan Privasi */}
      {legalModal && (
        <div
          onClick={() => setLegalModal(null)}
          className="fixed inset-0 z-50 bg-slate-950/90 flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="glass-panel w-full max-w-2xl max-h-[85vh] flex flex-col border-cyan-500/40 shadow-2xl overflow-hidden"
          >
            <div className="px-5 py-3.5 border-b border-slate-800 flex items-center justify-between gap-2 bg-slate-900/95">
              <div className="text-sm font-extrabold text-white flex items-center gap-2">
                {legalModal === 'terms' ? (
                  <>
                    <FileText className="h-4 w-4 text-amber-300" /> Syarat &amp; Ketentuan Layanan
                  </>
                ) : (
                  <>
                    <Lock className="h-4 w-4 text-emerald-400" /> Kebijakan Privasi Data
                  </>
                )}
              </div>
              <button
                type="button"
                onClick={() => setLegalModal(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="p-5 overflow-y-auto text-xs text-slate-300 leading-relaxed space-y-3">
              {legalModal === 'terms'
                ? TERMS_SECTIONS.map((sec) => (
                    <div
                      key={sec.id}
                      className="rounded-xl bg-slate-900/80 border border-slate-800 p-3.5 space-y-1"
                    >
                      <div className="font-bold text-cyan-300">{sec.title}</div>
                      <ul className="list-disc pl-4 space-y-1">
                        {sec.points.map((pt, i) => (
                          <li key={i}>{pt}</li>
                        ))}
                      </ul>
                    </div>
                  ))
                : PRIVACY_SECTIONS.map((ps) => (
                    <div
                      key={ps.id}
                      className="rounded-xl bg-slate-900/80 border border-slate-800 p-3.5 space-y-1"
                    >
                      <div className="font-bold text-emerald-300">{ps.title}</div>
                      <ul className="list-disc pl-4 space-y-1">
                        {ps.points.map((pt, i) => (
                          <li key={i}>{pt}</li>
                        ))}
                      </ul>
                    </div>
                  ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
