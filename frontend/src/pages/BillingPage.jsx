import React, { useEffect, useRef, useState } from 'react';
import {
  CreditCard,
  QrCode,
  CheckCircle2,
  Clock,
  XCircle,
  Upload,
  Copy,
  Check,
  Sparkles,
  ShieldCheck,
  Crosshair,
  FileCode2,
  Loader2,
  AlertTriangle,
  Trash2,
  MessageSquare,
} from 'lucide-react';
import { api } from '../services/api.js';
import { useAuth } from '../context/AuthContext.jsx';

function formatRupiah(amount) {
  return `Rp ${Number(amount || 0).toLocaleString('id-ID')}`;
}

async function compressProofImage(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const maxDim = 1080;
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
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL('image/jpeg', 0.8));
      };
      img.onerror = () => reject(new Error('File gambar tidak valid.'));
      img.src = reader.result;
    };
    reader.onerror = () => reject(new Error('Gagal membaca file bukti transfer.'));
    reader.readAsDataURL(file);
  });
}

export default function BillingPage() {
  const { refreshProfile } = useAuth();
  const checkoutRef = useRef(null);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [activeOrder, setActiveOrder] = useState(null);
  const [countdownSec, setCountdownSec] = useState(0);
  const [creatingPlan, setCreatingPlan] = useState(null);
  const [proofDataUrl, setProofDataUrl] = useState('');
  const [payerNote, setPayerNote] = useState('');
  const [submittingProof, setSubmittingProof] = useState(false);
  const [copiedNominal, setCopiedNominal] = useState(false);
  const [msg, setMsg] = useState(null);
  const [err, setErr] = useState(null);

  function scrollToCheckoutTop() {
    setTimeout(() => {
      if (checkoutRef.current) {
        checkoutRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' });
      } else {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    }, 60);
  }

  async function loadBilling() {
    setLoading(true);
    try {
      const res = await api.getBillingOverview();
      setData(res);
      await refreshProfile().catch(() => {});
    } catch (e) {
      setErr(e.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadBilling();
  }, []);

  // Countdown batas bayar 5 menit pada tagihan aktif
  useEffect(() => {
    if (!activeOrder) {
      setCountdownSec(0);
      return;
    }
    const createdMs = activeOrder.created_at ? new Date(activeOrder.created_at).getTime() : Date.now();
    const expiresMs = activeOrder.expires_at
      ? Math.min(new Date(activeOrder.expires_at).getTime(), createdMs + 5 * 60 * 1000)
      : createdMs + 5 * 60 * 1000;

    const tick = () => {
      const sec = Math.max(0, Math.ceil((expiresMs - Date.now()) / 1000));
      setCountdownSec(sec);
      if (sec <= 0) {
        setActiveOrder(null);
        setErr('Batas waktu pembayaran QRIS (5 menit) telah habis. Pilih paket lagi untuk membuat tagihan baru.');
        loadBilling();
      }
    };
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [activeOrder?.id]);

  function openCheckoutOrder(ord) {
    setErr(null);
    setMsg(null);
    setProofDataUrl('');
    setPayerNote('');
    setActiveOrder(ord);
    scrollToCheckoutTop();
  }

  async function handleSelectPlan(planId) {
    setCreatingPlan(planId);
    setErr(null);
    setMsg(null);
    try {
      const res = await api.createPaymentOrder(planId);
      setActiveOrder(res.order);
      setProofDataUrl('');
      setPayerNote('');
      scrollToCheckoutTop();
      await loadBilling();
    } catch (e) {
      setErr(e.message);
    } finally {
      setCreatingPlan(null);
    }
  }

  async function handleCancelOrder(orderId) {
    try {
      await api.cancelPaymentOrder(orderId);
      if (activeOrder?.id === orderId) setActiveOrder(null);
      await loadBilling();
    } catch (e) {
      setErr(e.message);
    }
  }

  async function handleClearExpired() {
    try {
      const res = await api.clearExpiredPaymentOrders();
      setMsg(res.message);
      await loadBilling();
    } catch (e) {
      setErr(e.message);
    }
  }

  async function handleFileChange(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    setErr(null);
    try {
      const compressed = await compressProofImage(file);
      setProofDataUrl(compressed);
    } catch (ex) {
      setErr(ex.message);
    }
  }

  async function handleSubmitProof(e) {
    e.preventDefault();
    if (!activeOrder) return;
    if (!proofDataUrl) {
      setErr('Silakan pilih & upload screenshot bukti bayar QRIS terlebih dahulu.');
      return;
    }
    setSubmittingProof(true);
    setErr(null);
    setMsg(null);
    try {
      const res = await api.confirmPaymentOrder(activeOrder.id, {
        proofImageData: proofDataUrl,
        payerNote,
      });
      setMsg(res.message);
      setActiveOrder(null);
      setProofDataUrl('');
      setPayerNote('');
      await loadBilling();
    } catch (ex) {
      setErr(ex.message);
    } finally {
      setSubmittingProof(false);
    }
  }

  if (loading && !data) {
    return (
      <div className="glass-panel p-10 text-center text-xs text-slate-400">
        Memuat paket &amp; status pembayaran QRIS...
      </div>
    );
  }

  const plans = data?.plans || [];
  const credits = data?.credits || {};
  const qris = data?.qris || {};
  const orders = data?.orders || [];
  const activePendingOrder = orders.find((o) => o.status === 'pending') || null;
  const waitingVerificationOrder = orders.find((o) => o.status === 'waiting_verification') || null;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-white flex items-center gap-2.5">
            <CreditCard className="h-7 w-7 text-cyan-400" />
            Paket Layanan &amp; Pembayaran QRIS
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            Pilih paket sekali pakai atau bulanan, scan QRIS sesuai nominal, dan pantau riwayat aktivasi akun Anda.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {credits.userCode && (
            <button
              type="button"
              onClick={() => {
                navigator.clipboard?.writeText(credits.userCode);
                setMsg(`Kode Pengguna (NP) ${credits.userCode} disalin! Sebutkan saat chat Admin.`);
              }}
              className="px-3.5 py-2 rounded-xl bg-indigo-500/15 border border-indigo-400/50 text-xs font-mono font-bold text-indigo-200 hover:bg-indigo-500/25 flex items-center gap-2 transition"
              title="Kode Pengguna (NP 5 Digit) Anda untuk konfirmasi pembayaran"
            >
              <span>NP Saya:</span>
              <span className="text-cyan-300 font-black tracking-wider">{credits.userCode}</span>
              <Copy className="h-3.5 w-3.5" />
            </button>
          )}
          <button
            type="button"
            onClick={() =>
              window.dispatchEvent(
                new CustomEvent('bugscout:open-chat', {
                  detail: {
                    orderCode: activePendingOrder?.order_code || waitingVerificationOrder?.order_code || orders[0]?.order_code || '',
                  },
                })
              )
            }
            className="btn-secondary text-xs py-2 px-3.5 border-cyan-500/40 text-cyan-200"
          >
            <MessageSquare className="h-3.5 w-3.5 text-cyan-400" />
            Chat Admin / Kirim Bukti
          </button>
        </div>
      </div>

      {/* Ringkasan Saldo Kuota User */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="glass-panel p-4 flex items-center gap-3.5 border-cyan-500/30">
          <div className="p-3 rounded-xl bg-cyan-500/15 text-cyan-300">
            <Crosshair className="h-5 w-5" />
          </div>
          <div>
            <div className="text-xs text-slate-400">Sisa Kuota Scan Website</div>
            <div className="text-2xl font-black text-white">{credits.scanCredits ?? 0}x</div>
          </div>
        </div>

        <div className="glass-panel p-4 flex items-center gap-3.5 border-emerald-500/30">
          <div className="p-3 rounded-xl bg-emerald-500/15 text-emerald-300">
            <FileCode2 className="h-5 w-5" />
          </div>
          <div>
            <div className="text-xs text-slate-400">Sisa Kuota Audit Kodingan</div>
            <div className="text-2xl font-black text-white">{credits.auditCredits ?? 0}x</div>
          </div>
        </div>

        <div className="glass-panel p-4 flex items-center gap-3.5 border-indigo-500/30">
          <div className="p-3 rounded-xl bg-indigo-500/15 text-indigo-300">
            <ShieldCheck className="h-5 w-5" />
          </div>
          <div>
            <div className="text-xs text-slate-400">Penanganan Celah &amp; PDF</div>
            <div className="text-sm font-extrabold text-white mt-0.5">
              {credits.defenseAccess ? (
                <span className="text-emerald-300">✓ Aktif Penuh</span>
              ) : (
                <span className="text-amber-300">Belum Dibuka (Perlu Komplit)</span>
              )}
            </div>
            {credits.planExpiresAt && (
              <div className="text-[10px] text-slate-400 font-mono mt-0.5">
                Aktif s/d {new Date(credits.planExpiresAt).toLocaleDateString('id-ID')}
              </div>
            )}
          </div>
        </div>
      </div>

      {msg && (
        <div className="rounded-xl bg-emerald-500/15 border border-emerald-500/40 px-4 py-3 text-xs text-emerald-200 flex items-center gap-2">
          <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
          <span>{msg}</span>
        </div>
      )}

      {err && (
        <div className="rounded-xl bg-rose-500/15 border border-rose-500/40 px-4 py-3 text-xs text-rose-200 flex items-center gap-2">
          <AlertTriangle className="h-4 w-4 text-rose-400 shrink-0" />
          <span>{err}</span>
        </div>
      )}

      {/* CHECKOUT QRIS AKTIF */}
      {activeOrder && (
        <div ref={checkoutRef} className="neon-frame scroll-mt-20">
          <div className="rounded-[1.2rem] bg-slate-900/95 p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="px-2 py-0.5 rounded bg-cyan-500/15 border border-cyan-500/40 text-xs font-mono font-bold text-cyan-200">
                    No. Reg: #{activeOrder.order_code}
                  </span>
                  {credits.userCode && (
                    <span className="px-2 py-0.5 rounded bg-indigo-500/15 border border-indigo-400/40 text-xs font-mono font-bold text-indigo-200">
                      NP: {credits.userCode}
                    </span>
                  )}
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-mono font-bold bg-amber-500/20 text-amber-200 border border-amber-400/45">
                    <Clock className="h-3 w-3 animate-pulse" />
                    Batas Bayar: {String(Math.floor(countdownSec / 60)).padStart(2, '0')}:
                    {String(countdownSec % 60).padStart(2, '0')}
                  </span>
                </div>
                <h2 className="text-lg font-extrabold text-white mt-1">
                  Pembayaran QRIS — {activeOrder.plan_name}
                </h2>
              </div>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => handleCancelOrder(activeOrder.id)}
                  className="text-xs text-rose-300 hover:text-rose-200 underline"
                >
                  Batalkan Tagihan
                </button>
                <button
                  type="button"
                  onClick={() => setActiveOrder(null)}
                  className="text-xs text-slate-400 hover:text-white underline"
                >
                  Tutup
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              {/* Kolom Kiri: Barcode QRIS Bersih (Nominal Otomatis) */}
              <div className="lg:col-span-5 rounded-2xl bg-white p-5 text-center space-y-3 text-slate-900 shadow-xl">
                <div className="flex items-center justify-center gap-2">
                  <span className="text-xs font-extrabold uppercase tracking-wider text-slate-800">
                    {qris.merchantName || 'BugScoutWeb Official'}
                  </span>
                </div>
                {activeOrder.qr_barcode_image || (qris.configured && qris.qrisImage) ? (
                  <div className="bg-white p-2 rounded-xl border border-slate-200 inline-block">
                    <img
                      src={activeOrder.qr_barcode_image || qris.qrisImage}
                      alt="Barcode QRIS BugScoutWeb"
                      className="w-56 h-56 sm:w-64 sm:h-64 object-contain mx-auto"
                    />
                  </div>
                ) : (
                  <div className="py-12 px-4 rounded-xl bg-slate-100 border border-dashed border-slate-300 text-xs text-slate-600 space-y-2">
                    <QrCode className="h-10 w-10 mx-auto text-slate-400" />
                    <div className="font-bold">Barcode QRIS belum diunggah Admin</div>
                    <p>Hubungi Admin untuk mengunggah QRIS di Pengaturan.</p>
                  </div>
                )}
                <div
                  className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-bold ${
                    activeOrder.is_dynamic_qris
                      ? 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                      : 'bg-slate-100 text-slate-700'
                  }`}
                >
                  {activeOrder.is_dynamic_qris
                    ? `✓ Nominal Otomatis ${formatRupiah(activeOrder.total_amount)}`
                    : `Scan dengan Aplikasi QRIS`}
                </div>
                <div className="text-[11px] font-mono text-slate-500">
                  DANA • GoPay • OVO • ShopeePay • BCA/BRI/Mandiri
                </div>
              </div>

              {/* Kolom Kanan: Total Nominal & Upload Bukti */}
              <div className="lg:col-span-7 space-y-4">
                <div className="rounded-2xl bg-slate-950 border border-cyan-500/35 p-4 space-y-2">
                  <div className="text-xs text-slate-400">
                    {activeOrder.is_dynamic_qris ? (
                      <>
                        <strong>Nominal sudah terkunci otomatis</strong> saat Anda scan barcode QRIS di samping:
                      </>
                    ) : (
                      <>Nominal Pembayaran Paket:</>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-2xl sm:text-3xl font-black text-cyan-300 font-mono">
                      {formatRupiah(activeOrder.total_amount)}
                    </div>
                    <button
                      type="button"
                      onClick={async () => {
                        await navigator.clipboard.writeText(String(activeOrder.total_amount));
                        setCopiedNominal(true);
                        setTimeout(() => setCopiedNominal(false), 2000);
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold bg-cyan-500/15 text-cyan-200 border border-cyan-500/35"
                    >
                      {copiedNominal ? (
                        <>
                          <Check className="h-3.5 w-3.5 text-emerald-300" /> Nominal Disalin
                        </>
                      ) : (
                        <>
                          <Copy className="h-3.5 w-3.5" /> Salin Nominal
                        </>
                      )}
                    </button>
                  </div>
                  <div className="text-[11px] text-slate-400">
                    {Number(activeOrder.unique_code || 0) > 0
                      ? `Harga Paket ${formatRupiah(activeOrder.base_amount)} + Kode Unik +${activeOrder.unique_code}`
                      : activeOrder.is_dynamic_qris
                      ? 'Tidak perlu ketik nominal manual di aplikasi e-wallet/m-banking — langsung klik Bayar!'
                      : `Harga persis sesuai paket (${formatRupiah(activeOrder.base_amount)})`}
                  </div>
                </div>

                <p className="text-xs text-slate-300 leading-relaxed">{qris.instructions}</p>

                <form onSubmit={handleSubmitProof} className="space-y-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                      Upload Screenshot Bukti Bayar QRIS <span className="text-rose-400">*</span>
                    </label>
                    <label className="flex items-center justify-center gap-2 rounded-xl border border-dashed border-slate-700 hover:border-cyan-400 bg-slate-950/70 px-4 py-3 text-xs text-slate-300 cursor-pointer transition">
                      <Upload className="h-4 w-4 text-cyan-400" />
                      <span>{proofDataUrl ? 'Ganti Gambar Bukti Bayar' : 'Pilih Foto / Screenshot Bukti Bayar'}</span>
                      <input type="file" accept="image/*" className="hidden" onChange={handleFileChange} />
                    </label>
                    {proofDataUrl && (
                      <img
                        src={proofDataUrl}
                        alt="Pratinjau Bukti"
                        className="mt-2 max-h-36 rounded-xl border border-slate-700"
                      />
                    )}
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                      Catatan / Nama Pengirim (Opsional)
                    </label>
                    <input
                      type="text"
                      value={payerNote}
                      onChange={(e) => setPayerNote(e.target.value)}
                      placeholder="Mis. Transfer via DANA a.n. Budi"
                      className="input-field py-2.5 text-xs"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={submittingProof || !proofDataUrl}
                    className="btn-primary w-full py-3 disabled:opacity-50"
                  >
                    {submittingProof ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" /> Mengirim Konfirmasi...
                      </>
                    ) : (
                      <>
                        <CheckCircle2 className="h-4 w-4" /> Kirim Bukti &amp; Konfirmasi Pembayaran
                      </>
                    )}
                  </button>
                </form>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 4 KARTU PAKET */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
        {plans.map((p) => {
          const isBest = p.id === 'complete_single' || p.id === 'complete_monthly';
          return (
            <div
              key={p.id}
              className={`rounded-2xl border p-5 flex flex-col justify-between gap-4 transition ${
                p.id === 'complete_monthly'
                  ? 'bg-gradient-to-b from-cyan-950/50 to-slate-900 border-cyan-400/60 shadow-lg shadow-cyan-950/40'
                  : p.id === 'complete_single'
                  ? 'bg-gradient-to-b from-emerald-950/35 to-slate-900 border-emerald-400/50'
                  : 'bg-slate-900/80 border-slate-800'
              }`}
            >
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-[10px] font-extrabold uppercase tracking-wider border ${
                      isBest
                        ? 'bg-cyan-500/20 text-cyan-200 border-cyan-400/50'
                        : 'bg-slate-800 text-slate-300 border-slate-700'
                    }`}
                  >
                    {p.badge}
                  </span>
                  <span className="text-[10px] font-mono text-slate-400">
                    {p.billingType === 'monthly' ? 'PER BULAN' : 'SEKALI PAKAI'}
                  </span>
                </div>

                <div>
                  <h3 className="text-base font-extrabold text-white">{p.name}</h3>
                  {p.originalPrice > p.price && (
                    <div className="flex items-center gap-2 mt-1.5">
                      <span className="text-xs text-slate-500 line-through font-mono">
                        {formatRupiah(p.originalPrice)}
                      </span>
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-rose-500/20 text-rose-300 border border-rose-500/40">
                        {p.promoLabel || `DISKON ${p.discountPercent}%`}
                      </span>
                    </div>
                  )}
                  <div className="text-2xl font-black text-cyan-300 mt-1">
                    {formatRupiah(p.price)}
                    {p.billingType === 'monthly' && (
                      <span className="text-xs font-normal text-slate-400"> / 30 hari</span>
                    )}
                  </div>
                </div>

                <p className="text-xs text-slate-400 leading-relaxed">{p.description}</p>

                <ul className="space-y-1.5 text-xs text-slate-200 pt-1">
                  {p.features.map((feat, i) => (
                    <li key={i} className="flex items-start gap-2">
                      <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400 shrink-0 mt-0.5" />
                      <span>{feat}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <button
                type="button"
                disabled={
                  creatingPlan === p.id ||
                  Boolean(waitingVerificationOrder) ||
                  Boolean(activePendingOrder && activePendingOrder.plan_id !== p.id)
                }
                onClick={() => {
                  if (activePendingOrder && activePendingOrder.plan_id === p.id) {
                    openCheckoutOrder(activePendingOrder);
                  } else {
                    handleSelectPlan(p.id);
                  }
                }}
                className={`${isBest ? 'btn-primary' : 'btn-secondary'} w-full py-2.5 text-xs disabled:opacity-50`}
              >
                {creatingPlan === p.id ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" /> Memproses Tagihan...
                  </>
                ) : waitingVerificationOrder ? (
                  <>
                    <Clock className="h-3.5 w-3.5" /> Tunggu Verifikasi #{waitingVerificationOrder.order_code}
                  </>
                ) : activePendingOrder ? (
                  activePendingOrder.plan_id === p.id ? (
                    <>
                      <QrCode className="h-3.5 w-3.5" /> Lanjutkan Bayar QRIS Ini
                    </>
                  ) : (
                    <>
                      <Clock className="h-3.5 w-3.5" /> Selesaikan / Batalkan Tagihan Aktif
                    </>
                  )
                ) : (
                  <>
                    <QrCode className="h-3.5 w-3.5" /> Pilih &amp; Bayar QRIS
                  </>
                )}
              </button>
            </div>
          );
        })}
      </div>

      {/* RIWAYAT PEMBAYARAN USER */}
      <div className="glass-panel p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-bold text-white flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-cyan-400" />
            Riwayat Pembelian &amp; Pembayaran Anda ({orders.length})
          </h2>
          {orders.some((o) => o.status === 'expired' || o.status === 'rejected') && (
            <button
              type="button"
              onClick={handleClearExpired}
              className="btn-secondary text-xs py-1.5 px-3 text-slate-300"
            >
              <Trash2 className="h-3.5 w-3.5 text-rose-300" />
              Bersihkan Kedaluwarsa
            </button>
          )}
        </div>

        {!orders.length ? (
          <div className="text-xs text-slate-400 py-4">
            Belum ada transaksi pembayaran. Pilih salah satu paket di atas untuk mulai menggunakan fitur scan &amp; audit.
          </div>
        ) : (
          <div className="space-y-2.5">
            {orders.map((ord) => {
              const stMap = {
                paid: { label: '✓ Lunas & Aktif', cls: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40', Icon: CheckCircle2 },
                waiting_verification: { label: 'Menunggu ACC Admin', cls: 'bg-amber-500/15 text-amber-200 border-amber-500/40', Icon: Clock },
                pending: { label: 'Belum Dibayar', cls: 'bg-cyan-500/15 text-cyan-200 border-cyan-500/40', Icon: QrCode },
                rejected: { label: 'Ditolak', cls: 'bg-rose-500/15 text-rose-300 border-rose-500/40', Icon: XCircle },
                expired: { label: 'Kedaluwarsa', cls: 'bg-slate-800 text-slate-400 border-slate-700', Icon: Clock },
              };
              const st = stMap[ord.status] || stMap.pending;
              const StIcon = st.Icon;

              return (
                <div
                  key={ord.id}
                  className="rounded-xl bg-slate-950/75 border border-slate-800 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-mono text-xs font-bold text-cyan-300">
                        {ord.order_code}
                      </span>
                      <span className="text-sm font-bold text-white">{ord.plan_name}</span>
                    </div>
                    <div className="text-xs text-slate-400">
                      Total: <strong className="text-slate-200">{formatRupiah(ord.total_amount)}</strong>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 text-[10px] font-mono text-slate-400">
                      <span>🕒 Buat QRIS: {new Date(ord.created_at).toLocaleString('id-ID', { timeZone: 'Asia/Jakarta' })} WIB</span>
                      {ord.proof_submitted_at && (
                        <span className="text-cyan-300">
                          • 📤 Submit Bukti: {new Date(ord.proof_submitted_at).toLocaleString('id-ID', { timeZone: 'Asia/Jakarta' })} WIB
                        </span>
                      )}
                      {ord.paid_at && (
                        <span className="text-emerald-300">
                          • ✅ Lunas: {new Date(ord.paid_at).toLocaleString('id-ID', { timeZone: 'Asia/Jakarta' })} WIB
                        </span>
                      )}
                    </div>
                    {ord.admin_note && (
                      <div className="text-[11px] text-slate-300">Catatan: {ord.admin_note}</div>
                    )}
                  </div>

                  <div className="flex items-center gap-2 shrink-0 flex-wrap">
                    <span className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-bold border ${st.cls}`}>
                      <StIcon className="h-3.5 w-3.5" />
                      {st.label}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        window.dispatchEvent(
                          new CustomEvent('bugscout:open-chat', {
                            detail: { orderCode: ord.order_code },
                          })
                        )
                      }
                      className="btn-secondary text-xs py-1.5 px-2.5 text-cyan-200"
                      title="Konfirmasi atau laporkan order ini ke Admin via Live Chat"
                    >
                      <MessageSquare className="h-3.5 w-3.5" /> Chat Admin
                    </button>
                    {ord.status === 'pending' && (
                      <>
                        <button
                          type="button"
                          onClick={() => openCheckoutOrder(ord)}
                          className="btn-primary text-xs py-1.5 px-3"
                        >
                          Bayar Sekarang
                        </button>
                        <button
                          type="button"
                          onClick={() => handleCancelOrder(ord.id)}
                          className="btn-secondary text-xs py-1.5 px-2.5 text-rose-300"
                        >
                          Batal
                        </button>
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
