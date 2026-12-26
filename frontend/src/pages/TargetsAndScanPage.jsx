import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Globe,
  Play,
  Trash2,
  Bot,
  Lock,
  SlidersHorizontal,
  ChevronDown,
  ChevronUp,
  Zap,
  Layers,
  RefreshCw,
  ArrowUpRight,
  ShieldCheck,
  Camera,
  CreditCard,
} from 'lucide-react';
import { api } from '../services/api.js';
import { useAuth } from '../context/AuthContext.jsx';
import GradeBadge from '../components/common/GradeBadge.jsx';

export default function TargetsAndScanPage() {
  const { user, refreshProfile } = useAuth();
  const isAdmin = user?.role === 'admin';
  const navigate = useNavigate();
  const [targets, setTargets] = useState([]);
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState(null);

  // Hero Direct Scan Form
  const [urlInput, setUrlInput] = useState('');
  const [scanMode, setScanMode] = useState('quick');
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [useAuthBot, setUseAuthBot] = useState(false);
  const [rateLimitMs, setRateLimitMs] = useState(450);
  const [timeoutMs, setTimeoutMs] = useState(12000);
  const [maxPages, setMaxPages] = useState(12);
  const [startingScan, setStartingScan] = useState(false);
  const [scanPlanPrice, setScanPlanPrice] = useState(5000);

  async function loadTargets() {
    setLoading(true);
    try {
      const tRes = await api.listTargets();
      setTargets(tRes.targets || []);
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadTargets();
    if (!isAdmin) {
      api
        .getPublicBillingConfig()
        .then((res) => {
          const p = (res.plans || []).find((x) => x.id === 'scan_single');
          if (p?.price) setScanPlanPrice(Number(p.price));
        })
        .catch(() => {});
    }
  }, [isAdmin]);

  // Deteksi otomatis apakah URL yang diketik sudah punya kredensial bot tersimpan
  const matchedTarget = targets.find((t) => {
    const cleanInput = urlInput.trim().toLowerCase().replace(/^https?:\/\//, '').split('/')[0];
    return cleanInput && t.normalized_host.toLowerCase() === cleanInput;
  });

  async function handleDirectScan(e) {
    e.preventDefault();
    if (!urlInput.trim()) return;
    setStartingScan(true);
    setFeedback(null);
    try {
      const res = await api.createScan({
        domainUrl: urlInput.trim(),
        scanMode,
        useAuthBot: Boolean(useAuthBot && matchedTarget?.has_auth_credentials),
        rateLimitMs: Number(rateLimitMs),
        timeoutMs: Number(timeoutMs),
        maxPages: Number(maxPages),
      });
      navigate(`/scans/${res.scan.id}`);
      refreshProfile().catch(() => {});
    } catch (err) {
      setFeedback({ type: 'error', text: err.message, code: err.code });
    } finally {
      setStartingScan(false);
    }
  }

  async function handleQuickRescan(target, mode = 'quick', withAuth = false) {
    setStartingScan(true);
    setFeedback(null);
    try {
      const res = await api.createScan({
        targetId: target.id,
        scanMode: mode,
        useAuthBot: Boolean(withAuth && target.has_auth_credentials),
        rateLimitMs: 500,
        timeoutMs: mode === 'deep' ? 15000 : 10000,
        maxPages: mode === 'deep' ? 10 : 1,
      });
      navigate(`/scans/${res.scan.id}`);
      refreshProfile().catch(() => {});
    } catch (err) {
      setFeedback({ type: 'error', text: err.message, code: err.code });
      setStartingScan(false);
    }
  }

  async function handleDeleteTarget(id) {
    await api.deleteTarget(id);
    await loadTargets();
  }

  return (
    <div className="space-y-7">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-white">
            Scan Keamanan Website
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            Tempel link website Anda dan langsung jalankan audit otomatis + ringkasan & prompt
            perbaikan AI.
          </p>
        </div>
        <div className="inline-flex items-center gap-1.5 text-xs text-emerald-300 bg-emerald-500/10 border border-emerald-500/25 px-3 py-1.5 rounded-full self-start sm:self-auto">
          <ShieldCheck className="h-3.5 w-3.5" />
          Engine v4.0 • 9 Modul + Bot Bug Hunter
        </div>
      </div>

      {!isAdmin && (
        <div className="rounded-xl bg-slate-900/90 border border-cyan-500/35 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs text-slate-200">
            Sisa Kuota Scan Website Anda:{' '}
            <strong className={Number(user?.scan_credits || 0) > 0 ? 'text-emerald-300' : 'text-rose-300'}>
              {user?.scan_credits ?? 0}x Scan
            </strong>{' '}
            {(user?.scan_credits ?? 0) === 0 && '• Wajib beli paket sebelum memindai link website.'}
          </div>
          <Link to="/billing" className="btn-primary text-xs py-1.5 px-3">
            <CreditCard className="h-3.5 w-3.5" />
            Beli Kuota (Mulai Rp {Number(scanPlanPrice || 5000).toLocaleString('id-ID')})
          </Link>
        </div>
      )}

      {feedback && (
        <div
          className={`rounded-xl px-4 py-3 text-xs border flex flex-wrap items-center justify-between gap-2 ${
            feedback.type === 'success'
              ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
              : 'bg-rose-500/15 border-rose-500/40 text-rose-300'
          }`}
        >
          <span>{feedback.text}</span>
          {feedback.code === 'PAYMENT_REQUIRED' && (
            <Link to="/billing" className="btn-primary text-xs py-1 px-3 shrink-0">
              Bayar QRIS Sekarang
            </Link>
          )}
        </div>
      )}

      {/* HERO DIRECT SCANNER CARD */}
      <div className="relative rounded-2xl p-[1px] bg-gradient-to-br from-cyan-500/50 via-slate-700/50 to-emerald-500/40 shadow-2xl shadow-cyan-950/40">
        <form
          onSubmit={handleDirectScan}
          className="rounded-2xl bg-slate-900/95 backdrop-blur-xl p-6 sm:p-7 space-y-5"
        >
          <div className="flex flex-col md:flex-row gap-3">
            <div className="relative flex-1">
              <Globe className="h-5 w-5 text-cyan-400 absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                required
                value={urlInput}
                onChange={(e) => setUrlInput(e.target.value)}
                placeholder="https://website-anda.com"
                className="w-full rounded-xl bg-slate-950 border border-slate-700/90 pl-12 pr-4 py-3.5 text-base text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-cyan-400/50 focus:border-cyan-400 transition"
              />
            </div>

            <button
              type="submit"
              disabled={startingScan || !urlInput.trim()}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-cyan-400 to-emerald-400 hover:from-cyan-300 hover:to-emerald-300 text-slate-950 font-bold px-7 py-3.5 text-sm sm:text-base transition shadow-lg shadow-cyan-500/25 disabled:opacity-50 shrink-0"
            >
              <Play className="h-4 w-4 fill-slate-950" />
              {startingScan ? 'Memulai Scan...' : 'Mulai Scan Sekarang'}
            </button>
          </div>

          {/* Deteksi otomatis akun uji coba bot */}
          {matchedTarget?.has_auth_credentials && (
            <div className="rounded-xl bg-indigo-500/15 border border-indigo-500/35 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
              <label className="flex items-center gap-2.5 text-xs text-indigo-200 cursor-pointer font-medium">
                <input
                  type="checkbox"
                  checked={useAuthBot}
                  onChange={(e) => {
                    setUseAuthBot(e.target.checked);
                    if (e.target.checked) setScanMode('deep');
                  }}
                  className="rounded border-indigo-400 bg-slate-950 text-indigo-500"
                />
                <Bot className="h-4 w-4 text-indigo-300" />
                Akun uji coba terenkripsi terdeteksi untuk{' '}
                <strong>{matchedTarget.normalized_host}</strong> — aktifkan Login Bot & Screenshot!
              </label>
            </div>
          )}

          {/* Mode Selector + Advanced Toggle */}
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pt-1">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 flex-1 max-w-2xl">
              <button
                type="button"
                onClick={() => setScanMode('quick')}
                className={`flex items-start gap-3 p-3.5 rounded-xl border text-left transition ${
                  scanMode === 'quick'
                    ? 'bg-cyan-500/12 border-cyan-400/70 ring-1 ring-cyan-400/30'
                    : 'bg-slate-950/70 border-slate-800 hover:border-slate-700'
                }`}
              >
                <div
                  className={`p-2 rounded-lg shrink-0 ${
                    scanMode === 'quick'
                      ? 'bg-cyan-400/20 text-cyan-300'
                      : 'bg-slate-800 text-slate-400'
                  }`}
                >
                  <Zap className="h-4 w-4" />
                </div>
                <div>
                  <div className="text-xs font-bold text-white flex items-center gap-1.5">
                    Quick Scan Pro v4
                    <span className="px-1.5 py-0.5 rounded text-[9px] font-mono bg-cyan-500/20 text-cyan-200">
                      9 Modul
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-400 mt-0.5">
                    Headers + Permissions-Policy/COOP, SSL/TLS, Cookie/CORS, Tech Stack, JS CVE,
                    SPF/DMARC, Laravel Log/Env, &amp; Deteksi API Key/Secret JS
                  </div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => setScanMode('deep')}
                className={`flex items-start gap-3 p-3.5 rounded-xl border text-left transition ${
                  scanMode === 'deep'
                    ? 'bg-emerald-500/12 border-emerald-400/70 ring-1 ring-emerald-400/30'
                    : 'bg-slate-950/70 border-slate-800 hover:border-slate-700'
                }`}
              >
                <div
                  className={`p-2 rounded-lg shrink-0 ${
                    scanMode === 'deep'
                      ? 'bg-emerald-400/20 text-emerald-300'
                      : 'bg-slate-800 text-slate-400'
                  }`}
                >
                  <Layers className="h-4 w-4" />
                </div>
                <div>
                  <div className="text-xs font-bold text-white flex items-center gap-1.5">
                    Deep Scan + Bot Bug Hunter v4
                    <span className="px-1.5 py-0.5 rounded text-[9px] font-mono bg-emerald-500/20 text-emerald-200">
                      Auto-SS Bug
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-400 mt-0.5">
                    Semua 9 modul + Sitemap/TRACE + Bot Playwright klik semua fitur, auto-scroll
                    &amp; jepret screenshot setiap bug (Desktop + Mobile 390px)
                  </div>
                </div>
              </button>
            </div>

            <button
              type="button"
              onClick={() => setShowAdvanced((v) => !v)}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-400 hover:text-cyan-300 transition self-start lg:self-center"
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              Pengaturan Lanjutan
              {showAdvanced ? (
                <ChevronUp className="h-3.5 w-3.5" />
              ) : (
                <ChevronDown className="h-3.5 w-3.5" />
              )}
            </button>
          </div>

          {showAdvanced && (
            <div className="pt-4 border-t border-slate-800/90 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] font-medium text-slate-400 mb-1">
                    Rate Limit / Jeda Request (ms)
                  </label>
                  <input
                    type="number"
                    min={200}
                    max={5000}
                    value={rateLimitMs}
                    onChange={(e) => setRateLimitMs(e.target.value)}
                    className="input-field text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-400 mb-1">
                    Timeout Request (ms)
                  </label>
                  <input
                    type="number"
                    min={3000}
                    max={30000}
                    value={timeoutMs}
                    onChange={(e) => setTimeoutMs(e.target.value)}
                    className="input-field text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-400 mb-1">
                    Maks Halaman (Deep Scan)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={50}
                    disabled={scanMode === 'quick'}
                    value={maxPages}
                    onChange={(e) => setMaxPages(e.target.value)}
                    className="input-field text-xs"
                  />
                </div>
              </div>
            </div>
          )}
        </form>
      </div>

      {/* DAFTAR WEBSITE TERSIMPAN */}
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold text-white">Website Tersimpan ({targets.length})</h2>
          <Link to="/bot" className="text-xs font-semibold text-cyan-400 hover:underline">
            Atur Akun Uji Coba Bot →
          </Link>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {loading ? (
            <div className="glass-panel p-6 text-xs text-slate-400 col-span-full">
              Memuat daftar website...
            </div>
          ) : targets.length === 0 ? (
            <div className="glass-panel p-8 text-center col-span-full space-y-2">
              <Globe className="h-8 w-8 text-slate-600 mx-auto" />
              <div className="text-sm font-semibold text-slate-300">
                Belum ada website yang dipindai
              </div>
              <p className="text-xs text-slate-500">
                Masukkan URL website Anda di kotak atas lalu klik{' '}
                <strong>Mulai Scan Sekarang</strong>.
              </p>
            </div>
          ) : (
            targets.map((t) => (
              <div
                key={t.id}
                className="glass-panel p-5 flex flex-col justify-between gap-4 hover:border-slate-700 transition"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h3 className="font-bold text-white truncate">{t.normalized_host}</h3>
                      {t.has_auth_credentials && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] bg-indigo-500/15 text-indigo-300 border border-indigo-500/30">
                          <Lock className="h-2.5 w-2.5" /> Auth Bot Siap
                        </span>
                      )}
                    </div>
                    <p className="text-xs font-mono text-slate-400 truncate mt-0.5">
                      {t.domain_url}
                    </p>
                  </div>
                  {t.latest_grade && (
                    <GradeBadge grade={t.latest_grade} score={t.latest_score} size="sm" />
                  )}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-800/80">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={startingScan}
                      onClick={() => handleQuickRescan(t, 'quick', false)}
                      className="btn-primary text-xs py-1.5 px-3"
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                      Quick Scan
                    </button>
                    <button
                      type="button"
                      disabled={startingScan}
                      onClick={() => handleQuickRescan(t, 'deep', t.has_auth_credentials)}
                      className="btn-secondary text-xs py-1.5 px-3"
                    >
                      <Camera className="h-3.5 w-3.5 text-emerald-400" />
                      {t.has_auth_credentials ? 'Bot Login + SS' : 'Deep + SS'}
                    </button>
                    {t.latest_scan_id && (
                      <Link
                        to={`/scans/${t.latest_scan_id}`}
                        className="btn-secondary text-xs py-1.5 px-3"
                      >
                        Laporan <ArrowUpRight className="h-3.5 w-3.5" />
                      </Link>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => handleDeleteTarget(t.id)}
                    className="p-2 rounded-lg text-slate-500 hover:text-rose-300 hover:bg-rose-500/10 transition"
                    title="Hapus website"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
