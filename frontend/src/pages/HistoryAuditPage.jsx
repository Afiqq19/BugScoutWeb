import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { History, ClipboardList, ArrowRight, StopCircle } from 'lucide-react';
import { api } from '../services/api.js';
import StatusBadge from '../components/common/StatusBadge.jsx';
import GradeBadge from '../components/common/GradeBadge.jsx';

export default function HistoryAuditPage() {
  const [scans, setScans] = useState([]);
  const [logs, setLogs] = useState([]);
  const [activeTab, setActiveTab] = useState('scans');
  const [loading, setLoading] = useState(true);

  async function loadData() {
    setLoading(true);
    try {
      const [scanRes, logRes] = await Promise.all([api.listScans(), api.listAuditLogs()]);
      setScans(scanRes.scans || []);
      setLogs(logRes.logs || []);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadData();
  }, []);

  async function handleCancel(scanId) {
    await api.cancelScan(scanId);
    await loadData();
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-white">Riwayat Scan & Audit Log</h1>
          <p className="text-sm text-slate-400">
            Arsip pemindaian terdahulu serta jejak audit siapa memindai apa dan kapan.
          </p>
        </div>

        <div className="inline-flex rounded-xl bg-slate-900 border border-slate-800 p-1">
          <button
            type="button"
            onClick={() => setActiveTab('scans')}
            className={`px-4 py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition ${
              activeTab === 'scans'
                ? 'bg-cyan-500 text-slate-950'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <History className="h-3.5 w-3.5" />
            Riwayat Scan ({scans.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('audit')}
            className={`px-4 py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition ${
              activeTab === 'audit'
                ? 'bg-cyan-500 text-slate-950'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <ClipboardList className="h-3.5 w-3.5" />
            Audit Log ({logs.length})
          </button>
        </div>
      </div>

      {loading ? (
        <div className="text-sm text-slate-400">Memuat riwayat...</div>
      ) : activeTab === 'scans' ? (
        <div className="glass-panel overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-950/60 text-xs uppercase text-slate-400 border-b border-slate-800">
                <tr>
                  <th className="px-6 py-3">Scan ID & Domain</th>
                  <th className="px-4 py-3">Mode</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Skor</th>
                  <th className="px-4 py-3">Waktu</th>
                  <th className="px-6 py-3 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {scans.map((scan) => (
                  <tr key={scan.id} className="hover:bg-slate-800/30">
                    <td className="px-6 py-3.5">
                      <div className="font-semibold text-white">
                        #{scan.id} — {scan.normalized_host}
                      </div>
                      <div className="text-xs text-slate-400 font-mono">{scan.domain_url}</div>
                    </td>
                    <td className="px-4 py-3.5 text-xs uppercase font-mono text-slate-300">
                      {scan.scan_mode}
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
                    <td className="px-6 py-3.5 text-right space-x-3">
                      {['queued', 'running'].includes(scan.status) && (
                        <button
                          type="button"
                          onClick={() => handleCancel(scan.id)}
                          className="inline-flex items-center gap-1 text-xs text-rose-300 hover:text-rose-200"
                        >
                          <StopCircle className="h-3.5 w-3.5" /> Batal
                        </button>
                      )}
                      <Link
                        to={`/scans/${scan.id}`}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-cyan-400 hover:text-cyan-300"
                      >
                        Laporan <ArrowRight className="h-3.5 w-3.5" />
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="glass-panel overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-950/60 text-xs uppercase text-slate-400 border-b border-slate-800">
                <tr>
                  <th className="px-6 py-3">Pengguna</th>
                  <th className="px-4 py-3">Aksi</th>
                  <th className="px-4 py-3">Target / Scan</th>
                  <th className="px-4 py-3">IP Address</th>
                  <th className="px-6 py-3">Waktu</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {logs.map((log) => (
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
                    <td className="px-6 py-3.5 text-xs text-slate-400">
                      {new Date(log.created_at).toLocaleString('id-ID')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
