import React, { useEffect, useState } from 'react';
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
} from 'lucide-react';
import { api } from '../services/api.js';
import SecurityGauge from '../components/common/SecurityGauge.jsx';
import { OwaspBadge, SeverityBadge } from '../components/common/SeverityBadge.jsx';
import CodeSnippetBox from '../components/common/CodeSnippetBox.jsx';
import AiFixPromptBox from '../components/scan/AiFixPromptBox.jsx';

export default function CodeAuditPage() {
  const [workspaces, setWorkspaces] = useState([]);
  const [projectPath, setProjectPath] = useState('');
  const [scanning, setScanning] = useState(false);
  const [downloadingPdf, setDownloadingPdf] = useState(false);
  const [audit, setAudit] = useState(null);
  const [error, setError] = useState(null);

  const [activeTab, setActiveTab] = useState('findings');
  const [severityFilter, setSeverityFilter] = useState('all');
  const [searchTerm, setSearchTerm] = useState('');

  useEffect(() => {
    api
      .getCodeAuditWorkspaces()
      .then((res) => {
        setWorkspaces(res.workspaces || []);
        if (res.currentProject) {
          setProjectPath(res.currentProject);
        }
      })
      .catch(() => {});
  }, []);

  async function handleRunAudit(e, overridePath = null) {
    if (e) e.preventDefault();
    const targetPath = (overridePath ?? projectPath).trim();
    if (!targetPath) return;
    if (overridePath) setProjectPath(overridePath);

    setScanning(true);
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

  async function handleDownloadPdf() {
    if (!audit?.projectPath) return;
    setDownloadingPdf(true);
    try {
      await api.downloadCodeAuditPdf(audit.projectPath);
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

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-white flex items-center gap-2.5">
            <FileCode2 className="h-7 w-7 text-cyan-400" />
            Audit Celah Kodingan (SAST)
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            Pindai folder source code proyek website Anda sendiri (PHP, Laravel, Node.js, React,
            Python, .env) untuk menemukan <strong>file & nomor baris</strong> yang memiliki celah
            SQLi, XSS, hardcoded secret, eval, CORS, dan lainnya.
          </p>
        </div>

        <div className="inline-flex items-center gap-1.5 text-xs text-cyan-300 bg-cyan-500/10 border border-cyan-500/30 px-3 py-1.5 rounded-full self-start">
          <ShieldCheck className="h-3.5 w-3.5" />
          16 Aturan OWASP • Read-Only Aman
        </div>
      </div>

      {/* Form Pilih Folder Proyek */}
      <div className="neon-frame">
        <form
          onSubmit={handleRunAudit}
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
                placeholder="Contoh: E:\projeck_web\website-lain"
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
                  <Loader2 className="h-4 w-4 animate-spin" /> Memindai Kodingan...
                </>
              ) : (
                <>
                  <Play className="h-4 w-4 fill-slate-950" /> Audit Kodingan Sekarang
                </>
              )}
            </button>
          </div>

          {/* Quick-Select Proyek Lain di E:\projeck_web */}
          {workspaces.length > 0 && (
            <div className="space-y-2 pt-1">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Pilih Cepat Folder Proyek di Komputer Anda:
              </div>
              <div className="flex flex-wrap gap-2">
                {workspaces.map((ws) => (
                  <button
                    key={ws.path}
                    type="button"
                    onClick={() => handleRunAudit(null, ws.path)}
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
                  <h2 className="text-lg font-extrabold text-white">{audit.projectName}</h2>
                  <p className="text-xs font-mono text-slate-400 break-all">{audit.projectPath}</p>
                  <p className="text-xs text-cyan-300 mt-1">
                    {audit.summary.filesScanned} file dipindai •{' '}
                    {audit.summary.linesScanned.toLocaleString('id-ID')} baris kode dianalisis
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
                    Kodingan terlihat bersih dari pola kerentanan statis yang diperiksa.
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
