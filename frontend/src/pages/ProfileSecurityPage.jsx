import React, { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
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
  Rocket,
  Copy,
  Check,
  ExternalLink,
  Eye,
  EyeOff,
  GitCommit,
  GitBranch,
  Terminal,
  RefreshCw,
  Server,
  Clock,
  Sparkles,
  Loader2,
  QrCode,
  Upload,
  XCircle,
  CreditCard,
} from 'lucide-react';
import { api } from '../services/api.js';
import { useAuth } from '../context/AuthContext.jsx';
import FaceScanner from '../components/auth/FaceScanner.jsx';

function formatUptime(seconds = 0) {
  const s = Math.max(0, Number(seconds || 0));
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (d > 0) return `${d}h ${h}j ${m}m`;
  if (h > 0) return `${h}j ${m}m`;
  return `${m}m ${s % 60}d`;
}

export default function ProfileSecurityPage() {
  const { user, setUser, setQuota, refreshProfile } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();

  const tabParam = searchParams.get('tab');
  const activeTab = ['profile', 'security', 'billing', 'deploy'].includes(tabParam)
    ? tabParam
    : 'profile';

  function selectTab(nextTab) {
    setSearchParams(nextTab === 'profile' ? {} : { tab: nextTab }, { replace: true });
  }

  // Admin QRIS & Google Login Billing Panel State
  const [billingPanel, setBillingPanel] = useState(null);
  const [qrisImageInput, setQrisImageInput] = useState('');
  const [merchantNameInput, setMerchantNameInput] = useState('BugScoutWeb Official');
  const [qrisInstructionsInput, setQrisInstructionsInput] = useState('');
  const [googleClientIdInput, setGoogleClientIdInput] = useState('');
  const [verificationModeInput, setVerificationModeInput] = useState('ai_assist');
  const [qrisFormatModeInput, setQrisFormatModeInput] = useState('dynamic_010212');
  const [geminiApiKeyInput, setGeminiApiKeyInput] = useState('');
  const [planPricingInput, setPlanPricingInput] = useState({});
  const [showGoogleGuide, setShowGoogleGuide] = useState(false);
  const [savingBillingSettings, setSavingBillingSettings] = useState(false);
  const [billingMsg, setBillingMsg] = useState(null);
  const [processingOrderId, setProcessingOrderId] = useState(null);
  const [adminOrderFilter, setAdminOrderFilter] = useState('all'); // 'actionable' | 'paid' | 'expired' | 'all'
  const [rejectModalOrder, setRejectModalOrder] = useState(null);
  const [proofModalOrder, setProofModalOrder] = useState(null);
  const [rejectReasonInput, setRejectReasonInput] = useState(
    'Bukti transfer tidak sesuai / belum masuk.'
  );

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
  const [showPwdFields, setShowPwdFields] = useState(false);
  const [savingPwd, setSavingPwd] = useState(false);
  const [pwdMsg, setPwdMsg] = useState(null);

  // Status Keamanan Website BugScoutWeb
  const [secData, setSecData] = useState(null);
  const [loadingSec, setLoadingSec] = useState(true);

  // Auto-Deploy MSS State
  const [deployInfo, setDeployInfo] = useState(null);
  const [loadingDeploy, setLoadingDeploy] = useState(true);
  const [deploying, setDeploying] = useState(false);
  const [reconnecting, setReconnecting] = useState(false);
  const [deployResult, setDeployResult] = useState(null);
  const [deployError, setDeployError] = useState(null);
  const [revealDeployUrl, setRevealDeployUrl] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState(false);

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

  async function loadDeployInfo() {
    setLoadingDeploy(true);
    try {
      const res = await api.getDeployInfo();
      setDeployInfo(res);
    } catch {
      // abaikan jika sedang restart
    } finally {
      setLoadingDeploy(false);
    }
  }

  async function loadBillingPanel() {
    try {
      const res = await api.adminGetBillingPanel();
      setBillingPanel(res);
      setQrisImageInput(res.settings?.qrisImage || '');
      setMerchantNameInput(res.settings?.merchantName || 'BugScoutWeb Official');
      setQrisInstructionsInput(res.settings?.instructions || '');
      setGoogleClientIdInput(res.settings?.googleClientId || '');
      setVerificationModeInput(res.settings?.verificationMode || 'ai_assist');
      setQrisFormatModeInput(res.settings?.qrisFormatMode || 'dynamic_010212');
      if (Array.isArray(res.plans)) {
        const pricingMap = {};
        for (const p of res.plans) {
          pricingMap[p.id] = {
            name: p.shortName || p.name,
            price: Number(p.price || 0),
            originalPrice: Number(p.originalPrice || 0),
            promoLabel: p.promoLabel || '',
          };
        }
        setPlanPricingInput(pricingMap);
      }
    } catch {
      // ignore
    }
  }

  useEffect(() => {
    loadSecurityStatus();
    loadDeployInfo();
    loadBillingPanel();
  }, []);

  async function handleUploadQrisFile(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    setBillingMsg(null);
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const maxDim = 1100;
        let w = img.width;
        let h = img.height;
        if (w > maxDim || h > maxDim) {
          const ratio = Math.min(maxDim / w, maxDim / h);
          w = Math.round(w * ratio);
          h = Math.round(h * ratio);
        }
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0, w, h);
        const compressed = canvas.toDataURL('image/jpeg', 0.88);
        setQrisImageInput(compressed);
        setBillingMsg({
          type: 'success',
          text: 'Gambar QRIS siap! Klik tombol "Simpan Pengaturan QRIS, AI & Google" di bawah untuk menyimpan ke server.',
        });
      };
      img.onerror = () => {
        setQrisImageInput(String(reader.result || ''));
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  }

  async function handleSaveBillingSettings(e) {
    e.preventDefault();
    setSavingBillingSettings(true);
    setBillingMsg(null);
    try {
      const res = await api.adminUpdateBillingSettings({
        qrisImage: qrisImageInput,
        merchantName: merchantNameInput,
        instructions: qrisInstructionsInput,
        googleClientId: googleClientIdInput,
        verificationMode: verificationModeInput,
        qrisFormatMode: qrisFormatModeInput,
        planPricing: planPricingInput,
        ...(geminiApiKeyInput.trim() ? { geminiApiKey: geminiApiKeyInput.trim() } : {}),
      });
      setGeminiApiKeyInput('');
      setBillingMsg({ type: 'success', text: res.message });
      await loadBillingPanel();
    } catch (err) {
      setBillingMsg({ type: 'error', text: err.message });
    } finally {
      setSavingBillingSettings(false);
    }
  }

  async function handleAiReverifyOrder(orderId) {
    setProcessingOrderId(orderId);
    setBillingMsg(null);
    try {
      const res = await api.adminReverifyOrderWithAi(orderId);
      setBillingMsg({
        type: res.aiVerification?.verdict === 'pass' ? 'success' : 'error',
        text: res.message,
      });
      await loadBillingPanel();
    } catch (err) {
      setBillingMsg({ type: 'error', text: err.message });
    } finally {
      setProcessingOrderId(null);
    }
  }

  async function handleApproveOrder(orderId) {
    setProcessingOrderId(orderId);
    setBillingMsg(null);
    try {
      const res = await api.adminApproveOrder(orderId, 'Disetujui Admin via Panel QRIS');
      setBillingMsg({ type: 'success', text: res.message });
      await loadBillingPanel();
    } catch (err) {
      setBillingMsg({ type: 'error', text: err.message });
    } finally {
      setProcessingOrderId(null);
    }
  }

  async function handleClearExpiredAdminOrders() {
    setBillingMsg(null);
    try {
      const res = await api.adminClearExpiredOrders();
      setBillingMsg({ type: 'success', text: res.message });
      await loadBillingPanel();
    } catch (err) {
      setBillingMsg({ type: 'error', text: err.message });
    }
  }

  function openRejectModal(ord) {
    setRejectReasonInput('Bukti transfer tidak sesuai / belum masuk.');
    setRejectModalOrder(ord);
  }

  async function confirmRejectOrder(e) {
    if (e) e.preventDefault();
    if (!rejectModalOrder) return;
    const targetId = rejectModalOrder.id;
    const note = rejectReasonInput.trim() || 'Bukti transfer tidak sesuai / belum masuk.';
    setProcessingOrderId(targetId);
    setBillingMsg(null);
    try {
      const res = await api.adminRejectOrder(targetId, note);
      setRejectModalOrder(null);
      setBillingMsg({ type: 'success', text: res.message });
      await loadBillingPanel();
    } catch (err) {
      setBillingMsg({ type: 'error', text: err.message });
    } finally {
      setProcessingOrderId(null);
    }
  }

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

  async function waitForServerReconnect() {
    setReconnecting(true);
    for (let attempt = 0; attempt < 15; attempt += 1) {
      await new Promise((r) => setTimeout(r, 2000));
      try {
        const health = await api.getHealth();
        if (health?.success) {
          await loadDeployInfo();
          setReconnecting(false);
          return;
        }
      } catch {
        // server masih restart, lanjut tunggu
      }
    }
    setReconnecting(false);
  }

  async function handleTriggerDeploy() {
    setDeploying(true);
    setDeployError(null);
    setDeployResult(null);
    try {
      const res = await api.triggerDeploy();
      setDeployResult(res);
      setDeploying(false);
      await waitForServerReconnect();
    } catch (err) {
      setDeployError(err.message || 'Gagal menjalankan Auto-Deploy.');
      setDeploying(false);
    }
  }

  async function handleCopyDeployUrl() {
    if (!deployInfo?.deployUrl) return;
    try {
      await navigator.clipboard.writeText(deployInfo.deployUrl);
      setCopiedUrl(true);
      setTimeout(() => setCopiedUrl(false), 2500);
    } catch {
      // fallback manual
    }
  }

  const s = secData?.security || {};
  const checks = [
    {
      label: 'Biometrik Wajah (Face ID)',
      ok: s.faceIdEnrolled,
      desc: s.faceIdEnrolled
        ? 'Aktif — wajib verifikasi wajah + lockout 3x/5m'
        : 'Belum didaftarkan — aktifkan di panel Face ID di atas',
    },
    {
      label: 'Koneksi Database MariaDB',
      ok: s.databaseConnected,
      desc: 'Penyimpanan terstruktur utf8mb4',
    },
    {
      label: 'Playwright Chromium Engine',
      ok: s.playwrightChromiumReady,
      desc: 'Untuk Deep Scan & Bot Bug Hunter v4',
    },
    {
      label: 'Proteksi SSRF Guard',
      ok: s.ssrfGuardActive,
      desc: 'Blokir localhost, IP privat & metadata cloud',
    },
    {
      label: 'Enkripsi Kredensial Bot',
      ok: true,
      desc: s.credentialEncryptionAlgorithm || 'AES-256-GCM',
    },
    {
      label: 'Redaksi Data Sensitif AI',
      ok: s.aiSensitiveRedactionActive,
      desc: 'Sensor password/token/cookie sebelum LLM',
    },
    {
      label: 'Registrasi Publik Diblokir',
      ok: s.publicRegistrationBlocked,
      desc: 'Hanya akun Admin pribadi yang dapat masuk',
    },
    {
      label: 'Helmet & API Rate Limiter',
      ok: s.helmetAndRateLimitActive,
      desc: 'Perlindungan brute-force & HTTP headers',
    },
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

  const passedChecks = checks.filter((c) => c.ok).length;
  const securityPct = Math.round((passedChecks / checks.length) * 100);
  const initials = (user?.name || 'AD')
    .split(' ')
    .map((w) => w[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  const maskedDeployUrl = deployInfo?.deployUrl
    ? deployInfo.deployUrl.replace(/(key=)[^&]+/i, '$1••••••••••')
    : 'https://bugscout.xie.my.id/api/mss-deploy?key=••••••••••';

  return (
    <div className="space-y-6">
      {/* Executive Admin Summary Banner */}
      <div className="glass-panel p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-5">
        <div className="flex items-center gap-4 min-w-0">
          <div className="h-14 w-14 rounded-2xl bg-gradient-to-br from-cyan-400 via-sky-500 to-emerald-400 flex items-center justify-center text-lg font-black text-slate-950 shadow-lg shadow-cyan-500/25 shrink-0">
            {initials}
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-xl sm:text-2xl font-extrabold text-white truncate">
                {user?.name || 'Admin BugScoutWeb'}
              </h1>
              <span className="px-2.5 py-0.5 rounded-full text-[11px] font-mono font-bold bg-cyan-500/15 text-cyan-300 border border-cyan-500/35">
                @{user?.username || 'admin'}
              </span>
            </div>
            <p className="text-xs text-slate-400 truncate mt-0.5">{user?.email}</p>
            <div className="flex flex-wrap items-center gap-2 mt-2">
              <span
                className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${
                  user?.face_enrolled
                    ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35'
                    : 'bg-amber-500/15 text-amber-300 border-amber-500/35'
                }`}
              >
                <ScanFace className="h-3 w-3" />
                {user?.face_enrolled ? 'Face ID Aktif' : 'Face ID Belum Aktif'}
              </span>
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-slate-900 text-slate-200 border border-slate-700">
                <ShieldCheck className="h-3 w-3 text-emerald-400" />
                Keamanan: {loadingSec ? '...' : `${passedChecks}/${checks.length} (${securityPct}%)`}
              </span>
              {deployInfo?.version?.tag && (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-mono font-bold bg-indigo-500/15 text-indigo-200 border border-indigo-500/35">
                  <Sparkles className="h-3 w-3 text-cyan-300" />
                  {deployInfo.version.tag}
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Clean 4-Tab Switcher */}
        <div className="flex flex-wrap items-center gap-2 bg-slate-950/80 p-1.5 rounded-2xl border border-slate-800/90 self-start lg:self-center">
          {[
            { id: 'profile', label: 'Profil & Password', icon: UserCog },
            { id: 'security', label: 'Keamanan & Face ID', icon: ShieldCheck },
            {
              id: 'billing',
              label: `QRIS & Pembayaran${
                billingPanel?.orders?.filter((o) => o.status === 'waiting_verification').length
                  ? ` (${billingPanel.orders.filter((o) => o.status === 'waiting_verification').length})`
                  : ''
              }`,
              icon: QrCode,
            },
            { id: 'deploy', label: 'Deploy & Update', icon: Rocket },
          ].map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => selectTab(id)}
              className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold transition ${
                activeTab === id
                  ? 'bg-gradient-to-r from-cyan-500/25 to-emerald-500/20 text-cyan-200 border border-cyan-400/45 shadow-sm'
                  : 'text-slate-400 hover:text-white border border-transparent'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* ================================================================= */}
      {/* TAB 1: PROFIL & PASSWORD                                          */}
      {/* ================================================================= */}
      {activeTab === 'profile' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <form onSubmit={handleSaveProfile} className="glass-panel p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-800/80 pb-3">
              <div>
                <h2 className="text-base font-bold text-white flex items-center gap-2">
                  <UserCog className="h-4 w-4 text-cyan-400" />
                  Informasi Profil Admin
                </h2>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  Ubah nama, username login, email, dan integrasi Telegram alert.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  Nama Lengkap
                </label>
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

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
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
            <div className="flex items-center justify-between border-b border-slate-800/80 pb-3">
              <div>
                <h2 className="text-base font-bold text-white flex items-center gap-2">
                  <KeyRound className="h-4 w-4 text-amber-400" />
                  Ganti Password Admin
                </h2>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  Dienkripsi bcrypt &amp; tercatat otomatis di Audit Log keamanan.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowPwdFields((v) => !v)}
                className="p-2 rounded-lg text-slate-400 hover:text-cyan-300 hover:bg-slate-800/70 transition"
                title={showPwdFields ? 'Sembunyikan password' : 'Tampilkan password'}
              >
                {showPwdFields ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Password Lama
              </label>
              <input
                type={showPwdFields ? 'text' : 'password'}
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
                type={showPwdFields ? 'text' : 'password'}
                required
                minLength={8}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="Masukkan password baru yang kuat"
                className="input-field"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Konfirmasi Password Baru
              </label>
              <input
                type={showPwdFields ? 'text' : 'password'}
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
      )}

      {/* ================================================================= */}
      {/* TAB 2: KEAMANAN & FACE ID                                         */}
      {/* ================================================================= */}
      {activeTab === 'security' && (
        <div className="space-y-6">
          {/* Face ID Panel */}
          <div className="glass-panel p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-white flex items-center gap-2">
                  <ScanFace className="h-5 w-5 text-cyan-400" />
                  Biometrik Wajah (Face ID Admin)
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  Vektor wajah 128-dimensi dienkripsi <strong>AES-256-GCM</strong>. Maksimal 3x
                  percobaan gagal sebelum dikunci otomatis selama 5 menit.
                </p>
              </div>
              <div className="flex items-center gap-2.5 shrink-0">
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
                    : 'Daftarkan Wajah'}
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
                  actionLabel={
                    user?.face_enrolled ? 'Simpan Pembaruan Wajah' : 'Daftarkan Wajah Admin'
                  }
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
                <button
                  type="submit"
                  disabled={faceBusy}
                  className="btn-danger text-xs py-2 shrink-0"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Hapus Data Wajah
                </button>
              </form>
            )}
          </div>

          {/* Postur Keamanan Sistem BugScoutWeb */}
          <div className="glass-panel p-6 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-white flex items-center gap-2">
                  <ShieldCheck className="h-5 w-5 text-emerald-400" />
                  Postur Keamanan Aplikasi BugScoutWeb
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  Status real-time lapisan keamanan server, enkripsi, dan scanner engine.
                </p>
              </div>
              <div className="flex items-center gap-2 flex-wrap">
                {secData?.security?.aiProvider && (
                  <span className="text-[11px] font-mono px-2.5 py-1 rounded-lg bg-slate-950 border border-slate-800 text-cyan-300">
                    AI: {secData.security.aiProvider}
                  </span>
                )}
                <button
                  type="button"
                  onClick={loadSecurityStatus}
                  className="btn-secondary text-xs py-1.5 px-3"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${loadingSec ? 'animate-spin' : ''}`} />
                  Refresh
                </button>
              </div>
            </div>

            {/* Readiness Progress Bar */}
            <div className="rounded-xl bg-slate-950/75 border border-slate-800 p-4 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-200">
                  Kesiapan Proteksi Sistem ({passedChecks} dari {checks.length} lapisan aktif)
                </span>
                <span className="font-mono font-bold text-emerald-300">{securityPct}%</span>
              </div>
              <div className="h-2 w-full rounded-full bg-slate-800 overflow-hidden">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-cyan-400 to-emerald-400 transition-all duration-500"
                  style={{ width: `${securityPct}%` }}
                />
              </div>
            </div>

            {loadingSec ? (
              <div className="text-xs text-slate-400">Memeriksa status keamanan sistem...</div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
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
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-white">{c.label}</div>
                      <div className="text-[11px] text-slate-400 mt-0.5">{c.desc}</div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Aktivitas Keamanan Akun Terakhir */}
          <div className="glass-panel p-6 space-y-3">
            <h2 className="text-base font-bold text-white flex items-center gap-2">
              <Activity className="h-4 w-4 text-cyan-400" />
              Aktivitas Login &amp; Keamanan Terakhir
            </h2>
            <div className="divide-y divide-slate-800/70 text-xs">
              {(secData?.recentSecurityEvents || []).length === 0 ? (
                <div className="py-3 text-slate-400">Belum ada log aktivitas keamanan.</div>
              ) : (
                secData.recentSecurityEvents.map((ev) => (
                  <div
                    key={ev.id}
                    className="py-2.5 flex flex-wrap items-center justify-between gap-2"
                  >
                    <span className="font-mono text-cyan-300 font-semibold">{ev.action}</span>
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
      )}

      {/* ================================================================= */}
      {/* TAB 3: QRIS, GOOGLE LOGIN & VERIFIKASI PEMBAYARAN USER            */}
      {/* ================================================================= */}
      {activeTab === 'billing' && (
        <div className="space-y-6">
          {billingMsg && (
            <div
              className={`rounded-xl px-4 py-3 text-xs border ${
                billingMsg.type === 'success'
                  ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-200'
                  : 'bg-rose-500/15 border-rose-500/40 text-rose-200'
              }`}
            >
              {billingMsg.text}
            </div>
          )}

          {/* Kartu Info Tautan Portal Login Terpisah */}
          <div className="glass-panel p-5 border-cyan-500/30 bg-cyan-500/5 space-y-3">
            <div className="text-sm font-bold text-white flex items-center gap-2">
              <KeyRound className="h-4 w-4 text-cyan-400" />
              Tautan Login Terpisah (Member Google vs Admin Face ID)
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
              <div className="rounded-xl bg-slate-950/90 border border-slate-800 p-3 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-[11px] font-bold text-emerald-300">Link Login Member (Google)</div>
                  <div className="font-mono text-slate-200 truncate">{window.location.origin}/</div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(`${window.location.origin}/`);
                    setBillingMsg({ type: 'success', text: 'Link Login Member (/) disalin.' });
                  }}
                  className="btn-secondary py-1.5 px-2.5 text-[11px] shrink-0"
                >
                  <Copy className="h-3.5 w-3.5" /> Salin
                </button>
              </div>
              <div className="rounded-xl bg-slate-950/90 border border-cyan-500/30 p-3 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-[11px] font-bold text-cyan-300">Link Khusus Login Admin (Face ID)</div>
                  <div className="font-mono text-slate-200 truncate">{window.location.origin}/admin-login</div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(`${window.location.origin}/admin-login`);
                    setBillingMsg({ type: 'success', text: 'Link Login Admin (/admin-login) disalin.' });
                  }}
                  className="btn-secondary py-1.5 px-2.5 text-[11px] shrink-0"
                >
                  <Copy className="h-3.5 w-3.5" /> Salin
                </button>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Pengaturan QRIS & Google Client ID */}
            <form onSubmit={handleSaveBillingSettings} className="lg:col-span-5 glass-panel p-6 space-y-4">
              <div className="flex items-center gap-2 text-base font-bold text-white">
                <QrCode className="h-5 w-5 text-cyan-400" />
                Pengaturan QRIS &amp; Login Google
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                  Upload Gambar QRIS Bapak (PNG / JPG)
                </label>
                <label className="flex items-center justify-center gap-2 rounded-xl border border-dashed border-slate-700 hover:border-cyan-400 bg-slate-950/70 px-4 py-3 text-xs text-slate-300 cursor-pointer transition">
                  <Upload className="h-4 w-4 text-cyan-400" />
                  <span>{qrisImageInput ? 'Ganti Gambar QRIS' : 'Pilih Gambar QRIS dari Perangkat'}</span>
                  <input type="file" accept="image/*" className="hidden" onChange={handleUploadQrisFile} />
                </label>
                {qrisImageInput && (
                  <div className="mt-3 space-y-2">
                    <div className="p-3 rounded-xl bg-white inline-block">
                      <img src={qrisImageInput} alt="QRIS Barcode Preview" className="h-44 w-44 object-contain rounded" />
                    </div>
                    {billingPanel?.settings?.dynamicQrisSupported && (
                      <div className="text-[11px] font-bold text-emerald-300">
                        ✓ QRIS Dinamis Aktif: nominal harga otomatis terisi saat pembeli scan barcode!
                      </div>
                    )}
                  </div>
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                  Nama Merchant QRIS
                </label>
                <input
                  type="text"
                  value={merchantNameInput}
                  onChange={(e) => setMerchantNameInput(e.target.value)}
                  className="input-field py-2.5 text-xs"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                  Instruksi Pembayaran User
                </label>
                <textarea
                  rows={2}
                  value={qrisInstructionsInput}
                  onChange={(e) => setQrisInstructionsInput(e.target.value)}
                  className="input-field py-2 text-xs"
                />
              </div>

              <div>
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <label className="block text-xs font-semibold text-slate-300">
                    Google OAuth Client ID (untuk tombol Masuk Google Member)
                  </label>
                  <button
                    type="button"
                    onClick={() => setShowGoogleGuide((v) => !v)}
                    className="text-[11px] font-bold text-cyan-300 hover:underline"
                  >
                    {showGoogleGuide ? 'Tutup Panduan' : 'Cara Ambil Client ID?'}
                  </button>
                </div>
                <input
                  type="text"
                  value={googleClientIdInput}
                  onChange={(e) => setGoogleClientIdInput(e.target.value)}
                  placeholder="xxxxxx.apps.googleusercontent.com"
                  className="input-field py-2.5 text-xs font-mono"
                />
                {showGoogleGuide && (
                  <div className="mt-2 rounded-xl bg-slate-950/90 border border-cyan-500/30 p-3 text-[11px] text-slate-300 space-y-1.5 leading-relaxed">
                    <div className="font-bold text-cyan-300">
                      Panduan 5 Langkah Google Cloud Console (100% Gratis):
                    </div>
                    <ol className="list-decimal list-inside space-y-1">
                      <li>
                        Buka <span className="font-mono text-cyan-200">console.cloud.google.com</span>{' '}
                        dan login dengan Gmail bapak, lalu buat Project baru (mis. <strong>BugScoutWeb</strong>).
                      </li>
                      <li>
                        Masuk menu <strong>APIs &amp; Services → OAuth consent screen</strong> → pilih{' '}
                        <strong>External</strong> → isi App name &amp; email → <strong>Save</strong>.
                      </li>
                      <li>
                        Masuk <strong>Credentials → + CREATE CREDENTIALS → OAuth client ID</strong>.
                      </li>
                      <li>
                        Application type pilih <strong>Web application</strong>. Pada{' '}
                        <strong>Authorized JavaScript origins</strong> klik + ADD URI dan isi persis:{' '}
                        <code className="text-emerald-300">{window.location.origin}</code>
                      </li>
                      <li>
                        Klik <strong>Create</strong> → salin <strong>Client ID</strong> (akhiran{' '}
                        <code>.apps.googleusercontent.com</code>) lalu tempel di kolom di atas &amp; klik Simpan!
                      </li>
                    </ol>
                  </div>
                )}
              </div>

              {/* Mode Verifikasi QRIS (AI Assist Hijau vs AI Auto-ACC) */}
              <div className="pt-2 border-t border-slate-800 space-y-2.5">
                <label className="block text-xs font-semibold text-slate-200">
                  Mode Verifikasi Bukti Transfer QRIS
                </label>
                <div className="grid grid-cols-1 gap-2">
                  <label
                    className={`flex items-start gap-2.5 rounded-xl border p-3 cursor-pointer transition text-xs ${
                      verificationModeInput === 'ai_assist'
                        ? 'bg-emerald-500/12 border-emerald-400/50 text-emerald-100'
                        : 'bg-slate-950/70 border-slate-800 text-slate-400'
                    }`}
                  >
                    <input
                      type="radio"
                      name="verificationMode"
                      value="ai_assist"
                      checked={verificationModeInput === 'ai_assist'}
                      onChange={() => setVerificationModeInput('ai_assist')}
                      className="mt-0.5"
                    />
                    <div>
                      <div className="font-bold text-white">
                        🟢 AI Scan + Tombol Hijau Admin ACC (Disarankan)
                      </div>
                      <div className="text-[11px] text-slate-300 mt-0.5">
                        AI scan tanggal, jam pasca-order, nominal &amp; anti-struk bekas. Jika valid
                        muncul tombol <strong>HIJAU</strong> untuk bapak cek ulang lalu klik ceklis ACC.
                      </div>
                    </div>
                  </label>

                  <label
                    className={`flex items-start gap-2.5 rounded-xl border p-3 cursor-pointer transition text-xs ${
                      verificationModeInput === 'ai_auto'
                        ? 'bg-cyan-500/15 border-cyan-400/55 text-cyan-100'
                        : 'bg-slate-950/70 border-slate-800 text-slate-400'
                    }`}
                  >
                    <input
                      type="radio"
                      name="verificationMode"
                      value="ai_auto"
                      checked={verificationModeInput === 'ai_auto'}
                      onChange={() => setVerificationModeInput('ai_auto')}
                      className="mt-0.5"
                    />
                    <div>
                      <div className="font-bold text-white">
                        ⚡ Mode AI Otomatis Penuh (Auto-ACC)
                      </div>
                      <div className="text-[11px] text-slate-300 mt-0.5">
                        Jika AI memastikan 100% cocok (nominal persis + tanggal hari ini + jam lewat
                        order + anti-duplikat), kuota Member <strong>langsung aktif otomatis</strong>!
                      </div>
                    </div>
                  </label>
                </div>
              </div>

              {/* Format Barcode QRIS Checkout */}
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                  Format Barcode QRIS Checkout
                </label>
                <select
                  value={qrisFormatModeInput}
                  onChange={(e) => setQrisFormatModeInput(e.target.value)}
                  className="input-field py-2.5 text-xs"
                >
                  <option value="dynamic_010212">
                    QRIS Dinamis (010212 + Nominal Otomatis)
                  </option>
                  <option value="static_with_amount">
                    QRIS Statis + Nominal (010211 + Tag 54)
                  </option>
                  <option value="static_clean_barcode">
                    Barcode QRIS Asli Murni (100% Terbaca Semua Bank — Ketik Nominal Manual)
                  </option>
                </select>
                <p className="text-[11px] text-slate-400 mt-1">
                  Jika aplikasi e-wallet/bank menolak QRIS Dinamis pada merchant DANA Bisnis atau nominal Rp 1, ganti ke <strong>QRIS Statis + Nominal</strong> atau <strong>Barcode QRIS Asli Murni</strong>.
                </p>
              </div>

              {/* Gemini API Key opsional untuk AI Vision */}
              <div>
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <label className="block text-xs font-semibold text-slate-300">
                    Gemini API Key (AI Scanner Struk QRIS)
                  </label>
                  <span
                    className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                      billingPanel?.settings?.hasAiVisionKey
                        ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/35'
                        : 'bg-amber-500/20 text-amber-200 border border-amber-500/35'
                    }`}
                  >
                    {billingPanel?.settings?.hasAiVisionKey
                      ? `✓ Aktif (${billingPanel.settings.aiKeySource})`
                      : 'Belum Diatur'}
                  </span>
                </div>
                <input
                  type="password"
                  value={geminiApiKeyInput}
                  onChange={(e) => setGeminiApiKeyInput(e.target.value)}
                  placeholder={
                    billingPanel?.settings?.hasAiVisionKey
                      ? 'Biarkan kosong jika tetap memakai key aktif saat ini'
                      : 'AQ... atau AIzaSy... (gratis dari aistudio.google.com)'
                  }
                  className="input-field py-2.5 text-xs font-mono"
                />
              </div>

              {/* Atur Harga Paket & Diskon Marketing */}
              {Object.keys(planPricingInput).length > 0 && (
                <div className="pt-3 border-t border-slate-800 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-xs font-bold text-cyan-300">
                      Atur Harga Paket &amp; Diskon Promo (Marketing)
                    </label>
                    <span className="text-[10px] text-slate-400">Bisa dinaikkan kapan saja</span>
                  </div>
                  <div className="space-y-2.5">
                    {Object.entries(planPricingInput).map(([pid, cfg]) => {
                      const disc =
                        Number(cfg.originalPrice) > Number(cfg.price)
                          ? Math.round(((cfg.originalPrice - cfg.price) / cfg.originalPrice) * 100)
                          : 0;
                      return (
                        <div
                          key={pid}
                          className="rounded-xl bg-slate-950/80 border border-slate-800 p-3 space-y-2"
                        >
                          <div className="flex items-center justify-between gap-2 text-xs font-bold text-white">
                            <span>{cfg.name}</span>
                            {disc > 0 && (
                              <span className="px-2 py-0.5 rounded-full text-[10px] bg-rose-500/20 text-rose-300 border border-rose-500/40">
                                Diskon -{disc}%
                              </span>
                            )}
                          </div>
                          <div className="grid grid-cols-3 gap-2 text-[11px]">
                            <div>
                              <span className="block text-slate-400 mb-1">Harga Jual (Rp)</span>
                              <input
                                type="text"
                                inputMode="numeric"
                                required
                                value={cfg.price ? Number(cfg.price).toLocaleString('id-ID') : ''}
                                onChange={(e) => {
                                  const digits = e.target.value.replace(/[^\d]/g, '');
                                  setPlanPricingInput((prev) => ({
                                    ...prev,
                                    [pid]: { ...prev[pid], price: digits ? Number(digits) : 0 },
                                  }));
                                }}
                                placeholder="Min. 1"
                                className="input-field py-1.5 px-2 text-xs font-mono"
                              />
                            </div>
                            <div>
                              <span className="block text-slate-400 mb-1">Harga Coret (Rp)</span>
                              <input
                                type="text"
                                inputMode="numeric"
                                value={cfg.originalPrice ? Number(cfg.originalPrice).toLocaleString('id-ID') : ''}
                                onChange={(e) => {
                                  const digits = e.target.value.replace(/[^\d]/g, '');
                                  setPlanPricingInput((prev) => ({
                                    ...prev,
                                    [pid]: { ...prev[pid], originalPrice: digits ? Number(digits) : 0 },
                                  }));
                                }}
                                placeholder="0 = nonaktif"
                                className="input-field py-1.5 px-2 text-xs font-mono"
                              />
                            </div>
                            <div>
                              <span className="block text-slate-400 mb-1">Label Promo</span>
                              <input
                                type="text"
                                value={cfg.promoLabel}
                                onChange={(e) =>
                                  setPlanPricingInput((prev) => ({
                                    ...prev,
                                    [pid]: { ...prev[pid], promoLabel: e.target.value },
                                  }))
                                }
                                placeholder="Promo 50%"
                                className="input-field py-1.5 px-2 text-xs"
                              />
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              <button type="submit" disabled={savingBillingSettings} className="btn-primary w-full py-2.5 text-xs">
                <Save className="h-4 w-4" />
                {savingBillingSettings ? 'Menyimpan...' : 'Simpan Pengaturan QRIS, AI & Google'}
              </button>

              {billingMsg && (
                <div
                  className={`rounded-xl px-3.5 py-2.5 text-xs border flex items-center gap-2 ${
                    billingMsg.type === 'success'
                      ? 'bg-emerald-500/15 border-emerald-500/45 text-emerald-200'
                      : 'bg-rose-500/15 border-rose-500/45 text-rose-200'
                  }`}
                >
                  {billingMsg.type === 'success' ? (
                    <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
                  ) : (
                    <AlertTriangle className="h-4 w-4 text-rose-400 shrink-0" />
                  )}
                  <span>{billingMsg.text}</span>
                </div>
              )}
            </form>

            {/* Daftar Order Masuk & ACC 1-Klik */}
            <div className="lg:col-span-7 glass-panel p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-base font-bold text-white flex items-center gap-2">
                  <CreditCard className="h-5 w-5 text-emerald-400" />
                  Antrean Verifikasi &amp; Riwayat Bayar ({billingPanel?.orders?.length || 0})
                </h3>
                <div className="flex items-center gap-2">
                  {(billingPanel?.orders || []).some((o) => o.status === 'expired') && (
                    <button
                      type="button"
                      onClick={handleClearExpiredAdminOrders}
                      className="btn-secondary text-xs py-1.5 px-2.5 text-rose-300"
                    >
                      <Trash2 className="h-3.5 w-3.5" /> Bersihkan Expired
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={loadBillingPanel}
                    className="btn-secondary text-xs py-1.5 px-3"
                  >
                    <RefreshCw className="h-3.5 w-3.5" /> Refresh
                  </button>
                </div>
              </div>

              {(billingPanel?.orders || []).length > 0 && (
                <div className="flex flex-wrap gap-1.5 text-[11px]">
                  {[
                    { id: 'all', label: `Semua (${billingPanel.orders.length})` },
                    {
                      id: 'actionable',
                      label: `Perlu Cek (${
                        billingPanel.orders.filter(
                          (o) => o.status === 'waiting_verification' || o.status === 'pending'
                        ).length
                      })`,
                    },
                    {
                      id: 'paid',
                      label: `Lunas (${billingPanel.orders.filter((o) => o.status === 'paid').length})`,
                    },
                    {
                      id: 'expired',
                      label: `Expired/Tolak (${
                        billingPanel.orders.filter(
                          (o) => o.status === 'expired' || o.status === 'rejected'
                        ).length
                      })`,
                    },
                  ].map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setAdminOrderFilter(tab.id)}
                      className={`px-2.5 py-1 rounded-lg border transition font-semibold ${
                        adminOrderFilter === tab.id
                          ? 'bg-cyan-500/20 border-cyan-400/60 text-cyan-200'
                          : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-white'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
              )}

              {!(billingPanel?.orders || []).length ? (
                <div className="py-8 text-center text-xs text-slate-400">
                  Belum ada pesanan paket dari Member.
                </div>
              ) : (
                <div className="space-y-3 max-h-[580px] overflow-y-auto pr-1">
                  {billingPanel.orders
                    .filter((ord) => {
                      if (adminOrderFilter === 'actionable') {
                        return ord.status === 'waiting_verification' || ord.status === 'pending';
                      }
                      if (adminOrderFilter === 'paid') return ord.status === 'paid';
                      if (adminOrderFilter === 'expired') {
                        return ord.status === 'expired' || ord.status === 'rejected';
                      }
                      return true;
                    })
                    .map((ord) => {
                    let aiChecks = [];
                    try {
                      const parsedDetails = ord.ai_details_json ? JSON.parse(ord.ai_details_json) : null;
                      aiChecks = Array.isArray(parsedDetails?.checks) ? parsedDetails.checks : [];
                    } catch {
                      aiChecks = [];
                    }
                    const isAiPass = ord.ai_verdict === 'pass';
                    const isAiReject = ord.ai_verdict === 'reject';

                    return (
                      <div
                        key={ord.id}
                        className={`rounded-xl border p-4 space-y-3 ${
                          ord.status === 'waiting_verification' && isAiPass
                            ? 'bg-emerald-950/25 border-emerald-400/60 shadow-lg shadow-emerald-950/30'
                            : ord.status === 'waiting_verification' && isAiReject
                            ? 'bg-rose-950/25 border-rose-500/55'
                            : ord.status === 'waiting_verification'
                            ? 'bg-amber-950/25 border-amber-500/45'
                            : 'bg-slate-950/80 border-slate-800'
                        }`}
                      >
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div>
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="font-mono text-xs font-bold text-cyan-300">
                                {ord.order_code}
                              </span>
                              <span className="text-sm font-bold text-white">{ord.plan_name}</span>
                              <span
                                className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                                  ord.status === 'paid'
                                    ? 'bg-emerald-500/20 text-emerald-300'
                                    : ord.status === 'waiting_verification'
                                    ? 'bg-amber-500/20 text-amber-200'
                                    : ord.status === 'rejected'
                                    ? 'bg-rose-500/20 text-rose-300'
                                    : 'bg-slate-800 text-slate-300'
                                }`}
                              >
                                {ord.status}
                              </span>
                              {ord.ai_verdict && (
                                <span
                                  className={`px-2.5 py-0.5 rounded-full text-[10px] font-extrabold uppercase border ${
                                    isAiPass
                                      ? 'bg-emerald-500/25 text-emerald-200 border-emerald-400/60'
                                      : isAiReject
                                      ? 'bg-rose-500/25 text-rose-200 border-rose-400/60'
                                      : 'bg-amber-500/20 text-amber-200 border-amber-400/50'
                                  }`}
                                >
                                  {isAiPass
                                    ? `✓ AI LOLOS (${ord.ai_score ?? 100}%)`
                                    : isAiReject
                                    ? `✕ AI TOLAK (${ord.ai_score ?? 0}%)`
                                    : `⚠ CEK MANUAL (${ord.ai_score ?? 0}%)`}
                                </span>
                              )}
                            </div>
                            <div className="text-xs text-slate-300 mt-1 flex flex-wrap items-center gap-2">
                              {ord.user_code && (
                                <span className="px-1.5 py-0.5 rounded bg-indigo-500/20 border border-indigo-400/40 font-mono text-[10px] font-bold text-indigo-200">
                                  NP: {ord.user_code}
                                </span>
                              )}
                              <span>
                                Member: <strong>{ord.user_name}</strong> ({ord.user_email})
                              </span>
                            </div>
                            <div className="text-xs text-cyan-300 font-mono font-bold mt-0.5">
                              Nominal: Rp {Number(ord.total_amount).toLocaleString('id-ID')}
                              {Number(ord.unique_code || 0) > 0
                                ? ` (Kode Unik +${ord.unique_code})`
                                : ''}
                            </div>
                            <div className="flex flex-wrap items-center gap-1.5 mt-1.5 text-[10px] font-mono">
                              <span className="px-2 py-0.5 rounded bg-slate-900 border border-slate-700 text-slate-300">
                                🕒 Buat QRIS:{' '}
                                {ord.created_at
                                  ? `${new Date(ord.created_at).toLocaleString('id-ID', {
                                      timeZone: 'Asia/Jakarta',
                                      day: '2-digit',
                                      month: 'short',
                                      hour: '2-digit',
                                      minute: '2-digit',
                                      second: '2-digit',
                                    })} WIB`
                                  : '-'}
                              </span>
                              {ord.proof_submitted_at && (
                                <span className="px-2 py-0.5 rounded bg-cyan-500/15 border border-cyan-500/40 text-cyan-200">
                                  📤 Submit Bukti:{' '}
                                  {new Date(ord.proof_submitted_at).toLocaleString('id-ID', {
                                    timeZone: 'Asia/Jakarta',
                                    day: '2-digit',
                                    month: 'short',
                                    hour: '2-digit',
                                    minute: '2-digit',
                                    second: '2-digit',
                                  })}{' '}
                                  WIB
                                </span>
                              )}
                              {ord.paid_at && (
                                <span className="px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/40 text-emerald-200">
                                  ✅ Lunas/ACC:{' '}
                                  {new Date(ord.paid_at).toLocaleString('id-ID', {
                                    timeZone: 'Asia/Jakarta',
                                    day: '2-digit',
                                    month: 'short',
                                    hour: '2-digit',
                                    minute: '2-digit',
                                    second: '2-digit',
                                  })}{' '}
                                  WIB
                                </span>
                              )}
                            </div>
                            {ord.payer_note && (
                              <div className="text-[11px] text-slate-400 mt-0.5">
                                Catatan pengirim: {ord.payer_note}
                              </div>
                            )}
                          </div>

                          {(ord.status === 'waiting_verification' || ord.status === 'pending') && (
                            <div className="flex items-center gap-2 flex-wrap shrink-0">
                              {ord.proof_image_data && (
                                <button
                                  type="button"
                                  disabled={processingOrderId === ord.id}
                                  onClick={() => handleAiReverifyOrder(ord.id)}
                                  className="btn-secondary text-xs py-1.5 px-2.5"
                                  title="Scan ulang bukti dengan AI Vision"
                                >
                                  <Sparkles className="h-3.5 w-3.5 text-cyan-300" />
                                  Scan AI
                                </button>
                              )}
                              <button
                                type="button"
                                disabled={processingOrderId === ord.id}
                                onClick={() => handleApproveOrder(ord.id)}
                                className={
                                  isAiPass
                                    ? 'inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-extrabold text-xs py-2 px-3.5 shadow-lg shadow-emerald-500/30 transition'
                                    : 'btn-primary text-xs py-1.5 px-3'
                                }
                              >
                                <CheckCircle2 className="h-4 w-4" />
                                {isAiPass ? 'Valid AI — Ceklis & ACC' : 'ACC & Aktifkan'}
                              </button>
                              <button
                                type="button"
                                disabled={processingOrderId === ord.id}
                                onClick={() => openRejectModal(ord)}
                                className="btn-danger text-xs py-1.5 px-3"
                              >
                                <XCircle className="h-3.5 w-3.5" />
                                Tolak
                              </button>
                            </div>
                          )}
                        </div>

                        {/* Ringkasan Hasil Pemeriksaan AI */}
                        {ord.ai_summary && (
                          <div
                            className={`rounded-lg border p-2.5 text-[11px] space-y-1.5 ${
                              isAiPass
                                ? 'bg-emerald-500/10 border-emerald-500/35 text-emerald-100'
                                : isAiReject
                                ? 'bg-rose-500/10 border-rose-500/35 text-rose-100'
                                : 'bg-amber-500/10 border-amber-500/35 text-amber-100'
                            }`}
                          >
                            <div className="font-semibold">{ord.ai_summary}</div>
                            {aiChecks.length > 0 && (
                              <div className="flex flex-wrap gap-1.5 pt-0.5">
                                {aiChecks.map((ck, cIdx) => (
                                  <span
                                    key={cIdx}
                                    title={ck.info}
                                    className={`px-2 py-0.5 rounded-md font-mono text-[10px] border ${
                                      ck.ok
                                        ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-200'
                                        : 'bg-rose-500/15 border-rose-500/40 text-rose-200'
                                    }`}
                                  >
                                    {ck.ok ? '✓' : '✕'} {ck.label}: {ck.info}
                                  </span>
                                ))}
                              </div>
                            )}
                          </div>
                        )}

                        {ord.proof_image_data && (
                          <div>
                            <div className="flex items-center justify-between gap-2 mb-1.5">
                              <span className="text-[10px] font-bold uppercase text-slate-400">
                                Bukti Pembayaran QRIS (Klik untuk perbesar):
                              </span>
                              <button
                                type="button"
                                onClick={() => setProofModalOrder(ord)}
                                className="inline-flex items-center gap-1 text-[11px] font-bold text-cyan-300 hover:text-cyan-200 underline"
                              >
                                <Eye className="h-3.5 w-3.5" /> Perbesar Gambar
                              </button>
                            </div>
                            <button
                              type="button"
                              onClick={() => setProofModalOrder(ord)}
                              className="group relative block rounded-lg overflow-hidden border border-slate-700 hover:border-cyan-400 transition focus:outline-none"
                              title="Klik untuk memperbesar gambar bukti transfer"
                            >
                              <img
                                src={ord.proof_image_data}
                                alt={`Bukti ${ord.order_code}`}
                                className="max-h-52 object-contain bg-white"
                              />
                              <span className="absolute inset-0 bg-slate-950/0 group-hover:bg-slate-950/40 flex items-center justify-center opacity-0 group-hover:opacity-100 transition text-xs font-bold text-white">
                                🔍 Klik Perbesar
                              </span>
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* TAB 4: DEPLOY & UPDATE SERVER MSS                                 */}
      {/* ================================================================= */}
      {activeTab === 'deploy' && (
        <div className="space-y-6">
          {/* Hero 1-Click Deploy Card */}
          <div className="relative rounded-2xl p-[1px] bg-gradient-to-br from-cyan-500/50 via-indigo-500/35 to-emerald-500/50 shadow-xl">
            <div className="rounded-2xl bg-slate-900/95 p-6 space-y-5">
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div className="space-y-1.5">
                  <div className="inline-flex items-center gap-2 text-xs font-bold text-cyan-300">
                    <Rocket className="h-4 w-4" />
                    MSS 1-KLIK AUTO-DEPLOY CENTER
                  </div>
                  <h2 className="text-xl font-extrabold text-white">
                    Update BugScoutWeb Langsung dari GitHub
                  </h2>
                  <p className="text-xs text-slate-400 max-w-2xl">
                    Menjalankan otomatis: <strong>[1/3] Git Pull (origin/main)</strong> →{' '}
                    <strong>[2/3] Rebuild React Frontend (Vite)</strong> →{' '}
                    <strong>[3/3] Restart Container Docker</strong> tanpa perlu buka terminal SSH.
                  </p>
                </div>

                <div className="flex items-center gap-2.5 shrink-0">
                  <button
                    type="button"
                    disabled={deploying || reconnecting}
                    onClick={handleTriggerDeploy}
                    className="inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-cyan-400 to-emerald-400 hover:from-cyan-300 hover:to-emerald-300 text-slate-950 font-extrabold px-5 py-3 text-sm transition shadow-lg shadow-cyan-500/25 disabled:opacity-50"
                  >
                    {deploying ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        Sedang Deploy (±30 dtk)...
                      </>
                    ) : reconnecting ? (
                      <>
                        <RefreshCw className="h-4 w-4 animate-spin" />
                        Menunggu Restart Server...
                      </>
                    ) : (
                      <>
                        <Rocket className="h-4 w-4" />
                        Jalankan Auto-Deploy Sekarang
                      </>
                    )}
                  </button>
                </div>
              </div>

              {/* Live Server & Git Status Grid */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 pt-1">
                <div className="rounded-xl bg-slate-950/80 border border-slate-800 p-3.5">
                  <div className="text-[10px] uppercase tracking-wider text-slate-500 flex items-center gap-1">
                    <Sparkles className="h-3 w-3 text-cyan-400" /> Versi Aktif
                  </div>
                  <div className="text-base font-extrabold text-cyan-300 mt-1">
                    {loadingDeploy ? '...' : deployInfo?.version?.tag || 'v4.1.0'}
                  </div>
                  <div className="text-[11px] text-slate-400 truncate">
                    {deployInfo?.version?.codename || 'Latest'}
                  </div>
                </div>

                <div className="rounded-xl bg-slate-950/80 border border-slate-800 p-3.5">
                  <div className="text-[10px] uppercase tracking-wider text-slate-500 flex items-center gap-1">
                    <GitBranch className="h-3 w-3 text-emerald-400" /> Branch &amp; Commit
                  </div>
                  <div className="text-base font-mono font-bold text-white mt-1">
                    {deployInfo?.git?.branch || 'main'}{' '}
                    <span className="text-emerald-300 text-xs">
                      #{deployInfo?.git?.commit || 'live'}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-400 truncate" title={deployInfo?.git?.lastCommitMessage}>
                    {deployInfo?.git?.lastCommitMessage || '-'}
                  </div>
                </div>

                <div className="rounded-xl bg-slate-950/80 border border-slate-800 p-3.5">
                  <div className="text-[10px] uppercase tracking-wider text-slate-500 flex items-center gap-1">
                    <Server className="h-3 w-3 text-indigo-400" /> Runtime Server
                  </div>
                  <div className="text-base font-mono font-bold text-white mt-1">
                    Node {deployInfo?.git?.nodeVersion || '-'}
                  </div>
                  <div className="text-[11px] text-slate-400">
                    Container: bugscoutweb (Port 5001)
                  </div>
                </div>

                <div className="rounded-xl bg-slate-950/80 border border-slate-800 p-3.5">
                  <div className="text-[10px] uppercase tracking-wider text-slate-500 flex items-center gap-1">
                    <Clock className="h-3 w-3 text-amber-400" /> Uptime Container
                  </div>
                  <div className="text-base font-mono font-bold text-amber-300 mt-1">
                    {formatUptime(deployInfo?.git?.uptimeSeconds)}
                  </div>
                  <div className="text-[11px] text-emerald-400">Status: Online 🟢</div>
                </div>
              </div>

              {/* Live Deploy Terminal Output */}
              {(deploying || reconnecting || deployResult || deployError) && (
                <div className="rounded-xl bg-slate-950 border border-slate-800 overflow-hidden">
                  <div className="px-4 py-2.5 bg-slate-900/90 border-b border-slate-800 flex items-center justify-between gap-2">
                    <span className="text-xs font-mono font-bold text-cyan-300 flex items-center gap-2">
                      <Terminal className="h-3.5 w-3.5" />
                      Log Proses Auto-Deploy Server MSS
                    </span>
                    {deployResult?.success && !reconnecting && (
                      <button
                        type="button"
                        onClick={() => window.location.reload()}
                        className="text-[11px] font-bold text-emerald-300 hover:underline inline-flex items-center gap-1"
                      >
                        <RefreshCw className="h-3 w-3" /> Muat Ulang Browser
                      </button>
                    )}
                  </div>
                  <div className="p-4 text-xs font-mono space-y-2 max-h-80 overflow-y-auto whitespace-pre-wrap break-words">
                    {deploying && (
                      <div className="text-cyan-300 flex items-center gap-2">
                        <Loader2 className="h-4 w-4 animate-spin" />
                        Menjalankan Git Pull origin/main &amp; Rebuild React Vite... harap tunggu ±25–35 detik.
                      </div>
                    )}
                    {deployError && (
                      <div className="text-rose-300">❌ Error Deploy: {deployError}</div>
                    )}
                    {deployResult && (
                      <>
                        <div className={deployResult.success ? 'text-emerald-300 font-bold' : 'text-rose-300 font-bold'}>
                          {deployResult.success
                            ? `✅ UPDATE ${deployResult.tag || ''} SUKSES (${deployResult.time})`
                            : `❌ DEPLOY GAGAL pada tahap ${deployResult.failedStep}`}
                        </div>
                        <div className="text-sky-300">
                          {`[1/3] GIT PULL:\n${deployResult.logs?.git || 'OK'}\n\n[2/3] REBUILD REACT FRONTEND:\n${deployResult.logs?.build || 'OK'}\n\n[3/3] RESTART CONTAINER:\n${deployResult.logs?.restart || 'OK'}`}
                        </div>
                      </>
                    )}
                    {reconnecting && (
                      <div className="text-amber-300 pt-2 flex items-center gap-2">
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        Container sedang restart otomatis... mengecek /api/health sampai online kembali.
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Link Auto-Deploy 1-Klik untuk Bookmark HP / Browser */}
          <div className="glass-panel p-6 space-y-3.5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-white">
                  Link Auto-Deploy 1-Klik (Bookmark Browser / HP)
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  Bisa dibuka kapan saja dari HP atau laptop untuk memicu update otomatis dengan
                  halaman status Dark-Neon.
                </p>
              </div>
              <span className="text-[11px] font-mono text-emerald-300 bg-emerald-500/10 border border-emerald-500/30 px-2.5 py-1 rounded-lg self-start">
                Rate Limit: 5 req/menit
              </span>
            </div>

            <div className="flex flex-col md:flex-row items-stretch md:items-center gap-2.5">
              <div className="flex-1 rounded-xl bg-slate-950 border border-slate-800 px-3.5 py-2.5 font-mono text-xs text-cyan-300 truncate">
                {revealDeployUrl ? deployInfo?.deployUrl || maskedDeployUrl : maskedDeployUrl}
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setRevealDeployUrl((v) => !v)}
                  className="btn-secondary text-xs py-2.5 px-3"
                  title={revealDeployUrl ? 'Sembunyikan key' : 'Tampilkan key'}
                >
                  {revealDeployUrl ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                </button>
                <button
                  type="button"
                  onClick={handleCopyDeployUrl}
                  className="btn-secondary text-xs py-2.5 px-3.5"
                >
                  {copiedUrl ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-emerald-400" /> Tersalin
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" /> Salin Link
                    </>
                  )}
                </button>
                {deployInfo?.deployUrl && (
                  <a
                    href={deployInfo.deployUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="btn-primary text-xs py-2.5 px-3.5"
                  >
                    <ExternalLink className="h-3.5 w-3.5" /> Buka
                  </a>
                )}
              </div>
            </div>
          </div>

          {/* Riwayat Deploy & Changelog */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="glass-panel p-6 space-y-3">
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <Activity className="h-4 w-4 text-cyan-400" />
                Riwayat Auto-Deploy Terakhir
              </h3>
              <div className="divide-y divide-slate-800/70 text-xs">
                {(deployInfo?.recentDeploys || []).length === 0 ? (
                  <div className="py-4 text-slate-400">
                    Belum ada riwayat deploy tercatat. Klik tombol{' '}
                    <strong>Jalankan Auto-Deploy Sekarang</strong> untuk mencoba.
                  </div>
                ) : (
                  deployInfo.recentDeploys.map((item) => {
                    const ok = item.action === 'MSS_AUTO_DEPLOY';
                    return (
                      <div key={item.id} className="py-2.5 flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          {ok ? (
                            <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
                          ) : (
                            <AlertTriangle className="h-4 w-4 text-rose-400 shrink-0" />
                          )}
                          <div className="min-w-0">
                            <div className="font-semibold text-white truncate">
                              {ok ? 'Deploy Sukses' : 'Deploy Gagal'}{' '}
                              {item.details?.version ? (
                                <span className="font-mono text-cyan-300">
                                  v{item.details.version}
                                </span>
                              ) : null}
                            </div>
                            <div className="text-[11px] font-mono text-slate-500">
                              {item.details?.source === 'admin_panel_ui'
                                ? 'Via Panel Admin'
                                : 'Via Link 1-Klik'}{' '}
                              • {item.ip_address || '-'}
                            </div>
                          </div>
                        </div>
                        <span className="text-[11px] text-slate-400 shrink-0">
                          {new Date(item.created_at).toLocaleString('id-ID')}
                        </span>
                      </div>
                    );
                  })
                )}
              </div>
            </div>

            <div className="glass-panel p-6 space-y-3">
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <GitCommit className="h-4 w-4 text-emerald-400" />
                Catatan Versi &amp; Upgrade Terbaru
              </h3>
              <div className="space-y-2.5 max-h-72 overflow-y-auto pr-1">
                {(deployInfo?.version?.changelog || []).slice(0, 4).map((rel, idx) => (
                  <div
                    key={rel.version}
                    className={`rounded-xl border p-3 space-y-1.5 ${
                      idx === 0
                        ? 'bg-cyan-500/10 border-cyan-500/35'
                        : 'bg-slate-950/70 border-slate-800'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-white">
                        <span className="font-mono text-cyan-300 mr-1.5">v{rel.version}</span>
                        {rel.codename}
                      </span>
                      <span className="text-[10px] font-mono text-slate-500">{rel.date}</span>
                    </div>
                    <ul className="space-y-1 text-[11px] text-slate-300">
                      {(rel.highlights || []).map((h, i) => (
                        <li key={i} className="leading-relaxed">
                          • {h}
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL MODERN TOLAK PEMBAYARAN (PENGGANTI BROWSER PROMPT) */}
      {rejectModalOrder && (
        <div
          onClick={() => processingOrderId !== rejectModalOrder.id && setRejectModalOrder(null)}
          className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-md flex items-center justify-center p-4"
        >
          <form
            onClick={(e) => e.stopPropagation()}
            onSubmit={confirmRejectOrder}
            className="glass-panel w-full max-w-md border-rose-500/40 shadow-2xl p-6 space-y-4"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="text-[11px] font-mono font-bold text-rose-300">
                  TOLAK TAGIHAN #{rejectModalOrder.order_code}
                </div>
                <h3 className="text-base font-extrabold text-white mt-0.5">
                  Konfirmasi Penolakan Pembayaran
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  {rejectModalOrder.user_name} • Rp{' '}
                  {Number(rejectModalOrder.total_amount || 0).toLocaleString('id-ID')}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setRejectModalOrder(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
              >
                <XCircle className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-2">
              <div className="text-[11px] font-semibold text-slate-300">
                Pilih Alasan Cepat:
              </div>
              <div className="flex flex-wrap gap-1.5">
                {[
                  'Dana belum masuk ke mutasi QRIS.',
                  'Nominal transfer tidak sesuai tagihan.',
                  'Bukti transfer tidak jelas / buram.',
                  'Struk transaksi lama / tidak valid.',
                ].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setRejectReasonInput(preset)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] border transition ${
                      rejectReasonInput === preset
                        ? 'bg-rose-500/25 border-rose-400/60 text-rose-100 font-semibold'
                        : 'bg-slate-900 border-slate-700 text-slate-300 hover:border-rose-400/40'
                    }`}
                  >
                    {preset}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                Alasan Penolakan (ditampilkan ke pembeli)
              </label>
              <textarea
                rows={3}
                value={rejectReasonInput}
                onChange={(e) => setRejectReasonInput(e.target.value)}
                placeholder="Tulis alasan penolakan..."
                className="input-field py-2 px-3 text-xs"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={processingOrderId === rejectModalOrder.id}
                onClick={() => setRejectModalOrder(null)}
                className="btn-secondary text-xs py-2 px-4"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={processingOrderId === rejectModalOrder.id}
                className="btn-danger text-xs py-2 px-4"
              >
                <XCircle className="h-3.5 w-3.5" />
                {processingOrderId === rejectModalOrder.id ? 'Menolak...' : 'Konfirmasi Tolak'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MODAL LIGHTBOX PERBESAR GAMBAR BUKTI QRIS */}
      {proofModalOrder && (
        <div
          onClick={() => setProofModalOrder(null)}
          className="fixed inset-0 z-50 bg-slate-950/90 backdrop-blur-md flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="glass-panel w-full max-w-2xl max-h-[92vh] flex flex-col border-cyan-500/40 shadow-2xl overflow-hidden"
          >
            <div className="px-5 py-3.5 border-b border-slate-800 flex items-center justify-between gap-3 bg-slate-900/95">
              <div className="min-w-0">
                <div className="text-xs font-mono font-bold text-cyan-300">
                  BUKTI PEMBAYARAN #{proofModalOrder.order_code}
                </div>
                <div className="text-xs text-slate-300 truncate mt-0.5">
                  {proofModalOrder.user_name} ({proofModalOrder.user_email}) • Rp{' '}
                  {Number(proofModalOrder.total_amount || 0).toLocaleString('id-ID')}
                </div>
                <div className="flex flex-wrap items-center gap-2 mt-1 text-[10px] font-mono">
                  <span className="text-slate-300">
                    🕒 Buat QRIS:{' '}
                    {proofModalOrder.created_at
                      ? `${new Date(proofModalOrder.created_at).toLocaleString('id-ID', {
                          timeZone: 'Asia/Jakarta',
                          day: '2-digit',
                          month: 'short',
                          hour: '2-digit',
                          minute: '2-digit',
                          second: '2-digit',
                        })} WIB`
                      : '-'}
                  </span>
                  {proofModalOrder.proof_submitted_at && (
                    <span className="text-cyan-300">
                      • 📤 Submit Bukti:{' '}
                      {new Date(proofModalOrder.proof_submitted_at).toLocaleString('id-ID', {
                        timeZone: 'Asia/Jakarta',
                        day: '2-digit',
                        month: 'short',
                        hour: '2-digit',
                        minute: '2-digit',
                        second: '2-digit',
                      })}{' '}
                      WIB
                    </span>
                  )}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setProofModalOrder(null)}
                className="btn-secondary text-xs py-1.5 px-3 shrink-0"
              >
                <XCircle className="h-3.5 w-3.5" /> Tutup
              </button>
            </div>
            <div className="p-4 overflow-y-auto flex items-center justify-center bg-slate-950/80">
              <img
                src={proofModalOrder.proof_image_data}
                alt={`Bukti Full ${proofModalOrder.order_code}`}
                className="max-w-full max-h-[75vh] object-contain rounded-xl border border-slate-700 bg-white shadow-xl"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
