import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  History,
  ClipboardList,
  ArrowRight,
  StopCircle,
  Trash2,
  Eraser,
  FileCode2,
  CheckCircle2,
  AlertTriangle,
} from 'lucide-react';
import { api } from '../services/api.js';
import StatusBadge from '../components/common/StatusBadge.jsx';
import GradeBadge from '../components/common/GradeBadge.jsx';

export default function HistoryAuditPage() {
  const [scans, setScans] = useState([]);
  const [sastHistory, setSastHistory] = useState([]);
  const [logs, setLogs] = useState([]);
  const [activeTab, setActiveTab] = useState('scans'); // 'scans' | 'sast' | 'audit'
  const [loading, setLoading] = useState(true);
  const [busyAction, setBusyAction] = useState(false);
  const [feedback, setFeedback] = useState(null);

  async function loadData() {
    setLoading(true);
    try {
      const [scanRes, sastRes, logRes] = await Promise.all([
        api.listScans(),
        api.listCodeAuditHistory().catch(() => ({ history: [] })),
        api.listAuditLogs(),
      ]);
      setScans(scanRes.scans || []);
      setSastHistory(sastRes.history || []);
      setLogs(logRes.logs || []);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadData();
  }, []);

  function showNotice(type, text) {
    setFeedback({ type, text });
    setTimeout(() => setFeedback(null), 5000);
  }

  async function handleCancel(scanId) {
    await api.cancelScan(scanId);
    await loadData();
  }

  async function handleDeleteScan(scanId) {
    if (!window.confirm(`Hapus riwayat scan #${scanId} beserta seluruh file screenshotnya?`)) {
      return;
    }
    setBusyAction(true);
    try {
      const res = await api.deleteScan(scanId);
      showNotice('success', res.message || 'Riwayat scan berhasil dihapus.');
      await loadData();
    } catch (err) {
      showNotice('error', err.message);
    } finally {
      setBusyAction(false);
    }
  }

  async function handleCleanupScans(mode) {
    const label =
      mode === 'all'
        ? 'Hapus SEMUA riwayat scan (completed, gagal, batal) beserta seluruh file screenshot PNG di server?'
        : 'Hapus semua riwayat scan yang Gagal & Dibatalkan beserta screenshot sampahnya?';
    if (!window.confirm(label)) return;
    setBusyAction(true);
    try {
      const res = await api.cleanupScans(mode);
      showNotice('success', res.message);
      await loadData();
    } catch (err) {
      showNotice('error', err.message);
    } finally {
      setBusyAction(false);
    }
  }

  async function handleDeleteSast(runId) {
    if (!window.confirm(`Hapus riwayat audit kodingan #${runId}?`)) return;
    setBusyAction(true);
    try {
      await api.deleteCodeAuditHistory(runId);
      showNotice('success', `Riwayat SAST #${runId} berhasil dihapus.`);
      await loadData();
    } catch (err) {
      showNotice('error', err.message);
    } finally {
      setBusyAction(false);
    }
  }

  async function handleClearAllSast() {
    if (!window.confirm('Hapus SEMUA riwayat Audit Kodingan (SAST) dari MariaDB?')) return;
    setBusyAction(true);
    try {
      const res = await api.clearCodeAuditHistory();
      showNotice('success', res.message);
      await loadData();
    } catch (err) {
      showNotice('error', err.message);
    } finally {
      setBusyAction(false);
    }
  }

  async function handleDeleteLog(logId) {
    setBusyAction(true);
    try {
      await api.deleteAuditLog(logId);
      setLogs((prev) => prev.filter((l) => l.id !== logId));
    } catch (err) {
      showNotice('error', err.message);
    } finally {
      setBusyAction(false);
    }
  }

  async function handleClearAllLogs() {
    if (!window.confirm('Bersihkan SEMUA Audit Log aktivitas dari database?')) return;
    setBusyAction(true);
    try {
      const res = await api.clearAuditLogs();
      showNotice('success', res.message);
      await loadData();
    } catch (err) {
      showNotice('error', err.message);
    } finally {
      setBusyAction(false);
    }
  }

  const failedScansCount = scans.filter((s) => ['failed', 'cancelled'].includes(s.status)).length;

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-white">Riwayat &amp; Pembersihan Audit</h1>
          <p className="text-sm text-slate-400">
            Kelola riwayat scan URL, audit kodingan SAST, &amp; audit log. Menghapus scan juga
            otomatis menghapus file screenshot fisiknya dari disk server!
          </p>
        </div>

        <div className="inline-flex flex-wrap rounded-xl bg-slate-900 border border-slate-800 p-1 gap-1 self-start">
          <button
            type="button"
            onClick={() => setActiveTab('scans')}
            className={`px-3.5 py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition ${
              activeTab === 'scans'
                ? 'bg-cyan-500 text-slate-950 font-bold'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <History className="h-3.5 w-3.5" />
            Scan URL ({scans.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('sast')}
            className={`px-3.5 py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition ${
              activeTab === 'sast'
                ? 'bg-cyan-500 text-slate-950 font-bold'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <FileCode2 className="h-3.5 w-3.5" />
            SAST Kode ({sastHistory.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('audit')}
            className={`px-3.5 py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition ${
              activeTab === 'audit'
                ? 'bg-cyan-500 text-slate-950 font-bold'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <ClipboardList className="h-3.5 w-3.5" />
            Audit Log ({logs.length})
          </button>
        </div>
      </div>

      {feedback && (
        <div
          className={`rounded-xl px-4 py-3 text-xs border flex items-center gap-2 ${
            feedback.type === 'success'
              ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-200'
              : 'bg-rose-500/15 border-rose-500/40 text-rose-200'
          }`}
        >
          {feedback.type === 'success' ? (
            <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
          ) : (
            <AlertTriangle className="h-4 w-4 text-rose-400 shrink-0" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      {loading ? (
        <div className="text-sm text-slate-400">Memuat riwayat...</div>
      ) : activeTab === 'scans' ? (
        <div className="space-y-3">
          {/* Bulk Cleanup Bar — Scan URL */}
          {scans.length > 0 && (
            <div className="glass-panel px-4 py-3 flex flex-wrap items-center justify-between gap-3">
              <span className="text-xs text-slate-400">
                Menghapus riwayat scan juga otomatis membersihkan folder screenshot PNG di server.
              </span>
              <div className="flex flex-wrap items-center gap-2">
                {failedScansCount > 0 && (
                  <button
                    type="button"
                    disabled={busyAction}
                    onClick={() => handleCleanupScans('failed')}
                    className="btn-secondary text-xs py-1.5 px-3 text-amber-200 border-amber-500/35 hover:bg-amber-500/15"
                  >
                    <Eraser className="h-3.5 w-3.5 text-amber-400" />
                    Hapus Scan Gagal ({failedScansCount})
                  </button>
                )}
                <button
                  type="button"
                  disabled={busyAction}
                  onClick={() => handleCleanupScans('all')}
                  className="btn-danger text-xs py-1.5 px-3"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Bersihkan Semua Riwayat Scan
                </button>
              </div>
            </div>
          )}

          <div className="glass-panel overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-950/60 text-xs uppercase text-slate-400 border-b border-slate-800">
                  <tr>
                    <th className="px-6 py-3">Scan ID &amp; Domain</th>
                    <th className="px-4 py-3">Mode</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">Skor</th>
                    <th className="px-4 py-3">Waktu</th>
                    <th className="px-6 py-3 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {scans.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-6 py-8 text-center text-xs text-slate-400">
                        Riwayat scan bersih (kosong).
                      </td>
                    </tr>
                  ) : (
                    scans.map((scan) => (
                      <tr key={scan.id} className="hover:bg-slate-800/30">
                        <td className="px-6 py-3.5">
                          <div className="font-semibold text-white">
                            #{scan.id} — {scan.normalized_host}
                          </div>
                          <div className="text-xs text-slate-400 font-mono">{scan.domain_url}</div>
                        </td>
                        <td className="px-4 py-3.5 text-xs uppercase font-mono text-slate-300">
                          {scan.use_auth_bot ? 'auth bot' : scan.scan_mode}
                        </td>
                        <td className="px-4 py-3.5">
                          <StatusBadge status={scan.status} />
                        </td>
                        <td className="px-4 py-3.5">
                          {scan.security_grade ? (
                            <GradeBadge
                              grade={scan.security_grade}
                              score={scan.security_score}
                              size="sm"
                            />
                          ) : (
                            <span className="text-xs text-slate-500">-</span>
                          )}
                        </td>
                        <td className="px-4 py-3.5 text-xs text-slate-400">
                          {new Date(scan.created_at).toLocaleString('id-ID')}
                        </td>
                        <td className="px-6 py-3.5 text-right">
                          <div className="inline-flex items-center gap-3">
                            {['queued', 'running'].includes(scan.status) ? (
                              <button
                                type="button"
                                onClick={() => handleCancel(scan.id)}
                                className="inline-flex items-center gap-1 text-xs text-rose-300 hover:text-rose-200"
                              >
                                <StopCircle className="h-3.5 w-3.5" /> Batal
                              </button>
                            ) : (
                              <button
                                type="button"
                                disabled={busyAction}
                                onClick={() => handleDeleteScan(scan.id)}
                                className="inline-flex items-center gap-1 text-xs text-rose-400 hover:text-rose-300"
                                title="Hapus scan & screenshotnya"
                              >
                                <Trash2 className="h-3.5 w-3.5" /> Hapus
                              </button>
                            )}
                            <Link
                              to={`/scans/${scan.id}`}
                              className="inline-flex items-center gap-1 text-xs font-semibold text-cyan-400 hover:text-cyan-300"
                            >
                              Laporan <ArrowRight className="h-3.5 w-3.5" />
                            </Link>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : activeTab === 'sast' ? (
        <div className="space-y-3">
          {sastHistory.length > 0 && (
            <div className="glass-panel px-4 py-3 flex flex-wrap items-center justify-between gap-3">
              <span className="text-xs text-slate-400">
                Riwayat Audit Kodingan (SAST + CVE) tersimpan di MariaDB.
              </span>
              <button
                type="button"
                disabled={busyAction}
                onClick={handleClearAllSast}
                className="btn-danger text-xs py-1.5 px-3"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Bersihkan Semua Riwayat SAST
              </button>
            </div>
          )}

          <div className="glass-panel overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-950/60 text-xs uppercase text-slate-400 border-b border-slate-800">
                  <tr>
                    <th className="px-6 py-3">Proyek</th>
                    <th className="px-4 py-3">Sumber</th>
                    <th className="px-4 py-3">Temuan &amp; CVE</th>
                    <th className="px-4 py-3">Skor</th>
                    <th className="px-4 py-3">Waktu</th>
                    <th className="px-6 py-3 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {sastHistory.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-6 py-8 text-center text-xs text-slate-400">
                        Belum ada riwayat Audit Kodingan (SAST).
                      </td>
                    </tr>
                  ) : (
                    sastHistory.map((item) => (
                      <tr key={item.id} className="hover:bg-slate-800/30">
                        <td className="px-6 py-3.5">
                          <div className="font-semibold text-white">
                            #{item.id} — {item.project_name}
                          </div>
                          <div className="text-xs text-slate-400 font-mono truncate max-w-xs">
                            {item.project_path}
                          </div>
                        </td>
                        <td className="px-4 py-3.5 text-xs">
                          <span
                            className={`px-2 py-0.5 rounded-full font-bold border ${
                              item.source_type === 'local_laptop'
                                ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35'
                                : 'bg-cyan-500/15 text-cyan-300 border-cyan-500/35'
                            }`}
                          >
                            {item.source_type === 'local_laptop' ? 'Lokal Laptop' : 'Server MSS'}
                          </span>
                        </td>
                        <td className="px-4 py-3.5 text-xs text-slate-300">
                          {item.total_findings} celah • {item.cve_count} CVE
                        </td>
                        <td className="px-4 py-3.5">
                          <GradeBadge grade={item.grade} score={item.score} size="sm" />
                        </td>
                        <td className="px-4 py-3.5 text-xs text-slate-400">
                          {new Date(item.created_at).toLocaleString('id-ID')}
                        </td>
                        <td className="px-6 py-3.5 text-right">
                          <div className="inline-flex items-center gap-3">
                            <button
                              type="button"
                              disabled={busyAction}
                              onClick={() => handleDeleteSast(item.id)}
                              className="inline-flex items-center gap-1 text-xs text-rose-400 hover:text-rose-300"
                            >
                              <Trash2 className="h-3.5 w-3.5" /> Hapus
                            </button>
                            <Link
                              to="/code-audit"
                              className="inline-flex items-center gap-1 text-xs font-semibold text-cyan-400 hover:text-cyan-300"
                            >
                              Buka SAST <ArrowRight className="h-3.5 w-3.5" />
                            </Link>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          {logs.length > 0 && (
            <div className="glass-panel px-4 py-3 flex flex-wrap items-center justify-between gap-3">
              <span className="text-xs text-slate-400">
                Menampilkan {logs.length} log aktivitas terakhir.
              </span>
              <button
                type="button"
                disabled={busyAction}
                onClick={handleClearAllLogs}
                className="btn-danger text-xs py-1.5 px-3"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Bersihkan Semua Audit Log
              </button>
            </div>
          )}

          <div className="glass-panel overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-950/60 text-xs uppercase text-slate-400 border-b border-slate-800">
                  <tr>
                    <th className="px-6 py-3">Pengguna</th>
                    <th className="px-4 py-3">Aksi</th>
                    <th className="px-4 py-3">Target / Scan</th>
                    <th className="px-4 py-3">IP Address</th>
                    <th className="px-4 py-3">Waktu</th>
                    <th className="px-6 py-3 text-right">Hapus</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {logs.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-6 py-8 text-center text-xs text-slate-400">
                        Audit log bersih (kosong).
                      </td>
                    </tr>
                  ) : (
                    logs.map((log) => (
                      <tr key={log.id} className="hover:bg-slate-800/30">
                        <td className="px-6 py-3.5">
                          <div className="font-medium text-white">{log.user_name}</div>
                          <div className="text-xs text-slate-400">{log.user_email}</div>
                        </td>
                        <td className="px-4 py-3.5">
                          <span className="px-2.5 py-0.5 rounded-md text-xs font-mono bg-slate-800 text-cyan-300 border border-slate-700">
                            {log.action}
                          </span>
                        </td>
                        <td className="px-4 py-3.5 text-xs text-slate-300">
                          <div>{log.domain_url || '-'}</div>
                          {log.scan_job_id && (
                            <div className="text-slate-500">Scan #{log.scan_job_id}</div>
                          )}
                        </td>
                        <td className="px-4 py-3.5 text-xs font-mono text-slate-400">
                          {log.ip_address || '-'}
                        </td>
                        <td className="px-4 py-3.5 text-xs text-slate-400">
                          {new Date(log.created_at).toLocaleString('id-ID')}
                        </td>
                        <td className="px-6 py-3.5 text-right">
                          <button
                            type="button"
                            disabled={busyAction}
                            onClick={() => handleDeleteLog(log.id)}
                            className="p-1.5 rounded-lg text-slate-500 hover:text-rose-300 hover:bg-rose-500/10"
                            title="Hapus log ini"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
