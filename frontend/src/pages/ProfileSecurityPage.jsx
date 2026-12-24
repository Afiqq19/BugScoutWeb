import React, { useEffect, useState } from 'react';
import {
  UserCog,
  KeyRound,
  ShieldCheck,
  CheckCircle2,
  AlertTriangle,
  Lock,
  Activity,
  Save,
  ScanFace,
  Trash2,
} from 'lucide-react';
import { api } from '../services/api.js';
import { useAuth } from '../context/AuthContext.jsx';
import FaceScanner from '../components/auth/FaceScanner.jsx';

export default function ProfileSecurityPage() {
  const { user, setUser, setQuota, refreshProfile } = useAuth();

  // Face ID management
  const [showFaceEnroll, setShowFaceEnroll] = useState(false);
  const [faceBusy, setFaceBusy] = useState(false);
  const [faceMsg, setFaceMsg] = useState(null);
  const [removeFacePwd, setRemoveFacePwd] = useState('');

  // Form Profil
  const [name, setName] = useState(user?.name || '');
  const [username, setUsername] = useState(user?.username || '');
  const [email, setEmail] = useState(user?.email || '');
  const [telegramChatId, setTelegramChatId] = useState(user?.telegram_chat_id || '');
  const [scanQuotaDaily, setScanQuotaDaily] = useState(user?.scan_quota_daily || 999);
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileMsg, setProfileMsg] = useState(null);

  // Form Ganti Password
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [savingPwd, setSavingPwd] = useState(false);
  const [pwdMsg, setPwdMsg] = useState(null);

  // Status Keamanan Website BugScoutWeb
  const [secData, setSecData] = useState(null);
  const [loadingSec, setLoadingSec] = useState(true);

  useEffect(() => {
    if (user) {
      setName(user.name || '');
      setUsername(user.username || '');
      setEmail(user.email || '');
      setTelegramChatId(user.telegram_chat_id || '');
      setScanQuotaDaily(user.scan_quota_daily || 999);
    }
  }, [user]);

  async function loadSecurityStatus() {
    setLoadingSec(true);
    try {
      const res = await api.getSecurityStatus();
      setSecData(res);
    } finally {
      setLoadingSec(false);
    }
  }

  useEffect(() => {
    loadSecurityStatus();
  }, []);

  async function handleSaveProfile(e) {
    e.preventDefault();
    setSavingProfile(true);
    setProfileMsg(null);
    try {
      const res = await api.updateProfile({
        name,
        username,
        email,
        telegramChatId,
        scanQuotaDaily: Number(scanQuotaDaily),
      });
      setUser(res.user);
      if (res.quota) setQuota(res.quota);
      setProfileMsg({ type: 'success', text: res.message || 'Profil berhasil diperbarui.' });
      await loadSecurityStatus();
    } catch (err) {
      setProfileMsg({ type: 'error', text: err.message });
    } finally {
      setSavingProfile(false);
    }
  }

  async function handleChangePassword(e) {
    e.preventDefault();
    setPwdMsg(null);
    if (newPassword !== confirmPassword) {
      setPwdMsg({ type: 'error', text: 'Konfirmasi password baru tidak cocok.' });
      return;
    }
    setSavingPwd(true);
    try {
      const res = await api.changePassword(currentPassword, newPassword);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setPwdMsg({ type: 'success', text: res.message });
      await loadSecurityStatus();
    } catch (err) {
      setPwdMsg({ type: 'error', text: err.message });
    } finally {
      setSavingPwd(false);
    }
  }

  async function handleEnrollFace(descriptor) {
    setFaceBusy(true);
    setFaceMsg(null);
    try {
      const res = await api.enrollFace(descriptor);
      setFaceMsg({ type: 'success', text: res.message });
      setShowFaceEnroll(false);
      await refreshProfile();
      await loadSecurityStatus();
    } catch (err) {
      setFaceMsg({ type: 'error', text: err.message });
    } finally {
      setFaceBusy(false);
    }
  }

  async function handleRemoveFace(e) {
    e.preventDefault();
    setFaceBusy(true);
    setFaceMsg(null);
    try {
      const res = await api.removeFace(removeFacePwd);
      setRemoveFacePwd('');
      setFaceMsg({ type: 'success', text: res.message });
      await refreshProfile();
      await loadSecurityStatus();
    } catch (err) {
      setFaceMsg({ type: 'error', text: err.message });
    } finally {
      setFaceBusy(false);
    }
  }

  const s = secData?.security || {};
  const checks = [
    { label: 'Biometrik Wajah (Face ID)', ok: s.faceIdEnrolled, desc: s.faceIdEnrolled ? 'Aktif — wajib verifikasi wajah + lockout 3x/5m' : 'Belum didaftarkan — aktifkan di panel di atas' },
    { label: 'Koneksi Database MariaDB', ok: s.databaseConnected, desc: 'Penyimpanan terstruktur utf8mb4' },
    { label: 'Playwright Chromium Engine', ok: s.playwrightChromiumReady, desc: 'Untuk Deep Scan & Screenshot Bot' },
    { label: 'Proteksi SSRF Guard', ok: s.ssrfGuardActive, desc: 'Blokir localhost, IP privat & metadata cloud' },
    { label: 'Enkripsi Kredensial Bot', ok: true, desc: s.credentialEncryptionAlgorithm || 'AES-256-GCM' },
    { label: 'Redaksi Data Sensitif AI', ok: s.aiSensitiveRedactionActive, desc: 'Sensor password/token/cookie sebelum LLM' },
    { label: 'Registrasi Publik Diblokir', ok: s.publicRegistrationBlocked, desc: 'Hanya akun Admin pribadi yang dapat masuk' },
    { label: 'Helmet & API Rate Limiter', ok: s.helmetAndRateLimitActive, desc: 'Perlindungan brute-force & HTTP headers' },
    {
      label: 'JWT Secret Hardened (.env)',
      ok: s.jwtSecretHardened,
      desc: s.jwtSecretHardened
        ? 'Menggunakan kunci JWT kustom aman'
        : 'Disarankan ganti JWT_SECRET default di .env',
    },
    {
      label: 'Encryption Key Hardened (.env)',
      ok: s.encryptionKeyHardened,
      desc: s.encryptionKeyHardened
        ? 'Menggunakan kunci enkripsi 32-byte kustom'
        : 'Disarankan ganti ENCRYPTION_KEY default di .env',
    },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl sm:text-3xl font-extrabold text-white flex items-center gap-2.5">
          <UserCog className="h-7 w-7 text-cyan-400" />
          Profil Admin & Keamanan Website
        </h1>
        <p className="text-sm text-slate-400 mt-1">
          Kelola identitas akun Admin, ganti password, konfigurasi Telegram alert, serta pantau
          status keamanan aplikasi BugScoutWeb Anda.
        </p>
      </div>

      {/* Row 1: Edit Profil + Ganti Password */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <form onSubmit={handleSaveProfile} className="glass-panel p-6 space-y-4">
          <h2 className="text-base font-bold text-white flex items-center gap-2">
            <UserCog className="h-4 w-4 text-cyan-400" />
            Informasi Profil Admin
          </h2>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">Nama Lengkap</label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="input-field"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Username Login
              </label>
              <input
                type="text"
                required
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                className="input-field"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">Email Admin</label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="input-field"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Telegram Chat ID (Opsional)
              </label>
              <input
                type="text"
                value={telegramChatId}
                onChange={(e) => setTelegramChatId(e.target.value)}
                placeholder="Contoh: 782341290"
                className="input-field"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Batas Kuota Scan / Hari
              </label>
              <input
                type="number"
                min={1}
                max={9999}
                value={scanQuotaDaily}
                onChange={(e) => setScanQuotaDaily(e.target.value)}
                className="input-field"
              />
            </div>
          </div>

          {profileMsg && (
            <div
              className={`rounded-xl px-3.5 py-2.5 text-xs border ${
                profileMsg.type === 'success'
                  ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                  : 'bg-rose-500/15 border-rose-500/40 text-rose-300'
              }`}
            >
              {profileMsg.text}
            </div>
          )}

          <button type="submit" disabled={savingProfile} className="btn-primary w-full">
            <Save className="h-4 w-4" />
            {savingProfile ? 'Menyimpan...' : 'Simpan Perubahan Profil'}
          </button>
        </form>

        {/* Ganti Password */}
        <form onSubmit={handleChangePassword} className="glass-panel p-6 space-y-4">
          <h2 className="text-base font-bold text-white flex items-center gap-2">
            <KeyRound className="h-4 w-4 text-amber-400" />
            Ganti Password Admin
          </h2>
          <p className="text-xs text-slate-400">
            Password disimpan menggunakan hashing <strong>bcrypt</strong>. Perubahan langsung berlaku
            dan tercatat di Audit Log.
          </p>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">Password Lama</label>
            <input
              type="password"
              required
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              placeholder="Masukkan password saat ini"
              className="input-field"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">
              Password Baru (min. 8 karakter)
            </label>
            <input
              type="password"
              required
              minLength={8}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="Masukkan password baru"
              className="input-field"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">
              Konfirmasi Password Baru
            </label>
            <input
              type="password"
              required
              minLength={8}
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="Ulangi password baru"
              className="input-field"
            />
          </div>

          {pwdMsg && (
            <div
              className={`rounded-xl px-3.5 py-2.5 text-xs border ${
                pwdMsg.type === 'success'
                  ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                  : 'bg-rose-500/15 border-rose-500/40 text-rose-300'
              }`}
            >
              {pwdMsg.text}
            </div>
          )}

          <button type="submit" disabled={savingPwd} className="btn-secondary w-full">
            <Lock className="h-4 w-4 text-amber-400" />
            {savingPwd ? 'Memperbarui...' : 'Perbarui Password'}
          </button>
        </form>
      </div>

      {/* Row 1.5: Pengaturan Biometrik Wajah (Face ID Admin) */}
      <div className="glass-panel p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-white flex items-center gap-2">
              <ScanFace className="h-5 w-5 text-cyan-400" />
              Keamanan Biometrik Wajah (Face ID Admin)
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Wajah disimpan sebagai vektor 128-dimensi terenkripsi <strong>AES-256-GCM</strong>.
              Maksimal 3x percobaan gagal sebelum dikunci otomatis selama 5 menit.
            </p>
          </div>
          <div className="flex items-center gap-2.5">
            {user?.face_enrolled ? (
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-emerald-500/15 text-emerald-300 border border-emerald-500/40">
                <CheckCircle2 className="h-3.5 w-3.5" /> Wajah Terdaftar
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-amber-500/15 text-amber-300 border border-amber-500/40">
                <AlertTriangle className="h-3.5 w-3.5" /> Belum Terdaftar
              </span>
            )}
            <button
              type="button"
              onClick={() => setShowFaceEnroll((v) => !v)}
              className="btn-primary text-xs py-2"
            >
              <ScanFace className="h-4 w-4" />
              {showFaceEnroll
                ? 'Tutup Kamera'
                : user?.face_enrolled
                ? 'Perbarui Wajah'
                : 'Daftarkan Wajah Sekarang'}
            </button>
          </div>
        </div>

        {faceMsg && (
          <div
            className={`rounded-xl px-4 py-2.5 text-xs border ${
              faceMsg.type === 'success'
                ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                : 'bg-rose-500/15 border-rose-500/40 text-rose-300'
            }`}
          >
            {faceMsg.text}
          </div>
        )}

        {showFaceEnroll && (
          <div className="max-w-md pt-2">
            <FaceScanner
              mode="enroll"
              busy={faceBusy}
              actionLabel={user?.face_enrolled ? 'Simpan Pembaruan Wajah' : 'Daftarkan Wajah Admin'}
              onCaptureDescriptor={handleEnrollFace}
            />
          </div>
        )}

        {user?.face_enrolled && !showFaceEnroll && (
          <form
            onSubmit={handleRemoveFace}
            className="pt-3 border-t border-slate-800/80 flex flex-col sm:flex-row sm:items-center gap-3 max-w-xl"
          >
            <input
              type="password"
              required
              value={removeFacePwd}
              onChange={(e) => setRemoveFacePwd(e.target.value)}
              placeholder="Konfirmasi password Admin untuk reset Face ID..."
              className="input-field text-xs flex-1"
            />
            <button type="submit" disabled={faceBusy} className="btn-danger text-xs py-2 shrink-0">
              <Trash2 className="h-3.5 w-3.5" />
              Hapus Data Wajah
            </button>
          </form>
        )}
      </div>

      {/* Row 2: Status Keamanan Sistem BugScoutWeb */}
      <div className="glass-panel p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-white flex items-center gap-2">
              <ShieldCheck className="h-5 w-5 text-emerald-400" />
              Postur Keamanan Aplikasi BugScoutWeb
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Pemeriksaan langsung terhadap lapisan proteksi backend, enkripsi, dan mesin scanner.
            </p>
          </div>
          {secData?.security?.aiProvider && (
            <span className="text-xs font-mono px-3 py-1 rounded-lg bg-slate-950 border border-slate-800 text-cyan-300">
              AI: {secData.security.aiProvider}
            </span>
          )}
        </div>

        {loadingSec ? (
          <div className="text-xs text-slate-400">Memeriksa status keamanan sistem...</div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {checks.map((c) => (
              <div
                key={c.label}
                className={`rounded-xl p-3.5 border flex items-start gap-3 ${
                  c.ok
                    ? 'bg-emerald-500/5 border-emerald-500/25'
                    : 'bg-amber-500/10 border-amber-500/35'
                }`}
              >
                {c.ok ? (
                  <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0 mt-0.5" />
                ) : (
                  <AlertTriangle className="h-4 w-4 text-amber-400 shrink-0 mt-0.5" />
                )}
                <div>
                  <div className="text-xs font-bold text-white">{c.label}</div>
                  <div className="text-[11px] text-slate-400 mt-0.5">{c.desc}</div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Row 3: Aktivitas Login & Keamanan Terakhir */}
      <div className="glass-panel p-6 space-y-3">
        <h2 className="text-base font-bold text-white flex items-center gap-2">
          <Activity className="h-4 w-4 text-cyan-400" />
          Aktivitas Keamanan Akun Terakhir
        </h2>
        <div className="divide-y divide-slate-800/70 text-xs">
          {(secData?.recentSecurityEvents || []).length === 0 ? (
            <div className="py-3 text-slate-400">Belum ada log aktivitas keamanan.</div>
          ) : (
            secData.recentSecurityEvents.map((ev) => (
              <div key={ev.id} className="py-2.5 flex items-center justify-between gap-3">
                <span className="font-mono text-cyan-300">{ev.action}</span>
                <span className="text-slate-400 font-mono">{ev.ip_address || '-'}</span>
                <span className="text-slate-500">
                  {new Date(ev.created_at).toLocaleString('id-ID')}
                </span>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
