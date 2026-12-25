import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  Download,
  MessageSquare,
  Sparkles,
  StopCircle,
  GitCompare,
  Cpu,
  Camera,
  Radar,
  CheckCircle2,
  Loader2,
  AlertTriangle,
  RefreshCw,
  Wand2,
  ShieldAlert,
  Search,
  BarChart3,
  MapPin,
  Flame,
  Wrench,
  FileCode2,
  ChevronDown,
  ShieldCheck,
  DoorOpen,
  ExternalLink,
  Lock,
  Copy,
  Check,
} from 'lucide-react';
import { api } from '../services/api.js';
import StatusBadge from '../components/common/StatusBadge.jsx';
import SecurityGauge from '../components/common/SecurityGauge.jsx';
import {
  DiffStatusBadge,
  OwaspBadge,
  SeverityBadge,
} from '../components/common/SeverityBadge.jsx';
import CodeSnippetBox from '../components/common/CodeSnippetBox.jsx';
import CategoryScoreChart from '../components/charts/CategoryScoreChart.jsx';
import FindingChatDrawer from '../components/scan/FindingChatDrawer.jsx';
import ScreenshotGallery from '../components/scan/ScreenshotGallery.jsx';
import AiFixPromptBox from '../components/scan/AiFixPromptBox.jsx';

function formatFriendlyScanFailure(rawMsg) {
  const msg = String(rawMsg || '').trim();
  if (!msg) {
    return 'Proses pemindaian dihentikan sebelum selesai. Anda dapat menjalankan scan ulang kapan saja.';
  }
  if (/is not defined|cannot access|cannot read properties|referenceerror|typeerror|syntaxerror/i.test(msg)) {
    return 'Terjadi gangguan internal pada modul pemindai versi sebelumnya. Sistem sudah diperbarui — silakan klik "Coba Scan Ulang".';
  }
  if (/enotfound|eai_again/i.test(msg)) {
    return 'Domain website tidak dapat ditemukan (DNS tidak merespons atau alamat domain salah).';
  }
  if (/econnrefused|econnreset/i.test(msg)) {
    return 'Server website tujuan menolak atau memutus koneksi (kemungkinan server mati atau diblokir firewall).';
  }
  if (/etimedout|timeout|aborted/i.test(msg)) {
    return 'Koneksi ke website tujuan terlalu lama (timeout). Silakan coba Scan Ulang beberapa saat lagi.';
  }
  return msg;
}

function LiveScanProgressCard({ scan, target, onCancel }) {
  const [elapsedSec, setElapsedSec] = useState(0);

  useEffect(() => {
    const rawStart = scan.started_at || scan.created_at;
    const parsedStart = rawStart ? new Date(rawStart).getTime() : Date.now();
    // Jika perbedaan waktu server > 5 menit di masa depan (skew timezone), mulai hitung dari waktu sekarang
    const startMs = parsedStart > Date.now() + 5000 ? Date.now() : parsedStart;

    const tick = () => {
      setElapsedSec(Math.max(0, Math.floor((Date.now() - startMs) / 1000)));
    };
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [scan.id, scan.started_at, scan.created_at]);

  const isDeep = scan.scan_mode === 'deep';
  const steps = [
    { label: 'Validasi SSRF & Koneksi Target', minPct: 10 },
    { label: 'Security Headers (CSP, HSTS, Permissions-Policy, COOP) & SSL/TLS', minPct: 24 },
    { label: 'Tech Stack, Cookie/CORS & Outdated JS (CVE)', minPct: 38 },
    { label: 'Exposed Paths, Laravel Log, Sitemap & API Key/Secret JS', minPct: 50 },
    ...(isDeep
      ? [
          {
            label: 'Bot Playwright v4: Uji Fitur, Bug Teks UI, Mobile 390px & Screenshot Bug',
            minPct: 62,
          },
        ]
      : []),
    { label: 'Pemetaan OWASP Top 10, Skor A–F & Ringkasan AI', minPct: 90 },
  ];

  // Gunakan progress REAL dari backend (MariaDB) jika tersedia
  const realPct = Number(scan.progress_percent || 0);
  const progressPct =
    realPct > 0
      ? Math.min(99, realPct)
      : scan.status === 'queued'
      ? 5
      : Math.min(85, 12 + elapsedSec * (isDeep ? 2 : 6));

  const activeIdx = steps.reduce((acc, s, i) => (progressPct >= s.minPct ? i : acc), 0);
  const currentMessage =
    scan.progress_message || steps[activeIdx]?.label || 'Memindai target...';

  const etaLabel = isDeep
    ? 'Estimasi ±25–75 detik (Deep Scan 9 Modul + Bot Bug Hunter v4 Desktop & Mobile)'
    : 'Estimasi ±6–18 detik (Quick Scan Pro v4 — 9 Modul Keamanan)';

  const mins = String(Math.floor(elapsedSec / 60)).padStart(2, '0');
  const secs = String(elapsedSec % 60).padStart(2, '0');

  return (
    <div className="neon-frame">
      <div className="rounded-[1.2rem] bg-slate-900/95 p-6 sm:p-8 space-y-6">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="relative h-14 w-14 rounded-2xl bg-cyan-500/15 border border-cyan-400/40 flex items-center justify-center shrink-0">
              <Radar
                className="h-7 w-7 text-cyan-400 animate-spin"
                style={{ animationDuration: '3s' }}
              />
              <span className="absolute -top-1 -right-1 h-3.5 w-3.5 rounded-full bg-emerald-400 animate-ping" />
              <span className="absolute -top-1 -right-1 h-3.5 w-3.5 rounded-full bg-emerald-400" />
            </div>
            <div>
              <div className="text-xs font-semibold uppercase tracking-wider text-cyan-400">
                {scan.status === 'queued'
                  ? 'Menyiapkan Antrean Scan...'
                  : 'Pemindaian Sedang Diproses (Live)'}
              </div>
              <h2 className="text-lg sm:text-xl font-bold text-white mt-0.5">
                Mengaudit {target.normalized_host} ({isDeep ? 'Deep Scan + Bot' : 'Quick Scan'})
              </h2>
              <p className="text-xs text-emerald-300/90 mt-1 font-medium">{etaLabel}</p>
            </div>
          </div>

          <div className="flex items-center gap-3 self-start md:self-center">
            <div className="rounded-xl bg-slate-950 border border-slate-800 px-3.5 py-2 text-center">
              <div className="text-[10px] uppercase text-slate-500">Durasi</div>
              <div className="text-sm font-mono font-bold text-cyan-300">
                {mins}:{secs}
              </div>
            </div>
            <button type="button" onClick={onCancel} className="btn-danger text-xs">
              <StopCircle className="h-4 w-4" />
              Batalkan
            </button>
          </div>
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between gap-3 text-xs">
            <span className="text-slate-200 font-medium truncate">{currentMessage}</span>
            <span className="font-mono text-cyan-300 font-bold shrink-0">{progressPct}%</span>
          </div>
          <div className="h-2.5 w-full rounded-full bg-slate-950 border border-slate-800 overflow-hidden">
            <div
              className="h-full rounded-full bg-gradient-to-r from-cyan-400 via-sky-400 to-emerald-400 transition-all duration-500"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>

        {elapsedSec >= 90 && (
          <div className="rounded-xl bg-amber-500/10 border border-amber-500/35 px-4 py-2.5 text-xs text-amber-200">
            Pemindaian berjalan lebih dari 1,5 menit — kemungkinan server website target sedang
            lambat merespons. Sistem memiliki batas waktu otomatis, atau Anda bisa klik{' '}
            <strong>Batalkan</strong> lalu coba <strong>Quick Scan</strong>.
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
          {steps.map((step, idx) => {
            const isDone = idx < activeIdx;
            const isActive = idx === activeIdx;
            return (
              <div
                key={step.label}
                className={`flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-xs border transition ${
                  isActive
                    ? 'bg-cyan-500/10 border-cyan-500/40 text-cyan-100'
                    : isDone
                    ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-200'
                    : 'bg-slate-950/60 border-slate-800/80 text-slate-500'
                }`}
              >
                {isDone ? (
                  <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
                ) : isActive ? (
                  <Loader2 className="h-4 w-4 text-cyan-400 animate-spin shrink-0" />
                ) : (
                  <span className="h-4 w-4 rounded-full border border-slate-700 shrink-0" />
                )}
                <span className="truncate">{step.label}</span>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

export default function ScanDetailPage() {
  const { scanId } = useParams();
  const navigate = useNavigate();
  const [detail, setDetail] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [activeTab, setActiveTab] = useState('findings');
  const [severityFilter, setSeverityFilter] = useState('all');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [diffFilter, setDiffFilter] = useState('all');
  const [searchTerm, setSearchTerm] = useState('');
  const [activeChatFinding, setActiveChatFinding] = useState(null);
  const [copiedDoorPrompt, setCopiedDoorPrompt] = useState(null);
  const [expandedDoorPrompt, setExpandedDoorPrompt] = useState(null);
  const [downloadingPdf, setDownloadingPdf] = useState(false);
  const [showPdfMenu, setShowPdfMenu] = useState(false);
  const [promptScope, setPromptScope] = useState('unfixed'); // 'unfixed' | 'new' | 'all'
  const [rescanning, setRescanning] = useState(false);

  async function fetchDetail() {
    try {
      const res = await api.getScanDetail(scanId);
      setDetail(res);
      setError(null);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    setLoading(true);
    fetchDetail();
  }, [scanId]);

  useEffect(() => {
    if (!detail?.scan || !['queued', 'running'].includes(detail.scan.status)) return;
    const timer = setInterval(fetchDetail, 2000);
    return () => clearInterval(timer);
  }, [detail?.scan?.status, scanId]);

  async function handleCancel() {
    await api.cancelScan(scanId);
    await fetchDetail();
  }

  async function handleRescan() {
    if (!detail?.target?.id) return;
    setRescanning(true);
    try {
      const res = await api.createScan({
        targetId: detail.target.id,
        scanMode: detail.scan.scan_mode || 'quick',
        useAuthBot: Boolean(detail.scan.use_auth_bot),
      });
      navigate(`/scans/${res.scan.id}`);
    } finally {
      setRescanning(false);
    }
  }

  async function handleDownloadPdf(scope = 'unfixed') {
    setShowPdfMenu(false);
    setDownloadingPdf(true);
    try {
      await api.downloadScanPdf(scanId, scope, {
        scanMode: detail?.scan?.scan_mode,
        useAuthBot: Boolean(detail?.scan?.use_auth_bot),
        host: detail?.target?.normalized_host,
        date: detail?.scan?.finished_at || detail?.scan?.created_at,
      });
    } finally {
      setDownloadingPdf(false);
    }
  }

  if (loading) {
    return (
      <div className="glass-panel p-8 flex items-center gap-3 text-sm text-slate-300">
        <Loader2 className="h-5 w-5 text-cyan-400 animate-spin" />
        Memuat detail pemindaian...
      </div>
    );
  }
  if (error || !detail) {
    return (
      <div className="rounded-xl bg-rose-500/15 border border-rose-500/40 p-4 text-sm text-rose-300">
        {error || 'Data scan tidak ditemukan.'}
      </div>
    );
  }

  const {
    scan,
    target,
    findings = [],
    aiReport,
    aiFixPrompt,
    aiFixPrompts,
    screenshots = [],
    comparison,
  } = detail;
  const isInProgress = ['queued', 'running'].includes(scan.status);
  const isFailedOrCancelled = ['failed', 'cancelled'].includes(scan.status);

  const unfixedCount = findings.filter((f) => f.status !== 'resolved').length;
  const newOnlyCount = findings.filter((f) => f.status === 'new').length;
  const existingOnlyCount = findings.filter((f) => f.status === 'existing').length;
  const resolvedCount = findings.filter((f) => f.status === 'resolved').length;
  const accessAudit = Array.isArray(scan.access_audit) ? scan.access_audit : [];
  const openDoorsCount = accessAudit.filter((a) => a.status === 'vulnerable').length;
  const reviewDoorsCount = accessAudit.filter((a) => a.status === 'review').length;
  const safeDoorsCount = accessAudit.filter((a) => a.status === 'protected').length;

  const activePromptText =
    aiFixPrompts?.[promptScope] || aiFixPrompt || '';

  const sevCounts = {
    critical: findings.filter((f) => f.severity === 'critical' && f.status !== 'resolved').length,
    high: findings.filter((f) => f.severity === 'high' && f.status !== 'resolved').length,
    medium: findings.filter((f) => f.severity === 'medium' && f.status !== 'resolved').length,
    low: findings.filter((f) => f.severity === 'low' && f.status !== 'resolved').length,
  };

  const filteredFindings = findings.filter((f) => {
    if (severityFilter !== 'all' && f.severity !== severityFilter) return false;
    if (categoryFilter !== 'all' && f.category !== categoryFilter) return false;
    if (diffFilter === 'unfixed' && f.status === 'resolved') return false;
    if (!['all', 'unfixed'].includes(diffFilter) && f.status !== diffFilter) return false;
    if (searchTerm.trim()) {
      const q = searchTerm.toLowerCase();
      const hay = `${f.title} ${f.owasp_category} ${f.url_affected} ${f.category} ${f.where_error || ''} ${f.impact_detail || ''}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  function jumpToSeverity(sev) {
    setSeverityFilter(sev);
    setDiffFilter('unfixed');
    setActiveTab('findings');
  }

  function jumpToStatus(st) {
    setSeverityFilter('all');
    setDiffFilter(st);
    setActiveTab('findings');
  }

  return (
    <div className="space-y-6">
      {/* Top Bar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1">
          <Link
            to="/dashboard"
            className="inline-flex items-center gap-1.5 text-xs text-slate-400 hover:text-cyan-300 transition"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Kembali ke Dashboard
          </Link>
          <div className="flex items-center gap-3 flex-wrap">
            <h1 className="text-2xl sm:text-3xl font-extrabold text-white">
              {target.normalized_host}
            </h1>
            <StatusBadge status={scan.status} />
            <span className="text-xs font-mono px-2.5 py-0.5 rounded-lg bg-slate-800 border border-slate-700 text-slate-200 uppercase">
              {scan.use_auth_bot
                ? 'AUTH BOT + DEEP SCAN'
                : scan.scan_mode === 'deep'
                ? 'DEEP SCAN + BOT'
                : 'QUICK SCAN'}
            </span>
          </div>
          <p className="text-xs text-slate-400">
            Scan #{scan.id} • {target.domain_url} • Rate limit {scan.rate_limit_ms}ms
          </p>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          <Link to="/code-audit" className="btn-secondary text-xs">
            <FileCode2 className="h-4 w-4 text-cyan-400" />
            Audit Kodingan
          </Link>
          {!isInProgress && (
            <button
              type="button"
              onClick={handleRescan}
              disabled={rescanning}
              className="btn-secondary"
            >
              <RefreshCw className={`h-4 w-4 ${rescanning ? 'animate-spin' : ''}`} />
              Scan Ulang
            </button>
          )}
          <div className="relative">
            <button
              type="button"
              onClick={() => setShowPdfMenu((v) => !v)}
              disabled={downloadingPdf || isInProgress || isFailedOrCancelled}
              className="btn-primary"
            >
              <Download className="h-4 w-4" />
              {downloadingPdf ? 'Menyiapkan PDF...' : 'Download PDF + Prompt AI'}
              <ChevronDown className="h-4 w-4" />
            </button>

            {showPdfMenu && (
              <>
                <div
                  className="fixed inset-0 z-30"
                  onClick={() => setShowPdfMenu(false)}
                />
                <div className="absolute right-0 mt-2 w-80 rounded-2xl bg-slate-900 border border-cyan-500/35 shadow-2xl shadow-black/70 p-2 z-40 space-y-1">
                  <div className="px-3 py-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    Pilih Isi PDF &amp; Prompt AI
                  </div>
                  <button
                    type="button"
                    onClick={() => handleDownloadPdf('unfixed')}
                    className="w-full text-left px-3 py-2.5 rounded-xl hover:bg-cyan-500/15 transition flex items-start justify-between gap-2"
                  >
                    <div>
                      <div className="text-xs font-bold text-white">
                        Belum Diperbaiki (Baru + Masih Ada)
                      </div>
                      <div className="text-[11px] text-slate-400 mt-0.5">
                        Rekomendasi — fokus celah aktif saja
                      </div>
                    </div>
                    <span className="px-2 py-0.5 rounded-md text-[10px] font-mono font-bold bg-cyan-500/20 text-cyan-200 shrink-0">
                      {unfixedCount}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleDownloadPdf('new')}
                    className="w-full text-left px-3 py-2.5 rounded-xl hover:bg-rose-500/15 transition flex items-start justify-between gap-2"
                  >
                    <div>
                      <div className="text-xs font-bold text-white">Hanya Temuan Baru</div>
                      <div className="text-[11px] text-slate-400 mt-0.5">
                        Khusus celah yang baru muncul di scan ini
                      </div>
                    </div>
                    <span className="px-2 py-0.5 rounded-md text-[10px] font-mono font-bold bg-rose-500/20 text-rose-200 shrink-0">
                      {newOnlyCount}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleDownloadPdf('all')}
                    className="w-full text-left px-3 py-2.5 rounded-xl hover:bg-emerald-500/15 transition flex items-start justify-between gap-2"
                  >
                    <div>
                      <div className="text-xs font-bold text-white">
                        Semua Temuan (+ Sudah Diperbaiki)
                      </div>
                      <div className="text-[11px] text-slate-400 mt-0.5">
                        Laporan lengkap termasuk bukti perbaikan
                      </div>
                    </div>
                    <span className="px-2 py-0.5 rounded-md text-[10px] font-mono font-bold bg-emerald-500/20 text-emerald-200 shrink-0">
                      {findings.length}
                    </span>
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      </div>

      {/* KONDISI 1: SEDANG DIPROSES */}
      {isInProgress && (
        <LiveScanProgressCard scan={scan} target={target} onCancel={handleCancel} />
      )}

      {/* KONDISI 2: GAGAL / DIBATALKAN */}
      {isFailedOrCancelled && (
        <div className="glass-panel p-6 border-rose-500/40 bg-rose-500/5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <AlertTriangle className="h-5 w-5 text-rose-400 shrink-0 mt-0.5" />
            <div>
              <h2 className="text-base font-bold text-white">
                {scan.status === 'cancelled'
                  ? 'Pemindaian Dibatalkan'
                  : 'Pemindaian Gagal Diselesaikan'}
              </h2>
              <p className="text-xs text-slate-300 mt-1">
                {scan.status === 'cancelled'
                  ? 'Proses pemindaian dibatalkan oleh pengguna. Anda dapat menjalankan scan ulang kapan saja.'
                  : formatFriendlyScanFailure(scan.error_message)}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleRescan}
            disabled={rescanning}
            className="btn-primary shrink-0"
          >
            <RefreshCw className="h-4 w-4" />
            Coba Scan Ulang
          </button>
        </div>
      )}

      {/* KONDISI 3: SELESAI — EXECUTIVE REPORT */}
      {scan.status === 'completed' && (
        <>
          {/* Executive Summary Card with Radial Gauge + Clickable Risk Pills */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <div className="lg:col-span-4 glass-panel p-6 flex flex-col items-center justify-center">
              <SecurityGauge
                score={scan.security_score ?? 0}
                grade={scan.security_grade || '-'}
                size={156}
              />
            </div>

            <div className="lg:col-span-8 glass-panel p-6 flex flex-col justify-between gap-5">
              {/* Clickable Severity Counters */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {[
                  { key: 'critical', label: 'Critical', val: sevCounts.critical, cls: 'border-rose-500/35 bg-rose-500/10 text-rose-300' },
                  { key: 'high', label: 'High', val: sevCounts.high, cls: 'border-orange-500/35 bg-orange-500/10 text-orange-300' },
                  { key: 'medium', label: 'Medium', val: sevCounts.medium, cls: 'border-amber-500/35 bg-amber-500/10 text-amber-300' },
                  { key: 'low', label: 'Low', val: sevCounts.low, cls: 'border-sky-500/35 bg-sky-500/10 text-sky-300' },
                ].map((item) => (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => jumpToSeverity(item.key)}
                    className={`rounded-xl border p-3.5 text-left transition hover:scale-[1.02] ${item.cls}`}
                  >
                    <div className="text-[11px] font-bold uppercase tracking-wider opacity-85">
                      {item.label}
                    </div>
                    <div className="text-2xl font-black mt-1">{item.val}</div>
                  </button>
                ))}
              </div>

              {/* Diff Comparison + Tech Stack */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="rounded-xl bg-slate-950/70 border border-slate-800 p-4 space-y-2">
                  <div className="flex items-center gap-2 text-xs font-semibold text-slate-300">
                    <GitCompare className="h-4 w-4 text-cyan-400" />
                    Perbandingan antar Scan (klik untuk filter)
                  </div>
                  <div className="flex items-center justify-between gap-2 text-xs pt-1">
                    <button
                      type="button"
                      onClick={() => jumpToStatus('new')}
                      className="px-2.5 py-1 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/25 text-rose-300 font-bold transition"
                    >
                      {comparison?.summary?.newCount ?? newOnlyCount} Baru
                    </button>
                    <button
                      type="button"
                      onClick={() => jumpToStatus('existing')}
                      className="px-2.5 py-1 rounded-lg bg-amber-500/10 hover:bg-amber-500/20 border border-amber-500/25 text-amber-200 font-bold transition"
                    >
                      {comparison?.summary?.existingCount ?? existingOnlyCount} Masih Ada
                    </button>
                    <button
                      type="button"
                      onClick={() => jumpToStatus('resolved')}
                      className="px-2.5 py-1 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-400/40 text-emerald-300 font-extrabold transition"
                    >
                      ✓ {comparison?.summary?.resolvedCount ?? resolvedCount} Diperbaiki
                    </button>
                  </div>
                </div>

                <div className="rounded-xl bg-slate-950/70 border border-slate-800 p-4 space-y-2">
                  <div className="text-xs font-semibold text-slate-300 flex items-center gap-1.5">
                    <Cpu className="h-4 w-4 text-cyan-400" /> Tech Stack Terdeteksi
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {(scan.tech_stack || []).length === 0 ? (
                      <span className="text-xs text-slate-500">Tidak terdeteksi</span>
                    ) : (
                      scan.tech_stack.map((tech, idx) => (
                        <span
                          key={idx}
                          className="px-2 py-0.5 rounded-md text-[11px] bg-slate-800 text-slate-200 border border-slate-700"
                        >
                          {tech.name}
                        </span>
                      ))
                    )}
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* 5 INTERACTIVE REPORT TABS */}
          <div className="flex flex-wrap items-center gap-2 border-b border-slate-800/90 pb-3">
            {[
              { id: 'findings', label: `Temuan Keamanan (${findings.length})`, icon: ShieldAlert },
              {
                id: 'access_map',
                label: `Peta Pintu Masuk (${accessAudit.length})`,
                icon: DoorOpen,
                alert: openDoorsCount > 0,
              },
              { id: 'overview', label: 'Ringkasan AI & Grafik', icon: BarChart3 },
              { id: 'ai_prompt', label: 'Prompt Perbaikan AI', icon: Wand2 },
              { id: 'screenshots', label: `Screenshot Bot (${screenshots.length})`, icon: Camera },
            ].map(({ id, label, icon: Icon, alert }) => (
              <button
                key={id}
                type="button"
                onClick={() => setActiveTab(id)}
                className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold transition border ${
                  activeTab === id
                    ? 'bg-gradient-to-r from-cyan-500/20 to-emerald-500/10 border-cyan-400/50 text-cyan-200 shadow-sm'
                    : alert
                    ? 'bg-rose-500/10 border-rose-500/40 text-rose-200 hover:bg-rose-500/15'
                    : 'bg-slate-900/60 border-slate-800 text-slate-400 hover:text-slate-200'
                }`}
              >
                <Icon className="h-4 w-4" />
                {label}
              </button>
            ))}
          </div>

          {/* TAB 1: TEMUAN KEAMANAN */}
          {activeTab === 'findings' && (
            <div className="space-y-4">
              {/* Quick Status Filter Pills */}
              <div className="flex flex-wrap items-center gap-2">
                {[
                  { id: 'all', label: `Semua (${findings.length})`, activeCls: 'bg-cyan-500/20 border-cyan-400/60 text-cyan-200' },
                  { id: 'unfixed', label: `Belum Diperbaiki (${unfixedCount})`, activeCls: 'bg-amber-500/20 border-amber-400/60 text-amber-200' },
                  { id: 'new', label: `Temuan Baru (${newOnlyCount})`, activeCls: 'bg-rose-500/20 border-rose-400/60 text-rose-200' },
                  { id: 'resolved', label: `✓ Sudah Diperbaiki (${resolvedCount})`, activeCls: 'bg-emerald-500/20 border-emerald-400/60 text-emerald-200' },
                ].map((pill) => (
                  <button
                    key={pill.id}
                    type="button"
                    onClick={() => setDiffFilter(pill.id)}
                    className={`px-3.5 py-1.5 rounded-xl text-xs font-bold border transition ${
                      diffFilter === pill.id
                        ? pill.activeCls
                        : 'bg-slate-900/70 border-slate-800 text-slate-400 hover:text-white'
                    }`}
                  >
                    {pill.label}
                  </button>
                ))}
              </div>

              {/* Filter & Search Bar */}
              <div className="glass-panel p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                <div className="relative flex-1 max-w-md">
                  <Search className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    placeholder="Cari temuan, OWASP, atau URL..."
                    className="input-field pl-10 py-2 text-xs"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {['all', 'critical', 'high', 'medium', 'low'].map((sev) => (
                    <button
                      key={sev}
                      type="button"
                      onClick={() => setSeverityFilter(sev)}
                      className={`px-3 py-1.5 rounded-lg text-[11px] font-bold uppercase transition border ${
                        severityFilter === sev
                          ? 'bg-cyan-500/20 border-cyan-400 text-cyan-200'
                          : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {sev === 'all' ? 'Semua' : sev}
                    </button>
                  ))}

                  <select
                    value={categoryFilter}
                    onChange={(e) => setCategoryFilter(e.target.value)}
                    className="rounded-lg bg-slate-950 border border-slate-800 px-2.5 py-1.5 text-[11px] text-slate-300"
                  >
                    <option value="all">Semua Kategori</option>
                    <option value="security_headers">Security Headers</option>
                    <option value="ssl_tls">SSL / TLS</option>
                    <option value="cookie_cors">Cookie & CORS</option>
                    <option value="exposed_paths">Exposed Paths &amp; Logs</option>
                    <option value="client_secrets">API Key / Secret &amp; Redirect</option>
                    <option value="outdated_js">JS Library / SRI</option>
                    <option value="email_security">Email SPF/DMARC</option>
                    <option value="authenticated_bot">Bot Bug Hunter v4 / DOM</option>
                  </select>
                </div>
              </div>

              {/* Finding Cards — 3-Pillar Executive View + Banner Besar Sudah Diperbaiki */}
              <div className="space-y-5">
                {filteredFindings.length === 0 ? (
                  <div className="glass-panel p-8 text-center text-sm text-slate-400">
                    Tidak ada temuan yang cocok dengan filter saat ini.
                  </div>
                ) : (
                  filteredFindings.map((finding) => {
                    const isResolved = finding.status === 'resolved';
                    const riskScore = isResolved ? 0 : finding.risk_score ?? 45;
                    const riskBarColor = isResolved
                      ? 'bg-emerald-400'
                      : finding.severity === 'critical'
                      ? 'bg-rose-500'
                      : finding.severity === 'high'
                      ? 'bg-orange-500'
                      : finding.severity === 'medium'
                      ? 'bg-amber-400'
                      : 'bg-sky-400';

                    return (
                      <div
                        key={finding.id}
                        className={`glass-panel-hover p-6 space-y-4 ${
                          isResolved
                            ? 'border-emerald-500/45 bg-emerald-950/15 shadow-lg shadow-emerald-950/20'
                            : ''
                        }`}
                      >
                        {/* Banner Besar & Jelas jika Temuan SUDAH DIPERBAIKI */}
                        {isResolved && (
                          <div className="rounded-xl bg-gradient-to-r from-emerald-500/25 via-emerald-500/15 to-teal-500/10 border border-emerald-400/50 px-4 py-3 flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2.5 text-emerald-200 font-extrabold text-sm tracking-wide">
                              <ShieldCheck className="h-5 w-5 text-emerald-300 shrink-0" />
                              <span>SUDAH DIPERBAIKI — CELAH TERTUTUP &amp; AMAN</span>
                            </div>
                            <span className="text-[11px] font-mono font-bold text-emerald-300 bg-emerald-950/70 px-2.5 py-1 rounded-lg border border-emerald-500/40">
                              TERATASI ✓
                            </span>
                          </div>
                        )}

                        <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
                          <div className="space-y-2 flex-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <SeverityBadge severity={finding.severity} />
                              <OwaspBadge owasp={finding.owasp_category} />
                              <DiffStatusBadge status={finding.status} />
                              <span className="px-2 py-0.5 rounded-md text-[10px] font-mono uppercase bg-slate-800 text-slate-300 border border-slate-700">
                                {String(finding.category || '').replace(/_/g, ' ')}
                              </span>
                            </div>
                            <h3
                              className={`text-base sm:text-lg font-extrabold ${
                                isResolved ? 'text-emerald-100/90 line-through decoration-emerald-400/70' : 'text-white'
                              }`}
                            >
                              {finding.title}
                            </h3>
                            <div className="flex items-center gap-3 max-w-xs pt-0.5">
                              <span className="text-[11px] text-slate-400 shrink-0">
                                {isResolved ? 'Status Risiko:' : 'Urgensi Perbaikan:'}
                              </span>
                              <div className="h-1.5 flex-1 rounded-full bg-slate-800 overflow-hidden">
                                <div
                                  className={`h-full rounded-full ${riskBarColor}`}
                                  style={{ width: isResolved ? '100%' : `${riskScore}%` }}
                                />
                              </div>
                              <span
                                className={`text-[11px] font-mono font-bold ${
                                  isResolved ? 'text-emerald-300' : 'text-slate-200'
                                }`}
                              >
                                {isResolved ? 'AMAN' : `${riskScore}%`}
                              </span>
                            </div>
                          </div>

                          <button
                            type="button"
                            onClick={() => setActiveChatFinding(finding)}
                            className="btn-secondary text-xs shrink-0"
                          >
                            <MessageSquare className="h-4 w-4 text-cyan-400" />
                            Tanya AI soal Temuan Ini
                          </button>
                        </div>

                        {/* 3-Pillar Penjelasan Lengkap: Dimana Kesalahannya | Akibatnya | Solusinya */}
                        <div className="grid grid-cols-1 lg:grid-cols-3 gap-3.5 text-xs">
                          {/* Pilar 1: Dimana Kesalahannya */}
                          <div className="rounded-xl bg-cyan-950/20 border border-cyan-500/25 p-4 space-y-2">
                            <div className="font-bold text-cyan-300 flex items-center gap-1.5 uppercase tracking-wide text-[11px]">
                              <MapPin className="h-3.5 w-3.5" /> 1. Dimana Kesalahannya
                            </div>
                            <p className="text-slate-200 font-medium leading-relaxed">
                              {finding.where_error || finding.url_affected}
                            </p>
                            <div className="text-[11px] font-mono text-cyan-200/80 break-all bg-slate-950/70 rounded-lg px-2.5 py-1.5 border border-slate-800">
                              {finding.url_affected}
                            </div>
                            <p className="text-slate-400 leading-relaxed">
                              <strong className="text-slate-300">Bukti:</strong>{' '}
                              {finding.evidence_summary}
                            </p>
                          </div>

                          {/* Pilar 2: Akibat Jika Dibiarkan */}
                          <div className="rounded-xl bg-rose-950/20 border border-rose-500/25 p-4 space-y-2">
                            <div className="font-bold text-rose-300 flex items-center gap-1.5 uppercase tracking-wide text-[11px]">
                              <Flame className="h-3.5 w-3.5" /> 2. Akibat Jika Dibiarkan
                            </div>
                            <p className="text-slate-200 leading-relaxed">
                              {finding.impact_detail ||
                                'Celah ini dapat melemahkan keamanan website dan berpotensi dimanfaatkan penyerang.'}
                            </p>
                          </div>

                          {/* Pilar 3: Solusi & Langkah Perbaikan */}
                          <div className="rounded-xl bg-emerald-950/20 border border-emerald-500/25 p-4 space-y-2">
                            <div className="font-bold text-emerald-300 flex items-center gap-1.5 uppercase tracking-wide text-[11px]">
                              <Wrench className="h-3.5 w-3.5" /> 3. Solusi & Cara Perbaiki
                            </div>
                            <p className="text-slate-200 leading-relaxed">{finding.remediation}</p>
                            {Array.isArray(finding.solution_steps) &&
                              finding.solution_steps.length > 0 && (
                                <ol className="list-decimal list-inside space-y-1 text-slate-300 pt-1">
                                  {finding.solution_steps.map((stepText, idx) => (
                                    <li key={idx} className="leading-relaxed">
                                      {stepText}
                                    </li>
                                  ))}
                                </ol>
                              )}
                          </div>
                        </div>

                        {!isResolved && finding.config_snippet && (
                          <CodeSnippetBox code={finding.config_snippet} />
                        )}

                        {!isResolved && finding.ai_fix_prompt && (
                          <AiFixPromptBox
                            prompt={finding.ai_fix_prompt}
                            title="Prompt AI Khusus Temuan Ini (Salin ke AI Coding)"
                            compact
                          />
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          )}

          {/* TAB 2: RINGKASAN AI & GRAFIK */}
          {activeTab === 'overview' && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <div className="glass-panel p-6 space-y-4">
                <div className="flex items-center justify-between">
                  <h2 className="text-base font-bold text-white flex items-center gap-2">
                    <Sparkles className="h-4 w-4 text-cyan-400" />
                    Ringkasan Eksekutif AI
                  </h2>
                  {aiReport?.model_used && (
                    <span className="text-[11px] font-mono text-slate-400">
                      {aiReport.model_used}
                    </span>
                  )}
                </div>
                <p className="text-sm text-slate-200 leading-relaxed">
                  {aiReport?.executive_summary || 'Ringkasan AI belum tersedia untuk scan ini.'}
                </p>
                {aiReport?.recommendations_md && (
                  <div className="pt-4 border-t border-slate-800 text-xs text-slate-300 whitespace-pre-wrap leading-relaxed">
                    {aiReport.recommendations_md}
                  </div>
                )}
              </div>

              <div className="glass-panel p-6">
                <h2 className="text-base font-bold text-white mb-4">Rincian Skor per Kategori</h2>
                <CategoryScoreChart categoryScores={scan.category_scores || {}} />
              </div>
            </div>
          )}

          {/* TAB 3: MASTER PROMPT PERBAIKAN AI (DENGAN PILIHAN CAKUPAN) */}
          {activeTab === 'ai_prompt' && (
            <div className="space-y-4">
              <div className="glass-panel p-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-semibold text-slate-400 mr-1">
                    Cakupan Prompt AI:
                  </span>
                  {[
                    {
                      id: 'unfixed',
                      label: `Belum Diperbaiki (${unfixedCount})`,
                      activeCls: 'bg-cyan-500/20 border-cyan-400/60 text-cyan-200',
                    },
                    {
                      id: 'new',
                      label: `Hanya Temuan Baru (${newOnlyCount})`,
                      activeCls: 'bg-rose-500/20 border-rose-400/60 text-rose-200',
                    },
                    {
                      id: 'all',
                      label: `Semua Temuan (${findings.length})`,
                      activeCls: 'bg-emerald-500/20 border-emerald-400/60 text-emerald-200',
                    },
                  ].map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setPromptScope(opt.id)}
                      className={`px-3.5 py-1.5 rounded-xl text-xs font-bold border transition ${
                        promptScope === opt.id
                          ? opt.activeCls
                          : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-white'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={() => handleDownloadPdf(promptScope)}
                  disabled={downloadingPdf}
                  className="btn-secondary text-xs py-2 shrink-0"
                >
                  <Download className="h-3.5 w-3.5 text-cyan-400" />
                  Download PDF Sesuai Filter Ini
                </button>
              </div>

              <AiFixPromptBox
                prompt={activePromptText}
                title={
                  promptScope === 'new'
                    ? `Prompt Perbaikan AI — Khusus Temuan Baru (${newOnlyCount} item)`
                    : promptScope === 'all'
                    ? `Prompt Perbaikan AI — Semua Temuan Termasuk Konteks Diperbaiki (${findings.length} item)`
                    : `Prompt Perbaikan AI — Belum Diperbaiki / Baru + Masih Ada (${unfixedCount} item)`
                }
              />
            </div>
          )}

          {/* TAB 2: PETA PINTU MASUK & AKSES PUBLIK (v6.2) */}
          {activeTab === 'access_map' && (
            <div className="space-y-4">
              {accessAudit.length === 0 ? (
                <div className="glass-panel p-8 text-center space-y-2">
                  <DoorOpen className="h-9 w-9 text-cyan-400 mx-auto opacity-75" />
                  <div className="text-sm font-bold text-white">
                    Peta Pintu Masuk belum tersedia pada hasil scan lama
                  </div>
                  <p className="text-xs text-slate-400 max-w-md mx-auto">
                    Klik tombol <strong>Scan Ulang</strong> di kanan atas untuk menguji otomatis 14–19
                    pintu sensitif (<code>/.env</code>, <code>/.git</code>, <code>/storage/</code>,{' '}
                    <code>/uploads/</code>, <code>/api/users</code>, <code>/admin</code>,{' '}
                    <code>/telescope</code>, dll.) langsung dari Quick maupun Deep Scan!
                  </p>
                </div>
              ) : (
                <>
                  {/* Ringkasan Status Pintu */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-4 flex items-center justify-between">
                      <div>
                        <div className="text-[11px] font-bold uppercase tracking-wider text-rose-300">
                          Terbuka / Rentan
                        </div>
                        <div className="text-2xl font-black text-rose-200 mt-0.5">
                          {openDoorsCount}
                        </div>
                      </div>
                      <AlertTriangle className="h-6 w-6 text-rose-400" />
                    </div>
                    <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 flex items-center justify-between">
                      <div>
                        <div className="text-[11px] font-bold uppercase tracking-wider text-amber-300">
                          Perlu Cek Manual
                        </div>
                        <div className="text-2xl font-black text-amber-200 mt-0.5">
                          {reviewDoorsCount}
                        </div>
                      </div>
                      <DoorOpen className="h-6 w-6 text-amber-400" />
                    </div>
                    <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-4 flex items-center justify-between">
                      <div>
                        <div className="text-[11px] font-bold uppercase tracking-wider text-emerald-300">
                          Aman / Tertutup
                        </div>
                        <div className="text-2xl font-black text-emerald-200 mt-0.5">
                          {safeDoorsCount}
                        </div>
                      </div>
                      <Lock className="h-6 w-6 text-emerald-400" />
                    </div>
                  </div>

                  {/* Daftar Pintu yang Diuji (Urutkan yang Rentan / Review di paling atas) */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {[...accessAudit]
                      .sort((a, b) => {
                        const order = { vulnerable: 0, review: 1, protected: 2 };
                        return (order[a.status] ?? 3) - (order[b.status] ?? 3);
                      })
                      .map((door, idx) => {
                        const isVuln = door.status === 'vulnerable';
                        const isRev = door.status === 'review';
                        return (
                          <div
                            key={`${door.path}-${idx}`}
                            className={`rounded-2xl border p-4 space-y-2.5 transition ${
                              isVuln
                                ? 'bg-rose-950/35 border-rose-500/50 shadow-lg shadow-rose-950/30'
                                : isRev
                                ? 'bg-amber-950/25 border-amber-500/40'
                                : 'bg-slate-900/75 border-slate-800'
                            }`}
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <div className="flex items-center gap-2 flex-wrap">
                                  <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-slate-800 text-slate-300">
                                    {door.group}
                                  </span>
                                  <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-slate-950 border border-slate-700 text-slate-300">
                                    HTTP {door.httpStatus || 'BLOCKED'}
                                  </span>
                                </div>
                                <h4 className="text-sm font-bold text-white mt-1.5">
                                  {door.label}
                                </h4>
                              </div>

                              <span
                                className={`px-2.5 py-1 rounded-full text-[10px] font-extrabold shrink-0 border ${
                                  isVuln
                                    ? 'bg-rose-500/20 text-rose-200 border-rose-400/50'
                                    : isRev
                                    ? 'bg-amber-500/20 text-amber-200 border-amber-400/50'
                                    : 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40'
                                }`}
                              >
                                {isVuln
                                  ? '🚨 TERBUKA'
                                  : isRev
                                  ? '⚠️ CEK MANUAL'
                                  : '🛡️ AMAN'}
                              </span>
                            </div>

                            <a
                              href={door.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1.5 text-[11px] font-mono text-cyan-300 hover:text-cyan-200 break-all"
                            >
                              <span>{door.url}</span>
                              <ExternalLink className="h-3 w-3 shrink-0" />
                            </a>

                            <p
                              className={`text-xs leading-relaxed ${
                                isVuln
                                  ? 'text-rose-100'
                                  : isRev
                                  ? 'text-amber-100/90'
                                  : 'text-slate-400'
                              }`}
                            >
                              {door.note}
                            </p>

                            {door.aiFixPrompt && (
                              <div className="pt-1 space-y-2">
                                <div className="flex flex-wrap items-center gap-2">
                                  <button
                                    type="button"
                                    onClick={async () => {
                                      try {
                                        await navigator.clipboard.writeText(door.aiFixPrompt);
                                        setCopiedDoorPrompt(door.path);
                                        setTimeout(() => setCopiedDoorPrompt(null), 2200);
                                      } catch {
                                        // ignore
                                      }
                                    }}
                                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] font-bold bg-gradient-to-r from-cyan-500/20 to-emerald-500/20 hover:from-cyan-500/30 hover:to-emerald-500/30 text-cyan-200 border border-cyan-400/40 transition"
                                  >
                                    {copiedDoorPrompt === door.path ? (
                                      <>
                                        <Check className="h-3.5 w-3.5 text-emerald-300" />
                                        Prompt Perbaikan Disalin!
                                      </>
                                    ) : (
                                      <>
                                        <Copy className="h-3.5 w-3.5" />
                                        Salin Prompt Perbaikan AI
                                      </>
                                    )}
                                  </button>

                                  <button
                                    type="button"
                                    onClick={() =>
                                      setExpandedDoorPrompt(
                                        expandedDoorPrompt === door.path ? null : door.path
                                      )
                                    }
                                    className="text-[11px] text-slate-400 hover:text-cyan-300 underline"
                                  >
                                    {expandedDoorPrompt === door.path
                                      ? 'Sembunyikan Prompt'
                                      : 'Lihat Prompt'}
                                  </button>
                                </div>

                                {expandedDoorPrompt === door.path && (
                                  <pre className="rounded-xl bg-slate-950/90 border border-slate-800 p-3 text-[11px] font-mono text-slate-200 whitespace-pre-wrap leading-relaxed">
                                    {door.aiFixPrompt}
                                  </pre>
                                )}
                              </div>
                            )}
                          </div>
                        );
                      })}
                  </div>
                </>
              )}
            </div>
          )}

          {/* TAB 4: SCREENSHOT BOT */}
          {activeTab === 'screenshots' && <ScreenshotGallery screenshots={screenshots} />}
        </>
      )}

      {/* Drawer Chat AI per Temuan */}
      <FindingChatDrawer
        finding={activeChatFinding}
        onClose={() => setActiveChatFinding(null)}
      />
    </div>
  );
}
