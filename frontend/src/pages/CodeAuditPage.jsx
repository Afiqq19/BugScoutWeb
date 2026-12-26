import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  FileCode2,
  FolderOpen,
  Play,
  Download,
  Search,
  ShieldCheck,
  Code2,
  FileWarning,
  Loader2,
  Wand2,
  Server,
  Laptop,
  Zap,
  Lock,
  FolderSearch,
  CheckCircle2,
  Radar,
  PackageCheck,
  History,
  Trash2,
  ExternalLink,
  GitCompare,
  Copy,
  Check,
  CreditCard,
} from 'lucide-react';
import { api } from '../services/api.js';
import { useAuth } from '../context/AuthContext.jsx';
import {
  LOCAL_SAST_RULES,
  buildLocalMasterPrompt,
  scanLocalDirectoryHandle,
  scanLocalFileList,
} from '../utils/localSastEngine.js';
import SecurityGauge from '../components/common/SecurityGauge.jsx';
import GradeBadge from '../components/common/GradeBadge.jsx';
import {
  DiffStatusBadge,
  OwaspBadge,
  SeverityBadge,
} from '../components/common/SeverityBadge.jsx';
import CodeSnippetBox from '../components/common/CodeSnippetBox.jsx';
import AiFixPromptBox from '../components/scan/AiFixPromptBox.jsx';

export default function CodeAuditPage() {
  const { user, refreshProfile } = useAuth();
  const isAdmin = user?.role === 'admin';
  const [sourceMode, setSourceMode] = useState(isAdmin ? 'server' : 'local'); // 'server' | 'local' | 'history'
  const [workspaces, setWorkspaces] = useState([]);
  const [baseDir, setBaseDir] = useState('/var/www');
  const [projectPath, setProjectPath] = useState('');
  const [localProjectLabel, setLocalProjectLabel] = useState('');
  const [historyList, setHistoryList] = useState([]);
  const [loadingHistory, setLoadingHistory] = useState(false);

  const [scanning, setScanning] = useState(false);
  const [auditStage, setAuditStage] = useState(0);
  const [auditPct, setAuditPct] = useState(0);
  const [auditElapsed, setAuditElapsed] = useState(0);
  const [localProgress, setLocalProgress] = useState(null);
  const [downloadingPdf, setDownloadingPdf] = useState(false);
  const [audit, setAudit] = useState(null);
  const [error, setError] = useState(null);

  const [activeTab, setActiveTab] = useState('findings'); // 'findings' | 'cve' | 'prompt'
  const [severityFilter, setSeverityFilter] = useState('all');
  const [searchTerm, setSearchTerm] = useState('');
  const [copiedCmdId, setCopiedCmdId] = useState(null);
  const folderInputRef = useRef(null);

  const SAST_STAGES = [
    'Inventarisasi source code asli & menyaring file bundle/minified (public/assets, *.min.js)',
    'Memindai 44 aturan Taint-Aware OWASP + Auth/Login & Docker (SQLi, XSS, Brute-Force Defense, LFI)',
    'Memeriksa paket npm & Composer terhadap database CVE resmi (OSV.dev)',
    'Menyimpan ke riwayat MariaDB, menghitung perbandingan diff & menyusun Prompt AI',
  ];

  async function loadHistory() {
    setLoadingHistory(true);
    try {
      const res = await api.listCodeAuditHistory();
      setHistoryList(res.history || []);
    } catch {
      // abaikan
    } finally {
      setLoadingHistory(false);
    }
  }

  useEffect(() => {
    if (isAdmin) {
      api
        .getCodeAuditWorkspaces()
        .then((res) => {
          setWorkspaces(res.workspaces || []);
          if (res.baseDir) setBaseDir(res.baseDir);
          if (res.currentProject) setProjectPath(res.currentProject);
        })
        .catch(() => {});
    } else {
      setSourceMode((m) => (m === 'server' ? 'local' : m));
    }
    if (!isAdmin) {
      api
        .getPublicBillingConfig()
        .then((res) => {
          const p = (res.plans || []).find((x) => x.id === 'sast_single');
          if (p?.price) setSastPlanPrice(Number(p.price));
        })
        .catch(() => {});
    }
    loadHistory();
  }, [isAdmin]);

  const [sastPlanPrice, setSastPlanPrice] = useState(10000);

  async function runWithDeepProgress(scanPromiseFn) {
    const startTs = Date.now();
    setScanning(true);
    setAudit(null);
    setError(null);
    setAuditStage(0);
    setAuditPct(12);
    setAuditElapsed(0);

    const timer = setInterval(() => {
      const sec = Math.floor((Date.now() - startTs) / 1000);
      setAuditElapsed(sec);
      if (sec >= 2) {
        setAuditStage((s) => Math.max(s, 1));
        setAuditPct((p) => Math.max(p, 38));
      }
      if (sec >= 5) {
        setAuditStage((s) => Math.max(s, 2));
        setAuditPct((p) => Math.max(p, 68));
      }
      if (sec >= 8) {
        setAuditStage((s) => Math.max(s, 3));
        setAuditPct((p) => Math.max(p, 92));
      }
    }, 350);

    try {
      const result = await scanPromiseFn();
      const elapsed = Date.now() - startTs;
      const minDeepMs = 10000;
      if (elapsed < minDeepMs) {
        await new Promise((r) => setTimeout(r, minDeepMs - elapsed));
      }
      setAuditStage(3);
      setAuditPct(100);
      await new Promise((r) => setTimeout(r, 250));
      setAudit(result);
      setActiveTab('findings');
      setSeverityFilter('all');
      await loadHistory();
    } catch (err) {
      setError(err.message || 'Gagal menjalankan Audit Kodingan.');
    } finally {
      clearInterval(timer);
      setScanning(false);
      setLocalProgress(null);
    }
  }

  async function finalizeLocalWithCveAndSave(localResult) {
    // 1. Cek paket npm/Composer ke OSV.dev (hanya kirim daftar nama & versi paket — BUKAN source code!)
    let cveAudit = { checkedCount: 0, vulnerabilities: [] };
    if (localResult.extractedDependencies?.length) {
      try {
        const cveRes = await api.checkCodeAuditCves(localResult.extractedDependencies);
        if (cveRes?.cveAudit) cveAudit = cveRes.cveAudit;
      } catch {
        // tetap lanjut jika OSV offline
      }
    }

    const cveVulns = cveAudit.vulnerabilities || [];
    const cveDeduction = cveVulns.reduce(
      (sum, c) =>
        sum +
        (c.severity === 'critical' ? 12 : c.severity === 'high' ? 7 : c.severity === 'medium' ? 3 : 1),
      0
    );
    const adjustedScore = Math.max(
      0,
      Math.min(100, Number(localResult.summary.score || 100) - Math.min(30, cveDeduction))
    );
    const adjustedGrade =
      adjustedScore >= 90
        ? 'A'
        : adjustedScore >= 80
        ? 'B'
        : adjustedScore >= 65
        ? 'C'
        : adjustedScore >= 50
        ? 'D'
        : adjustedScore >= 35
        ? 'E'
        : 'F';

    const enriched = {
      ...localResult,
      summary: {
        ...localResult.summary,
        score: adjustedScore,
        grade: adjustedGrade,
        cveCheckedCount: cveAudit.checkedCount || 0,
        cveCount: cveVulns.length,
      },
      cveAudit,
      aiFixPrompt: buildLocalMasterPrompt({
        projectPath: localResult.projectPath,
        score: adjustedScore,
        grade: adjustedGrade,
        findings: localResult.findings,
        cveVulnerabilities: cveVulns,
      }),
    };
    delete enriched.extractedDependencies;

    // 2. Simpan riwayat & hitung diff (Baru / Masih Ada / Diperbaiki) di MariaDB (sekaligus potong 1 kredit audit user berbayar)
    const saved = await api.saveLocalCodeAudit(enriched);
    refreshProfile().catch(() => {});
    if (saved?.audit) return saved.audit;
    return enriched;
  }

  async function handleRunServerAudit(e, overridePath = null) {
    if (e) e.preventDefault();
    const targetPath = (overridePath ?? projectPath).trim();
    if (!targetPath) return;
    if (overridePath) setProjectPath(overridePath);

    setLocalProgress(null);
    await runWithDeepProgress(async () => {
      const res = await api.runCodeAudit(targetPath);
      return res.audit;
    });
  }

  async function handlePickLocalFolder() {
    setError(null);
    if (!isAdmin && Number(user?.audit_credits || 0) <= 0) {
      setError(
        `Kuota Audit Kodingan (SAST) Anda habis (0). Silakan beli Paket Audit Kodingan (Rp ${Number(
          sastPlanPrice || 10000
        ).toLocaleString('id-ID')}) atau Paket Komplit via QRIS terlebih dahulu.`
      );
      return;
    }

    if (typeof window.showDirectoryPicker === 'function') {
      let dirHandle;
      try {
        dirHandle = await window.showDirectoryPicker({ mode: 'read' });
      } catch (err) {
        if (err?.name !== 'AbortError') {
          setError(err.message || 'Gagal membuka folder lokal laptop.');
        }
        return;
      }

      setLocalProgress({
        filesScanned: 0,
        skippedCompiledFiles: 0,
        linesScanned: 0,
        currentFile: 'Membuka folder...',
      });
      await runWithDeepProgress(async () => {
        const localRes = await scanLocalDirectoryHandle(
          dirHandle,
          (prog) => setLocalProgress(prog),
          localProjectLabel
        );
        return finalizeLocalWithCveAndSave(localRes);
      });
      return;
    }

    folderInputRef.current?.click();
  }

  async function handleFallbackFolderInput(e) {
    const files = e.target.files;
    if (!files || !files.length) return;
    setLocalProgress({
      filesScanned: 0,
      skippedCompiledFiles: 0,
      linesScanned: 0,
      currentFile: 'Memindai folder lokal...',
    });
    await runWithDeepProgress(async () => {
      const localRes = await scanLocalFileList(
        files,
        (prog) => setLocalProgress(prog),
        localProjectLabel
      );
      return finalizeLocalWithCveAndSave(localRes);
    });
    e.target.value = '';
  }

  async function handleOpenHistoryItem(runId) {
    setError(null);
    try {
      const res = await api.getCodeAuditHistoryDetail(runId);
      if (res?.audit) {
        setAudit(res.audit);
        setActiveTab('findings');
        setSeverityFilter('all');
      }
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleDeleteHistoryItem(e, runId) {
    e.stopPropagation();
    await api.deleteCodeAuditHistory(runId);
    if (audit?.runId === runId) setAudit(null);
    await loadHistory();
  }

  async function handleClearAllHistory() {
    if (!window.confirm('Hapus SEMUA riwayat Audit Kodingan (SAST) dari MariaDB?')) return;
    await api.clearCodeAuditHistory();
    setAudit(null);
    await loadHistory();
  }

  async function handleDownloadPdf() {
    if (!audit) return;
    setDownloadingPdf(true);
    try {
      await api.downloadCodeAuditPdf(audit.projectPath, audit);
    } finally {
      setDownloadingPdf(false);
    }
  }

  async function handleCopyCmd(id, cmd) {
    try {
      await navigator.clipboard.writeText(cmd);
      setCopiedCmdId(id);
      setTimeout(() => setCopiedCmdId(null), 2000);
    } catch {
      // ignore
    }
  }

  const findings = audit?.findings || [];
  const cveVulns = audit?.cveAudit?.vulnerabilities || [];
  const comparison = audit?.comparison || null;
  const resolvedFindings = comparison?.resolvedFindings || [];

  const filteredFindings = findings.filter((f) => {
    if (severityFilter !== 'all' && f.severity !== severityFilter) return false;
    if (searchTerm.trim()) {
      const q = searchTerm.toLowerCase();
      const hay = `${f.title} ${f.file_path} ${f.owasp_category} ${f.matched_line}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const isHostMount = baseDir === '/host-www';

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-white flex items-center gap-2.5">
            <FileCode2 className="h-7 w-7 text-cyan-400" />
            Audit Kodingan &amp; CVE Paket (SAST Pro)
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            {isAdmin ? (
              <>
                Pindai proyek di <strong>Server MSS (/var/www/)</strong> atau <strong>Folder Lokal Laptop</strong>,
                cek <strong>CVE npm/Composer (OSV.dev)</strong>, dan simpan riwayat perbandingan otomatis di MariaDB.
              </>
            ) : (
              <>
                Pilih folder kode proyek langsung dari komputer Anda (100% privat di folder akun Anda), cek{' '}
                <strong>CVE npm/Composer</strong>, dan simpan riwayat audit pribadi Anda.
              </>
            )}
          </p>
        </div>

        <div className="inline-flex items-center gap-1.5 text-xs text-cyan-300 bg-cyan-500/10 border border-cyan-500/30 px-3 py-1.5 rounded-full self-start">
          <ShieldCheck className="h-3.5 w-3.5" />
          {LOCAL_SAST_RULES.length} Aturan Taint-Aware + OSV CVE
        </div>
      </div>

      {!isAdmin && (
        <div className="rounded-xl bg-slate-900/90 border border-emerald-500/35 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs text-slate-200">
            Sisa Kuota Audit Kodingan Anda:{' '}
            <strong className={Number(user?.audit_credits || 0) > 0 ? 'text-emerald-300' : 'text-rose-300'}>
              {user?.audit_credits ?? 0}x Audit
            </strong>{' '}
            {(user?.audit_credits ?? 0) === 0 && '• Wajib beli paket sebelum mengaudit folder kodingan.'}
          </div>
          <Link to="/billing" className="btn-primary text-xs py-1.5 px-3">
            <CreditCard className="h-3.5 w-3.5" />
            Beli Kuota (Mulai Rp {Number(sastPlanPrice || 10000).toLocaleString('id-ID')})
          </Link>
        </div>
      )}

      {/* Mode Selector: Admin (Server MSS | Lokal | Riwayat) | User (Lokal | Riwayat) */}
      <div className={`grid grid-cols-1 ${isAdmin ? 'sm:grid-cols-3' : 'sm:grid-cols-2'} gap-3`}>
        {isAdmin && (
          <button
            type="button"
            onClick={() => setSourceMode('server')}
            className={`flex items-start gap-3 p-4 rounded-2xl border text-left transition ${
              sourceMode === 'server'
                ? 'bg-cyan-500/12 border-cyan-400/70 ring-1 ring-cyan-400/30 shadow-lg shadow-cyan-950/40'
                : 'bg-slate-900/70 border-slate-800 hover:border-slate-700'
            }`}
          >
            <div
              className={`p-2.5 rounded-xl shrink-0 ${
                sourceMode === 'server' ? 'bg-cyan-400/20 text-cyan-300' : 'bg-slate-800 text-slate-400'
              }`}
            >
              <Server className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <div className="text-sm font-extrabold text-white flex items-center gap-1.5 flex-wrap">
                <span>Server MSS (/var/www)</span>
                <span className="px-1.5 py-0.5 rounded text-[10px] font-mono bg-cyan-500/20 text-cyan-200">
                  {workspaces.length}
                </span>
              </div>
              <p className="text-[11px] text-slate-400 mt-1">
                Proyek yang ter-hosting di Server MSS
              </p>
            </div>
          </button>
        )}

        <button
          type="button"
          onClick={() => setSourceMode('local')}
          className={`flex items-start gap-3 p-4 rounded-2xl border text-left transition ${
            sourceMode === 'local'
              ? 'bg-emerald-500/12 border-emerald-400/70 ring-1 ring-emerald-400/30 shadow-lg shadow-emerald-950/40'
              : 'bg-slate-900/70 border-slate-800 hover:border-slate-700'
          }`}
        >
          <div
            className={`p-2.5 rounded-xl shrink-0 ${
              sourceMode === 'local'
                ? 'bg-emerald-400/20 text-emerald-300'
                : 'bg-slate-800 text-slate-400'
            }`}
          >
            <Laptop className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <div className="text-sm font-extrabold text-white flex items-center gap-1.5 flex-wrap">
              <span>Folder Lokal Laptop</span>
              <span className="px-1.5 py-0.5 rounded text-[10px] font-mono bg-emerald-500/20 text-emerald-200">
                Tanpa Upload
              </span>
            </div>
            <p className="text-[11px] text-slate-400 mt-1">
              Pilih folder mana saja di laptop Anda
            </p>
          </div>
        </button>

        <button
          type="button"
          onClick={() => {
            setSourceMode('history');
            loadHistory();
          }}
          className={`flex items-start gap-3 p-4 rounded-2xl border text-left transition ${
            sourceMode === 'history'
              ? 'bg-indigo-500/12 border-indigo-400/70 ring-1 ring-indigo-400/30 shadow-lg shadow-indigo-950/40'
              : 'bg-slate-900/70 border-slate-800 hover:border-slate-700'
          }`}
        >
          <div
            className={`p-2.5 rounded-xl shrink-0 ${
              sourceMode === 'history'
                ? 'bg-indigo-400/20 text-indigo-300'
                : 'bg-slate-800 text-slate-400'
            }`}
          >
            <History className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <div className="text-sm font-extrabold text-white flex items-center gap-1.5 flex-wrap">
              <span>Riwayat SAST</span>
              <span className="px-1.5 py-0.5 rounded text-[10px] font-mono bg-indigo-500/20 text-indigo-200">
                {historyList.length}
              </span>
            </div>
            <p className="text-[11px] text-slate-400 mt-1">
              Tersimpan permanen di MariaDB + diff
            </p>
          </div>
        </button>
      </div>

      {/* PANEL 1: SERVER MSS (/var/www/) */}
      {sourceMode === 'server' && (
        <div className="neon-frame">
          <form
            onSubmit={handleRunServerAudit}
            className="rounded-[1.2rem] bg-slate-900/95 p-6 space-y-4"
          >
            <div className="flex flex-col md:flex-row gap-3">
              <div className="relative flex-1">
                <FolderOpen className="h-5 w-5 text-cyan-400 absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  required
                  value={projectPath}
                  onChange={(e) => setProjectPath(e.target.value)}
                  placeholder="/host-www/nama-proyek"
                  className="w-full rounded-xl bg-slate-950 border border-slate-700/90 pl-12 pr-4 py-3.5 text-sm sm:text-base font-mono text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-cyan-400/50 focus:border-cyan-400 transition"
                />
              </div>

              <button
                type="submit"
                disabled={scanning || !projectPath.trim()}
                className="btn-primary px-6 py-3.5 text-sm sm:text-base shrink-0"
              >
                {scanning ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" /> Memindai Server...
                  </>
                ) : (
                  <>
                    <Play className="h-4 w-4 fill-slate-950" /> Audit Proyek Server
                  </>
                )}
              </button>
            </div>

            {workspaces.length > 0 && (
              <div className="space-y-2 pt-1">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 flex items-center justify-between flex-wrap gap-2">
                  <span>
                    Proyek di {isHostMount ? 'Server MSS (/var/www/)' : baseDir} ({workspaces.length}):
                  </span>
                  <span className="text-cyan-400/80 normal-case font-normal">
                    Klik salah satu untuk langsung audit kode + CVE paket
                  </span>
                </div>
                <div className="flex flex-wrap gap-2">
                  {workspaces.map((ws) => (
                    <button
                      key={ws.path}
                      type="button"
                      onClick={() => handleRunServerAudit(null, ws.path)}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium border transition ${
                        projectPath === ws.path
                          ? 'bg-cyan-500/20 border-cyan-400/60 text-cyan-200'
                          : 'bg-slate-950/80 border-slate-800 text-slate-300 hover:border-cyan-500/40 hover:text-white'
                      }`}
                    >
                      <FolderOpen className="h-3.5 w-3.5 text-cyan-400" />
                      {ws.name}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </form>
        </div>
      )}

      {/* PANEL 2: FOLDER LOKAL LAPTOP */}
      {sourceMode === 'local' && (
        <div className="relative rounded-2xl p-[1px] bg-gradient-to-br from-emerald-500/50 via-cyan-500/40 to-indigo-500/40 shadow-xl">
          <div className="rounded-2xl bg-slate-900/95 p-6 sm:p-7 space-y-5">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-5">
              <div className="space-y-2">
                <div className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-300">
                  <Zap className="h-4 w-4" />
                  PEMINDAIAN LOKAL DI BROWSER + CEK CVE OSV.DEV — TANPA UPLOAD KODE!
                </div>
                <h2 className="text-lg sm:text-xl font-extrabold text-white">
                  Pilih Folder Proyek Langsung dari Laptop Anda
                </h2>
                <p className="text-xs text-slate-400 max-w-2xl leading-relaxed">
                  Pilih folder mana saja (mis. <code className="text-emerald-300">E:\projeck_web\proyek_baru</code>).
                  Source code dipindai lokal di browser, daftar paket <code className="text-slate-300">package.json</code> /{' '}
                  <code className="text-slate-300">composer.lock</code> dicek ke CVE OSV.dev, dan hasilnya otomatis tersimpan di Riwayat SAST!
                </p>
              </div>

              <button
                type="button"
                disabled={scanning}
                onClick={handlePickLocalFolder}
                className="inline-flex items-center justify-center gap-2.5 rounded-xl bg-gradient-to-r from-emerald-400 to-cyan-400 hover:from-emerald-300 hover:to-cyan-300 text-slate-950 font-extrabold px-6 py-4 text-sm sm:text-base transition shadow-lg shadow-emerald-500/25 disabled:opacity-50 shrink-0"
              >
                {scanning ? (
                  <>
                    <Loader2 className="h-5 w-5 animate-spin" />
                    Memindai Folder Lokal...
                  </>
                ) : (
                  <>
                    <FolderSearch className="h-5 w-5" />
                    Pilih Folder di Laptop
                  </>
                )}
              </button>

              <input
                ref={folderInputRef}
                type="file"
                webkitdirectory=""
                directory=""
                multiple
                className="hidden"
                onChange={handleFallbackFolderInput}
              />
            </div>

            {/* Label Nama Proyek Opsional (biar folder backend/frontend selalu jelas milik proyek mana!) */}
            <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 rounded-xl bg-slate-950/80 border border-slate-800 px-4 py-3">
              <label className="text-xs font-semibold text-slate-300 shrink-0">
                Nama Proyek <span className="text-slate-500 font-normal">(Opsional):</span>
              </label>
              <input
                type="text"
                value={localProjectLabel}
                onChange={(e) => setLocalProjectLabel(e.target.value)}
                placeholder="Mis. BugScoutWeb / Smeck Hooligan (kosongkan = deteksi otomatis dari package.json / .env)"
                className="flex-1 rounded-lg bg-slate-900 border border-slate-700/80 px-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-emerald-400 transition"
              />
            </div>

            {localProgress && (
              <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/35 px-4 py-3 text-xs text-emerald-200 flex flex-wrap items-center justify-between gap-2">
                <span className="flex items-center gap-2 font-semibold">
                  <Loader2 className="h-4 w-4 animate-spin text-emerald-400" />
                  Memindai: <code className="text-cyan-200">{localProgress.currentFile}</code>
                </span>
                <span className="font-mono">
                  {localProgress.filesScanned} file •{' '}
                  {localProgress.linesScanned.toLocaleString('id-ID')} baris
                </span>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-[11px] text-slate-400 pt-1">
              <div className="rounded-xl bg-slate-950/75 border border-slate-800 px-3.5 py-2.5 flex items-center gap-2">
                <Zap className="h-4 w-4 text-emerald-400 shrink-0" />
                <span>Instan tanpa upload file sumber</span>
              </div>
              <div className="rounded-xl bg-slate-950/75 border border-slate-800 px-3.5 py-2.5 flex items-center gap-2">
                <Lock className="h-4 w-4 text-cyan-400 shrink-0" />
                <span>Source code 100% tetap di laptop Anda</span>
              </div>
              <div className="rounded-xl bg-slate-950/75 border border-slate-800 px-3.5 py-2.5 flex items-center gap-2">
                <PackageCheck className="h-4 w-4 text-indigo-400 shrink-0" />
                <span>Cek CVE npm/Composer + simpan riwayat</span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* PANEL 3: RIWAYAT AUDIT KODINGAN (MARIADB) */}
      {sourceMode === 'history' && (
        <div className="glass-panel p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-white flex items-center gap-2">
                <History className="h-4 w-4 text-indigo-400" />
                Riwayat Audit Kodingan Tersimpan ({historyList.length})
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Klik salah satu riwayat untuk langsung membuka kembali laporan lengkap, CVE, dan PDF-nya.
              </p>
            </div>
            {historyList.length > 0 && (
              <button
                type="button"
                onClick={handleClearAllHistory}
                className="btn-danger text-xs py-1.5 px-3 shrink-0"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Hapus Semua Riwayat
              </button>
            )}
          </div>

          {loadingHistory ? (
            <div className="text-xs text-slate-400 py-4">Memuat riwayat audit SAST...</div>
          ) : historyList.length === 0 ? (
            <div className="rounded-xl bg-slate-950/70 border border-slate-800 p-8 text-center text-xs text-slate-400">
              Belum ada riwayat audit kodingan tersimpan. Jalankan audit pertama di tab{' '}
              <strong>Server MSS</strong> atau <strong>Folder Lokal Laptop</strong>.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {historyList.map((item) => {
                const nameParts = String(item.project_name || '').split(' / ');
                const hasParentAndSub = nameParts.length >= 2;
                const displayTitle = hasParentAndSub
                  ? nameParts.slice(1).join(' / ')
                  : item.project_name;
                const parentProjectName = hasParentAndSub ? nameParts[0] : null;
                const cleanPathSubtitle = String(item.project_path || '')
                  .replace(/^Lokal Laptop:\s*/i, '')
                  .replace(/^\/host-www\//i, '/var/www/');

                return (
                  <div
                    key={item.id}
                    onClick={() => handleOpenHistoryItem(item.id)}
                    className={`rounded-xl border p-4 cursor-pointer transition flex items-center justify-between gap-3 ${
                      audit?.runId === item.id
                        ? 'bg-indigo-500/15 border-indigo-400/60'
                        : 'bg-slate-950/75 border-slate-800 hover:border-cyan-500/40'
                    }`}
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-bold text-sm text-white truncate">
                          {displayTitle}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                            item.source_type === 'local_laptop'
                              ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35'
                              : 'bg-cyan-500/15 text-cyan-300 border-cyan-500/35'
                          }`}
                        >
                          {item.source_type === 'local_laptop' ? 'Lokal' : 'Server'}
                        </span>
                      </div>

                      {/* Keterangan Nama Proyek Induk / Lokasi Folder di bawah judul agar tidak bingung backend/frontend milik proyek mana */}
                      <div className="flex items-center gap-1.5 text-[11px] text-cyan-300/90 font-medium truncate">
                        <FolderOpen className="h-3 w-3 shrink-0 text-cyan-400" />
                        {parentProjectName ? (
                          <span className="truncate">
                            Proyek: <strong className="text-cyan-200">{parentProjectName}</strong>
                          </span>
                        ) : (
                          <span className="truncate text-slate-300">{cleanPathSubtitle}</span>
                        )}
                      </div>

                      <div className="text-[11px] text-slate-400 flex flex-wrap items-center gap-2">
                        <span>{item.total_findings} celah kode</span>
                        <span>•</span>
                        <span className={item.cve_count > 0 ? 'text-rose-300 font-semibold' : 'text-emerald-400'}>
                          {item.cve_count} CVE
                        </span>
                        {item.comparison?.resolvedCount > 0 && (
                          <>
                            <span>•</span>
                            <span className="text-emerald-300 font-semibold">
                              ✓ {item.comparison.resolvedCount} Diperbaiki
                            </span>
                          </>
                        )}
                      </div>
                      <div className="text-[10px] font-mono text-slate-500">
                        #{item.id} • {new Date(item.created_at).toLocaleString('id-ID')}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <GradeBadge grade={item.grade} score={item.score} size="sm" />
                      <button
                        type="button"
                        onClick={(e) => handleDeleteHistoryItem(e, item.id)}
                        className="p-2 rounded-lg text-slate-500 hover:text-rose-300 hover:bg-rose-500/10"
                        title="Hapus riwayat"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* LIVE 4-STAGE DEEP SAST PROGRESS PANEL */}
      {scanning && (
        <div className="neon-frame">
          <div className="rounded-[1.2rem] bg-slate-900/95 p-6 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-3.5">
                <div className="h-12 w-12 rounded-2xl bg-cyan-500/15 border border-cyan-400/40 flex items-center justify-center shrink-0">
                  <Radar
                    className="h-6 w-6 text-cyan-400 animate-spin"
                    style={{ animationDuration: '2.6s' }}
                  />
                </div>
                <div>
                  <div className="text-[11px] font-bold uppercase tracking-wider text-cyan-400">
                    Deep Audit Kodingan &amp; CVE (SAST Pro v5.0)
                  </div>
                  <div className="text-base font-extrabold text-white mt-0.5">
                    Menganalisis Source Code, Paket CVE &amp; Perbandingan Riwayat
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-3 self-start sm:self-center">
                <div className="rounded-xl bg-slate-950 border border-slate-800 px-3 py-1.5 text-center">
                  <div className="text-[10px] uppercase text-slate-500">Durasi</div>
                  <div className="text-sm font-mono font-bold text-cyan-300">
                    00:{String(auditElapsed).padStart(2, '0')}
                  </div>
                </div>
                <span className="font-mono text-lg font-black text-emerald-300">{auditPct}%</span>
              </div>
            </div>

            <div className="h-2.5 w-full rounded-full bg-slate-950 border border-slate-800 overflow-hidden">
              <div
                className="h-full rounded-full bg-gradient-to-r from-cyan-400 via-sky-400 to-emerald-400 transition-all duration-500"
                style={{ width: `${auditPct}%` }}
              />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
              {SAST_STAGES.map((label, idx) => {
                const done = idx < auditStage;
                const active = idx === auditStage;
                return (
                  <div
                    key={label}
                    className={`flex items-center gap-2.5 rounded-xl px-3.5 py-2.5 text-xs border transition ${
                      active
                        ? 'bg-cyan-500/10 border-cyan-500/40 text-cyan-100'
                        : done
                        ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-200'
                        : 'bg-slate-950/60 border-slate-800/80 text-slate-500'
                    }`}
                  >
                    {done ? (
                      <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
                    ) : active ? (
                      <Loader2 className="h-4 w-4 text-cyan-400 animate-spin shrink-0" />
                    ) : (
                      <span className="h-4 w-4 rounded-full border border-slate-700 shrink-0" />
                    )}
                    <span className="truncate">{label}</span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {error && (
        <div className="rounded-xl bg-rose-500/15 border border-rose-500/40 px-4 py-3 text-xs text-rose-300">
          {error}
        </div>
      )}

      {/* HASIL AUDIT KODINGAN & CVE */}
      {audit && (
        <div className="space-y-6">
          {/* Summary Row */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <div className="lg:col-span-4 glass-panel p-6 flex flex-col items-center justify-center">
              <SecurityGauge
                score={audit.summary.score}
                grade={audit.summary.grade}
                size={150}
              />
            </div>

            <div className="lg:col-span-8 glass-panel p-6 flex flex-col justify-between gap-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <h2 className="text-lg font-extrabold text-white">{audit.projectName}</h2>
                    <span
                      className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold border ${
                        audit.sourceType === 'local_laptop'
                          ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35'
                          : 'bg-cyan-500/15 text-cyan-300 border-cyan-500/35'
                      }`}
                    >
                      {audit.sourceType === 'local_laptop' ? (
                        <>
                          <Laptop className="h-3 w-3" /> Lokal Laptop
                        </>
                      ) : (
                        <>
                          <Server className="h-3 w-3" /> Server MSS
                        </>
                      )}
                    </span>
                    {audit.runId && (
                      <span className="px-2 py-0.5 rounded-md text-[10px] font-mono bg-indigo-500/15 text-indigo-200 border border-indigo-500/30">
                        Tersimpan #{audit.runId}
                      </span>
                    )}
                  </div>
                  <p className="text-xs font-mono text-slate-400 break-all mt-0.5">
                    {audit.projectPath}
                  </p>
                  <p className="text-xs text-cyan-300 mt-1">
                    {audit.summary.filesScanned} file sumber asli •{' '}
                    {audit.summary.linesScanned.toLocaleString('id-ID')} baris kode •{' '}
                    {audit.summary.cveCheckedCount || 0} paket dicek CVE
                    {Number(audit.summary.skippedCompiledFiles || 0) > 0 && (
                      <span className="text-emerald-300">
                        {' '}
                        • {audit.summary.skippedCompiledFiles} bundle dilewati
                      </span>
                    )}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={handleDownloadPdf}
                  disabled={downloadingPdf}
                  className="btn-primary text-xs shrink-0"
                >
                  <Download className="h-4 w-4" />
                  {downloadingPdf ? 'Menyiapkan PDF...' : 'Download PDF + Prompt AI'}
                </button>
              </div>

              {/* Perbandingan dengan Audit SAST Sebelumnya */}
              {comparison?.previousRunId && (
                <div className="rounded-xl bg-slate-950/75 border border-slate-800 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="text-slate-300 font-semibold flex items-center gap-1.5">
                    <GitCompare className="h-4 w-4 text-cyan-400" />
                    Perbandingan vs Audit #{comparison.previousRunId} (Skor {comparison.previousScore}):
                  </span>
                  <div className="flex flex-wrap items-center gap-2 font-bold">
                    <span className="text-rose-300">{comparison.newCount} Baru</span>
                    <span className="text-amber-300">{comparison.existingCount} Masih Ada</span>
                    <span className="text-emerald-300">✓ {comparison.resolvedCount} Diperbaiki</span>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
                {[
                  { key: 'critical', label: 'Critical', val: audit.summary.severityBreakdown.critical, cls: 'border-rose-500/35 bg-rose-500/10 text-rose-300' },
                  { key: 'high', label: 'High', val: audit.summary.severityBreakdown.high, cls: 'border-orange-500/35 bg-orange-500/10 text-orange-300' },
                  { key: 'medium', label: 'Medium', val: audit.summary.severityBreakdown.medium, cls: 'border-amber-500/35 bg-amber-500/10 text-amber-300' },
                  { key: 'low', label: 'Low', val: audit.summary.severityBreakdown.low, cls: 'border-sky-500/35 bg-sky-500/10 text-sky-300' },
                ].map((c) => (
                  <button
                    key={c.key}
                    type="button"
                    onClick={() => {
                      setSeverityFilter(c.key);
                      setActiveTab('findings');
                    }}
                    className={`rounded-xl border p-3 text-left transition hover:scale-[1.02] ${c.cls}`}
                  >
                    <div className="text-[10px] font-bold uppercase opacity-85">{c.label}</div>
                    <div className="text-xl font-black mt-0.5">{c.val}</div>
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => setActiveTab('cve')}
                  className="rounded-xl border border-fuchsia-500/35 bg-fuchsia-500/10 text-fuchsia-200 p-3 text-left transition hover:scale-[1.02]"
                >
                  <div className="text-[10px] font-bold uppercase opacity-85">CVE Paket</div>
                  <div className="text-xl font-black mt-0.5">{cveVulns.length}</div>
                </button>
              </div>
            </div>
          </div>

          {/* Tabs: Lokasi Celah Kode | Paket Rentan CVE | Master Prompt AI */}
          <div className="flex flex-wrap gap-2 border-b border-slate-800 pb-3">
            <button
              type="button"
              onClick={() => setActiveTab('findings')}
              className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold border transition ${
                activeTab === 'findings'
                  ? 'bg-cyan-500/20 border-cyan-400/50 text-cyan-200'
                  : 'bg-slate-900/60 border-slate-800 text-slate-400 hover:text-white'
              }`}
            >
              <FileWarning className="h-4 w-4" />
              Celah Kodingan ({findings.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('cve')}
              className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold border transition ${
                activeTab === 'cve'
                  ? 'bg-fuchsia-500/20 border-fuchsia-400/50 text-fuchsia-200'
                  : 'bg-slate-900/60 border-slate-800 text-slate-400 hover:text-white'
              }`}
            >
              <PackageCheck className="h-4 w-4" />
              Paket Rentan CVE ({cveVulns.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('prompt')}
              className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold border transition ${
                activeTab === 'prompt'
                  ? 'bg-indigo-500/20 border-indigo-400/50 text-indigo-200'
                  : 'bg-slate-900/60 border-slate-800 text-slate-400 hover:text-white'
              }`}
            >
              <Wand2 className="h-4 w-4" />
              Master Prompt Perbaikan AI
            </button>
          </div>

          {/* TAB: MASTER PROMPT */}
          {activeTab === 'prompt' && (
            <AiFixPromptBox
              prompt={audit.aiFixPrompt}
              title={`Master Prompt Perbaikan Kodingan & CVE — ${audit.projectName}`}
            />
          )}

          {/* TAB: PAKET RENTAN CVE (OSV.DEV) */}
          {activeTab === 'cve' && (
            <div className="space-y-4">
              <div className="glass-panel p-4 flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="text-slate-300">
                  Total <strong className="text-cyan-300">{audit.cveAudit?.checkedCount || 0}</strong>{' '}
                  paket dari <code className="text-slate-200">package.json</code> /{' '}
                  <code className="text-slate-200">composer.lock</code> diperiksa ke database{' '}
                  <strong>Google OSV.dev</strong> (100% gratis).
                </span>
                {audit.cveAudit?.warning && (
                  <span className="text-amber-300">{audit.cveAudit.warning}</span>
                )}
              </div>

              {cveVulns.length === 0 ? (
                <div className="glass-panel p-10 text-center space-y-2">
                  <PackageCheck className="h-10 w-10 text-emerald-400 mx-auto" />
                  <div className="text-base font-bold text-white">
                    Tidak ditemukan paket CVE rentan!
                  </div>
                  <p className="text-xs text-slate-400">
                    Seluruh dependensi npm/Composer yang diperiksa aman dari catatan CVE aktif di OSV.dev.
                  </p>
                </div>
              ) : (
                <div className="space-y-4">
                  {cveVulns.map((c) => (
                    <div key={`${c.package_name}-${c.id}`} className="glass-panel-hover p-5 space-y-3">
                      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                        <div className="space-y-1.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <SeverityBadge severity={c.severity} />
                            <span className="px-2.5 py-0.5 rounded-md text-xs font-mono font-bold bg-fuchsia-500/20 text-fuchsia-200 border border-fuchsia-500/35">
                              {c.cve_id}
                            </span>
                            <span className="px-2 py-0.5 rounded-md text-[11px] font-mono bg-slate-800 text-slate-300 border border-slate-700">
                              {c.ecosystem} • {c.manifest}
                            </span>
                          </div>
                          <h3 className="text-base font-extrabold text-white">
                            {c.package_name}{' '}
                            <span className="font-mono text-rose-300">v{c.installed_version}</span>
                            {c.fixed_version && (
                              <span className="font-mono text-emerald-300 text-sm">
                                {' '}
                                → aman di v{c.fixed_version}
                              </span>
                            )}
                          </h3>
                          <p className="text-xs text-slate-300 leading-relaxed">{c.summary}</p>
                        </div>

                        {c.reference_url && (
                          <a
                            href={c.reference_url}
                            target="_blank"
                            rel="noreferrer"
                            className="btn-secondary text-xs py-1.5 px-3 shrink-0"
                          >
                            Detail CVE <ExternalLink className="h-3.5 w-3.5" />
                          </a>
                        )}
                      </div>

                      <div className="rounded-xl bg-slate-950 border border-emerald-500/30 px-4 py-2.5 flex items-center justify-between gap-3">
                        <code className="text-xs font-mono text-emerald-300 break-all">
                          {c.update_command}
                        </code>
                        <button
                          type="button"
                          onClick={() => handleCopyCmd(c.id, c.update_command)}
                          className="btn-secondary text-[11px] py-1 px-2.5 shrink-0"
                        >
                          {copiedCmdId === c.id ? (
                            <>
                              <Check className="h-3.5 w-3.5 text-emerald-400" /> Tersalin
                            </>
                          ) : (
                            <>
                              <Copy className="h-3.5 w-3.5" /> Salin
                            </>
                          )}
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* TAB: LOKASI CELAH KODINGAN */}
          {activeTab === 'findings' && (
            <div className="space-y-4">
              {/* Filter bar */}
              <div className="glass-panel p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="relative flex-1 max-w-md">
                  <Search className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    placeholder="Cari nama file, celah, atau OWASP..."
                    className="input-field pl-10 py-2 text-xs"
                  />
                </div>
                <div className="flex flex-wrap gap-2">
                  {['all', 'critical', 'high', 'medium', 'low'].map((sev) => (
                    <button
                      key={sev}
                      type="button"
                      onClick={() => setSeverityFilter(sev)}
                      className={`px-3 py-1.5 rounded-lg text-[11px] font-bold uppercase border transition ${
                        severityFilter === sev
                          ? 'bg-cyan-500/20 border-cyan-400 text-cyan-200'
                          : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-white'
                      }`}
                    >
                      {sev === 'all' ? 'Semua' : sev}
                    </button>
                  ))}
                </div>
              </div>

              {filteredFindings.length === 0 ? (
                <div className="glass-panel p-10 text-center space-y-2">
                  <ShieldCheck className="h-10 w-10 text-emerald-400 mx-auto" />
                  <div className="text-base font-bold text-white">
                    Tidak ada celah kodingan pada filter ini!
                  </div>
                  <p className="text-xs text-slate-400">
                    Kodingan bersih dari {LOCAL_SAST_RULES.length} aturan Taint-Aware OWASP.
                  </p>
                </div>
              ) : (
                filteredFindings.map((f) => (
                  <div key={f.id} className="glass-panel-hover p-6 space-y-4">
                    <div className="space-y-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <SeverityBadge severity={f.severity} />
                        <OwaspBadge owasp={f.owasp_category} />
                        {f.diff_status && <DiffStatusBadge status={f.diff_status} />}
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md text-xs font-mono bg-cyan-500/15 text-cyan-200 border border-cyan-500/30">
                          <Code2 className="h-3.5 w-3.5" />
                          {f.file_path} : Baris {f.line_number}
                        </span>
                      </div>
                      <h3 className="text-base font-bold text-white">{f.title}</h3>
                    </div>

                    <div className="rounded-xl overflow-hidden border border-rose-500/30 bg-slate-950">
                      <div className="px-3.5 py-2 bg-rose-950/40 border-b border-rose-500/20 text-[11px] font-mono text-rose-200 flex items-center justify-between">
                        <span>Lokasi Kode Rentan: {f.file_path}</span>
                        <span>Baris {f.line_number}</span>
                      </div>
                      <pre className="p-3.5 text-xs font-mono text-slate-200 overflow-x-auto leading-relaxed">
                        {f.code_context}
                      </pre>
                    </div>

                    <div className="rounded-xl bg-slate-950/70 border border-slate-800 p-4 text-xs">
                      <div className="font-semibold text-emerald-300 mb-1">Cara Memperbaiki:</div>
                      <p className="text-slate-300 leading-relaxed">{f.remediation}</p>
                    </div>

                    {f.safe_example && (
                      <CodeSnippetBox label="Contoh Kodingan Aman" code={f.safe_example} />
                    )}

                    {f.ai_fix_prompt && (
                      <AiFixPromptBox
                        prompt={f.ai_fix_prompt}
                        title={`Prompt AI untuk ${f.file_path} (Baris ${f.line_number})`}
                        compact
                      />
                    )}
                  </div>
                ))
              )}

              {/* Daftar Temuan yang SUDAH DIPERBAIKI dibanding Audit SAST Sebelumnya */}
              {resolvedFindings.length > 0 && (
                <div className="glass-panel p-5 border-emerald-500/40 bg-emerald-950/15 space-y-3">
                  <div className="text-sm font-extrabold text-emerald-300 flex items-center gap-2">
                    <ShieldCheck className="h-5 w-5" />
                    SUDAH DIPERBAIKI SEJAK AUDIT SEBELUMNYA ({resolvedFindings.length} ITEM)
                  </div>
                  <div className="space-y-2">
                    {resolvedFindings.map((rf, idx) => (
                      <div
                        key={idx}
                        className="rounded-xl bg-slate-950/70 border border-emerald-500/30 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
                      >
                        <span className="text-emerald-200 font-semibold line-through decoration-emerald-400/70">
                          {rf.title}
                        </span>
                        <span className="font-mono text-emerald-300/80 text-[11px]">
                          {rf.file_path}:{rf.line_number} ✓
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
