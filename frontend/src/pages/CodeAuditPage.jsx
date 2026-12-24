import React, { useEffect, useRef, useState } from 'react';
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
} from 'lucide-react';
import { api } from '../services/api.js';
import {
  LOCAL_SAST_RULES,
  scanLocalDirectoryHandle,
  scanLocalFileList,
} from '../utils/localSastEngine.js';
import SecurityGauge from '../components/common/SecurityGauge.jsx';
import { OwaspBadge, SeverityBadge } from '../components/common/SeverityBadge.jsx';
import CodeSnippetBox from '../components/common/CodeSnippetBox.jsx';
import AiFixPromptBox from '../components/scan/AiFixPromptBox.jsx';

export default function CodeAuditPage() {
  const [sourceMode, setSourceMode] = useState('server'); // 'server' | 'local'
  const [workspaces, setWorkspaces] = useState([]);
  const [baseDir, setBaseDir] = useState('/var/www');
  const [projectPath, setProjectPath] = useState('');
  const [scanning, setScanning] = useState(false);
  const [localProgress, setLocalProgress] = useState(null);
  const [downloadingPdf, setDownloadingPdf] = useState(false);
  const [audit, setAudit] = useState(null);
  const [error, setError] = useState(null);

  const [activeTab, setActiveTab] = useState('findings');
  const [severityFilter, setSeverityFilter] = useState('all');
  const [searchTerm, setSearchTerm] = useState('');
  const folderInputRef = useRef(null);

  useEffect(() => {
    api
      .getCodeAuditWorkspaces()
      .then((res) => {
        setWorkspaces(res.workspaces || []);
        if (res.baseDir) setBaseDir(res.baseDir);
        if (res.currentProject) setProjectPath(res.currentProject);
      })
      .catch(() => {});
  }, []);

  async function handleRunServerAudit(e, overridePath = null) {
    if (e) e.preventDefault();
    const targetPath = (overridePath ?? projectPath).trim();
    if (!targetPath) return;
    if (overridePath) setProjectPath(overridePath);

    setScanning(true);
    setLocalProgress(null);
    setError(null);
    try {
      const res = await api.runCodeAudit(targetPath);
      setAudit(res.audit);
      setActiveTab('findings');
      setSeverityFilter('all');
    } catch (err) {
      setError(err.message);
    } finally {
      setScanning(false);
    }
  }

  async function handlePickLocalFolder() {
    setError(null);

    // Chrome / Edge modern: File System Access API (langsung buka folder lokal tanpa upload!)
    if (typeof window.showDirectoryPicker === 'function') {
      try {
        const dirHandle = await window.showDirectoryPicker({ mode: 'read' });
        setScanning(true);
        setLocalProgress({ filesScanned: 0, linesScanned: 0, currentFile: 'Membuka folder...' });
        const result = await scanLocalDirectoryHandle(dirHandle, (prog) => {
          setLocalProgress(prog);
        });
        setAudit(result);
        setActiveTab('findings');
        setSeverityFilter('all');
      } catch (err) {
        if (err?.name !== 'AbortError') {
          setError(err.message || 'Gagal membaca folder lokal laptop.');
        }
      } finally {
        setScanning(false);
        setLocalProgress(null);
      }
      return;
    }

    // Fallback untuk Firefox / browser lain (tetap 100% di browser, tanpa upload!)
    folderInputRef.current?.click();
  }

  async function handleFallbackFolderInput(e) {
    const files = e.target.files;
    if (!files || !files.length) return;
    setScanning(true);
    setError(null);
    setLocalProgress({ filesScanned: 0, linesScanned: 0, currentFile: 'Memindai folder lokal...' });
    try {
      const result = await scanLocalFileList(files, (prog) => setLocalProgress(prog));
      setAudit(result);
      setActiveTab('findings');
      setSeverityFilter('all');
    } catch (err) {
      setError(err.message || 'Gagal memindai folder lokal.');
    } finally {
      setScanning(false);
      setLocalProgress(null);
      e.target.value = '';
    }
  }

  async function handleDownloadPdf() {
    if (!audit) return;
    setDownloadingPdf(true);
    try {
      if (audit.sourceType === 'local_laptop') {
        await api.downloadCodeAuditPdf(null, audit);
      } else {
        await api.downloadCodeAuditPdf(audit.projectPath, null);
      }
    } finally {
      setDownloadingPdf(false);
    }
  }

  const findings = audit?.findings || [];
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
            Audit Celah Kodingan (SAST Pro)
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            Pindai proyek yang ter-hosting di <strong>Server MSS (/var/www/)</strong> atau langsung
            pilih <strong>Folder Lokal Laptop</strong> (instan di browser, tanpa upload!).
          </p>
        </div>

        <div className="inline-flex items-center gap-1.5 text-xs text-cyan-300 bg-cyan-500/10 border border-cyan-500/30 px-3 py-1.5 rounded-full self-start">
          <ShieldCheck className="h-3.5 w-3.5" />
          {LOCAL_SAST_RULES.length} Aturan OWASP Pro • Maks 1.500 File
        </div>
      </div>

      {/* Dual-Mode Source Selector: Server MSS (/var/www/) vs Folder Lokal Laptop */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <button
          type="button"
          onClick={() => setSourceMode('server')}
          className={`flex items-start gap-3.5 p-4 rounded-2xl border text-left transition ${
            sourceMode === 'server'
              ? 'bg-cyan-500/12 border-cyan-400/70 ring-1 ring-cyan-400/30 shadow-lg shadow-cyan-950/40'
              : 'bg-slate-900/70 border-slate-800 hover:border-slate-700'
          }`}
        >
          <div
            className={`p-2.5 rounded-xl shrink-0 ${
              sourceMode === 'server'
                ? 'bg-cyan-400/20 text-cyan-300'
                : 'bg-slate-800 text-slate-400'
            }`}
          >
            <Server className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <div className="text-sm font-extrabold text-white flex items-center gap-2 flex-wrap">
              <span>Server MSS (/var/www/)</span>
              <span className="px-2 py-0.5 rounded-md text-[10px] font-mono bg-cyan-500/20 text-cyan-200">
                {workspaces.length} Proyek
              </span>
            </div>
            <p className="text-xs text-slate-400 mt-1">
              Pindai langsung folder proyek website yang sudah ter-hosting di Server MSS.
            </p>
          </div>
        </button>

        <button
          type="button"
          onClick={() => setSourceMode('local')}
          className={`flex items-start gap-3.5 p-4 rounded-2xl border text-left transition ${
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
            <div className="text-sm font-extrabold text-white flex items-center gap-2 flex-wrap">
              <span>Folder Lokal Laptop Anda</span>
              <span className="px-2 py-0.5 rounded-md text-[10px] font-mono bg-emerald-500/20 text-emerald-200">
                Instan • Tanpa Upload
              </span>
            </div>
            <p className="text-xs text-slate-400 mt-1">
              Pilih folder mana saja di laptop (mis. <code className="text-emerald-300">E:\projeck_web\...</code>) — dipindai lokal 1–2 detik!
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
                    Proyek Terdeteksi di {isHostMount ? 'Server MSS (/var/www/)' : baseDir} (
                    {workspaces.length}):
                  </span>
                  <span className="text-cyan-400/80 normal-case font-normal">
                    Klik salah satu folder untuk langsung audit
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

      {/* PANEL 2: FOLDER LOKAL LAPTOP (INSTAN — ZERO UPLOAD!) */}
      {sourceMode === 'local' && (
        <div className="relative rounded-2xl p-[1px] bg-gradient-to-br from-emerald-500/50 via-cyan-500/40 to-indigo-500/40 shadow-xl">
          <div className="rounded-2xl bg-slate-900/95 p-6 sm:p-7 space-y-5">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-5">
              <div className="space-y-2">
                <div className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-300">
                  <Zap className="h-4 w-4" />
                  PEMINDAIAN LOKAL 100% DI BROWSER — TANPA UPLOAD FILE!
                </div>
                <h2 className="text-lg sm:text-xl font-extrabold text-white">
                  Pilih Folder Proyek Langsung dari Laptop Anda
                </h2>
                <p className="text-xs text-slate-400 max-w-2xl leading-relaxed">
                  Arahkan ke folder mana saja di laptop Anda (misalnya{' '}
                  <code className="text-emerald-300">E:\projeck_web\proyek_baru</code>). Browser
                  otomatis melewati <code className="text-slate-300">node_modules</code>,{' '}
                  <code className="text-slate-300">vendor</code>, dan{' '}
                  <code className="text-slate-300">.git</code> lalu menjalankan{' '}
                  <strong>{LOCAL_SAST_RULES.length} Aturan OWASP</strong> langsung dalam 1–2 detik.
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

              {/* Fallback input webkitdirectory untuk browser non-Chromium */}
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
                <span>Selesai dalam ±1–2 detik tanpa proses upload</span>
              </div>
              <div className="rounded-xl bg-slate-950/75 border border-slate-800 px-3.5 py-2.5 flex items-center gap-2">
                <Lock className="h-4 w-4 text-cyan-400 shrink-0" />
                <span>Source code tetap 100% di laptop Anda (privat)</span>
              </div>
              <div className="rounded-xl bg-slate-950/75 border border-slate-800 px-3.5 py-2.5 flex items-center gap-2">
                <Download className="h-4 w-4 text-indigo-400 shrink-0" />
                <span>Tetap bisa Download PDF &amp; Prompt Perbaikan AI</span>
              </div>
            </div>
          </div>
        </div>
      )}

      {error && (
        <div className="rounded-xl bg-rose-500/15 border border-rose-500/40 px-4 py-3 text-xs text-rose-300">
          {error}
        </div>
      )}

      {/* HASIL AUDIT KODINGAN */}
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
                          <Server className="h-3 w-3" /> Server MSS (/var/www/)
                        </>
                      )}
                    </span>
                  </div>
                  <p className="text-xs font-mono text-slate-400 break-all mt-0.5">
                    {audit.projectPath}
                  </p>
                  <p className="text-xs text-cyan-300 mt-1">
                    {audit.summary.filesScanned} file dipindai •{' '}
                    {audit.summary.linesScanned.toLocaleString('id-ID')} baris kode dianalisis •{' '}
                    {audit.rulesCount || LOCAL_SAST_RULES.length} aturan OWASP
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

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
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
                    className={`rounded-xl border p-3.5 text-left transition hover:scale-[1.02] ${c.cls}`}
                  >
                    <div className="text-[11px] font-bold uppercase opacity-85">{c.label}</div>
                    <div className="text-2xl font-black mt-1">{c.val}</div>
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Tabs: Daftar Celah Kodingan | Master Prompt AI */}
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
              Lokasi Celah di Kodingan ({findings.length})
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
              Master Prompt Perbaikan AI (Siap-Salin)
            </button>
          </div>

          {activeTab === 'prompt' ? (
            <AiFixPromptBox
              prompt={audit.aiFixPrompt}
              title={`Master Prompt Perbaikan Kodingan — ${audit.projectName}`}
            />
          ) : (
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
                    Kodingan terlihat bersih dari {LOCAL_SAST_RULES.length} pola kerentanan statis
                    OWASP yang diperiksa.
                  </p>
                </div>
              ) : (
                filteredFindings.map((f) => (
                  <div key={f.id} className="glass-panel-hover p-6 space-y-4">
                    <div className="space-y-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <SeverityBadge severity={f.severity} />
                        <OwaspBadge owasp={f.owasp_category} />
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md text-xs font-mono bg-cyan-500/15 text-cyan-200 border border-cyan-500/30">
                          <Code2 className="h-3.5 w-3.5" />
                          {f.file_path} : Baris {f.line_number}
                        </span>
                      </div>
                      <h3 className="text-base font-bold text-white">{f.title}</h3>
                    </div>

                    {/* Potongan kode di file */}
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
            </div>
          )}
        </div>
      )}
    </div>
  );
}
