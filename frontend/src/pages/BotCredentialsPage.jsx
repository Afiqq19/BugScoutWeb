import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Bot,
  KeyRound,
  Lock,
  Play,
  ShieldCheck,
  Trash2,
  Camera,
  AlertTriangle,
  CheckCircle2,
  SlidersHorizontal,
} from 'lucide-react';
import { api } from '../services/api.js';

export default function BotCredentialsPage() {
  const navigate = useNavigate();
  const [targets, setTargets] = useState([]);
  const [playwrightReady, setPlaywrightReady] = useState(null);
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState(null);
  const [runningTargetId, setRunningTargetId] = useState(null);

  // Form kredensial akun uji coba
  const [selectedTargetId, setSelectedTargetId] = useState('');
  const [loginUrl, setLoginUrl] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showSelectors, setShowSelectors] = useState(false);
  const [usernameSelector, setUsernameSelector] = useState('');
  const [passwordSelector, setPasswordSelector] = useState('');
  const [submitSelector, setSubmitSelector] = useState('');
  const [saving, setSaving] = useState(false);

  async function loadData() {
    setLoading(true);
    try {
      const [tRes, secRes] = await Promise.all([
        api.listTargets(),
        api.getSecurityStatus().catch(() => null),
      ]);
      const list = tRes.targets || [];
      setTargets(list);
      if (list.length && !selectedTargetId) {
        setSelectedTargetId(String(list[0].id));
        setLoginUrl(`${list[0].domain_url.replace(/\/$/, '')}/login`);
      }
      if (secRes?.security) {
        setPlaywrightReady(Boolean(secRes.security.playwrightChromiumReady));
      }
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadData();
  }, []);

  function handleTargetChange(id) {
    setSelectedTargetId(id);
    const found = targets.find((t) => String(t.id) === String(id));
    if (found) {
      setLoginUrl(`${found.domain_url.replace(/\/$/, '')}/login`);
    }
  }

  async function handleSaveCredentials(e) {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    try {
      const res = await api.saveCredentials(Number(selectedTargetId), {
        loginUrl,
        username,
        password,
        usernameSelector,
        passwordSelector,
        submitSelector,
      });
      setPassword('');
      setFeedback({ type: 'success', text: res.message });
      await loadData();
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteCredentials(targetId) {
    setFeedback(null);
    try {
      await api.deleteCredentials(targetId);
      setFeedback({ type: 'success', text: 'Kredensial akun uji coba berhasil dihapus.' });
      await loadData();
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    }
  }

  async function handleRunBotScan(target, withAuth) {
    setRunningTargetId(target.id);
    setFeedback(null);
    try {
      const res = await api.createScan({
        targetId: target.id,
        scanMode: 'deep',
        useAuthBot: Boolean(withAuth && target.has_auth_credentials),
        rateLimitMs: 450,
        timeoutMs: 15000,
        maxPages: 14,
      });
      navigate(`/scans/${res.scan.id}`);
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
      setRunningTargetId(null);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-white flex items-center gap-2.5">
            <Bot className="h-7 w-7 text-cyan-400" />
            Bot Bug Hunter v4 &amp; Uji Login
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            Bot Playwright v4 otomatis login dengan kredensial AES-256-GCM, menguji fitur/menu/tab
            internal + Mobile 390px, menandai bug dengan kotak merah, dan memotret setiap bug yang
            muncul!
          </p>
        </div>

        {playwrightReady !== null && (
          <div
            className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold border self-start ${
              playwrightReady
                ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                : 'bg-amber-500/15 border-amber-500/40 text-amber-300'
            }`}
          >
            {playwrightReady ? (
              <>
                <CheckCircle2 className="h-4 w-4" /> Chromium Playwright Siap (Screenshot Aktif)
              </>
            ) : (
              <>
                <AlertTriangle className="h-4 w-4" /> Chromium Sedang Disiapkan / Belum Terpasang
              </>
            )}
          </div>
        )}
      </div>

      {feedback && (
        <div
          className={`rounded-xl px-4 py-3 text-xs border ${
            feedback.type === 'success'
              ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
              : 'bg-rose-500/15 border-rose-500/40 text-rose-300'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* Cara Kerja Bot + Pagar Etis */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="glass-panel p-4 space-y-1.5">
          <div className="text-xs font-bold text-cyan-300 flex items-center gap-1.5">
            <KeyRound className="h-4 w-4" /> 1. Simpan Akun Uji Coba
          </div>
          <p className="text-xs text-slate-400 leading-relaxed">
            Masukkan URL halaman login + akun uji coba non-admin. Kredensial langsung dienkripsi{' '}
            <strong>AES-256-GCM</strong> di MariaDB.
          </p>
        </div>
        <div className="glass-panel p-4 space-y-1.5">
          <div className="text-xs font-bold text-emerald-300 flex items-center gap-1.5">
            <Camera className="h-4 w-4" /> 2. Jalankan Bot Scan
          </div>
          <p className="text-xs text-slate-400 leading-relaxed">
            Klik tombol <strong>Jalankan Bot + Screenshot</strong> di bawah. Bot akan login otomatis,
            menelusuri halaman internal, dan merekam screenshot tiap halaman.
          </p>
        </div>
        <div className="glass-panel p-4 space-y-1.5">
          <div className="text-xs font-bold text-indigo-300 flex items-center gap-1.5">
            <ShieldCheck className="h-4 w-4" /> 3. Pagar Etis Bot Aktif
          </div>
          <p className="text-xs text-slate-400 leading-relaxed">
            Bot <strong>dilarang</strong> mengklik tombol hapus, bayar, kirim, atau logout, serta
            tidak pernah keluar dari domain website Anda.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Form Simpan Kredensial */}
        <form onSubmit={handleSaveCredentials} className="glass-panel p-6 space-y-4">
          <h2 className="text-base font-bold text-white flex items-center gap-2">
            <Lock className="h-4 w-4 text-indigo-400" />
            Atur Akun Uji Coba Website
          </h2>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">
              Pilih Website Tersimpan
            </label>
            <select
              required
              value={selectedTargetId}
              onChange={(e) => handleTargetChange(e.target.value)}
              className="input-field"
            >
              <option value="">-- Pilih Website --</option>
              {targets.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.normalized_host} {t.has_auth_credentials ? '(Sudah ada akun)' : ''}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">
              URL Halaman Login (harus di domain yang sama)
            </label>
            <input
              type="url"
              required
              value={loginUrl}
              onChange={(e) => setLoginUrl(e.target.value)}
              placeholder="https://website-anda.com/login"
              className="input-field"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Username / Email Uji Coba
              </label>
              <input
                type="text"
                required
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="qa@website-anda.com"
                className="input-field"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Password Uji Coba
              </label>
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Password akun uji coba"
                className="input-field"
              />
            </div>
          </div>

          <button
            type="button"
            onClick={() => setShowSelectors((v) => !v)}
            className="inline-flex items-center gap-1.5 text-xs text-slate-400 hover:text-cyan-300"
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            {showSelectors ? 'Sembunyikan' : 'Atur'} Selector Form Login Custom (Opsional)
          </button>

          {showSelectors && (
            <div className="grid grid-cols-1 gap-2.5 pt-2 border-t border-slate-800">
              <input
                type="text"
                value={usernameSelector}
                onChange={(e) => setUsernameSelector(e.target.value)}
                placeholder='Selector input username (opsional, contoh: input[name="email"])'
                className="input-field text-xs"
              />
              <input
                type="text"
                value={passwordSelector}
                onChange={(e) => setPasswordSelector(e.target.value)}
                placeholder='Selector input password (opsional, contoh: input[name="password"])'
                className="input-field text-xs"
              />
              <input
                type="text"
                value={submitSelector}
                onChange={(e) => setSubmitSelector(e.target.value)}
                placeholder='Selector tombol login (opsional, contoh: button[type="submit"])'
                className="input-field text-xs"
              />
            </div>
          )}

          <button
            type="submit"
            disabled={saving || !selectedTargetId}
            className="btn-primary w-full"
          >
            <Lock className="h-4 w-4" />
            {saving ? 'Mengenkripsi & Menyimpan...' : 'Simpan Kredensial Terenkripsi'}
          </button>
        </form>

        {/* Daftar Website Siap Bot Scan */}
        <div className="glass-panel p-6 space-y-4">
          <h2 className="text-base font-bold text-white flex items-center gap-2">
            <Camera className="h-4 w-4 text-emerald-400" />
            Jalankan Bot Crawl & Screenshot
          </h2>

          {loading ? (
            <div className="text-xs text-slate-400">Memuat daftar website...</div>
          ) : targets.length === 0 ? (
            <div className="text-xs text-slate-400">
              Belum ada website tersimpan. Lakukan scan pertama di menu <strong>Scan Website</strong>.
            </div>
          ) : (
            <div className="space-y-3">
              {targets.map((t) => (
                <div
                  key={t.id}
                  className="rounded-xl bg-slate-950/75 border border-slate-800 p-4 space-y-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-bold text-sm text-white truncate">
                        {t.normalized_host}
                      </div>
                      <div className="text-[11px] font-mono text-slate-400 truncate">
                        {t.domain_url}
                      </div>
                    </div>
                    {t.has_auth_credentials ? (
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] bg-emerald-500/15 text-emerald-300 border border-emerald-500/35 shrink-0">
                        <Lock className="h-3 w-3" /> Akun Tersimpan
                      </span>
                    ) : (
                      <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] bg-slate-800 text-slate-400 border border-slate-700 shrink-0">
                        Tanpa Login
                      </span>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-800/80">
                    <button
                      type="button"
                      disabled={runningTargetId === t.id}
                      onClick={() => handleRunBotScan(t, t.has_auth_credentials)}
                      className="btn-primary text-xs py-2 px-3.5"
                    >
                      <Play className="h-3.5 w-3.5" />
                      {runningTargetId === t.id
                        ? 'Memulai Bot...'
                        : t.has_auth_credentials
                        ? 'Jalankan Authenticated Bot + Screenshot'
                        : 'Jalankan Deep Scan + Screenshot'}
                    </button>

                    {t.has_auth_credentials && (
                      <button
                        type="button"
                        onClick={() => handleDeleteCredentials(t.id)}
                        className="inline-flex items-center gap-1 text-xs text-rose-300 hover:text-rose-200 px-2 py-1 rounded-lg hover:bg-rose-500/10"
                      >
                        <Trash2 className="h-3.5 w-3.5" /> Hapus Akun
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
