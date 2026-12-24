import React from 'react';

const STATUS_MAP = {
  queued: { label: 'Antrean', cls: 'bg-slate-700/60 text-slate-200 border-slate-600' },
  running: { label: 'Berjalan', cls: 'bg-cyan-500/15 text-cyan-300 border-cyan-500/40 animate-pulse' },
  completed: { label: 'Selesai', cls: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40' },
  failed: { label: 'Gagal', cls: 'bg-rose-500/15 text-rose-300 border-rose-500/40' },
  cancelled: { label: 'Dibatalkan', cls: 'bg-amber-500/15 text-amber-300 border-amber-500/40' },
};

export default function StatusBadge({ status }) {
  const cfg = STATUS_MAP[status] || STATUS_MAP.queued;
  return (
    <span
      className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium border ${cfg.cls}`}
    >
      {cfg.label}
    </span>
  );
}
