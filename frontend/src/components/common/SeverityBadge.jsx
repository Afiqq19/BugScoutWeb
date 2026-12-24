import React from 'react';

const SEVERITY_STYLES = {
  critical: 'bg-rose-500/15 text-rose-300 border-rose-500/40',
  high: 'bg-orange-500/15 text-orange-300 border-orange-500/40',
  medium: 'bg-amber-500/15 text-amber-300 border-amber-500/40',
  low: 'bg-sky-500/15 text-sky-300 border-sky-500/40',
};

const DIFF_STYLES = {
  new: 'bg-rose-500/10 text-rose-300 border-rose-500/30',
  existing: 'bg-slate-700/60 text-slate-300 border-slate-600/60',
  resolved: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40',
};

const DIFF_LABELS = {
  new: 'Temuan Baru',
  existing: 'Masih Ada',
  resolved: 'Sudah Diperbaiki',
};

export function SeverityBadge({ severity }) {
  const style = SEVERITY_STYLES[severity] || SEVERITY_STYLES.low;
  return (
    <span
      className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold uppercase tracking-wide border ${style}`}
    >
      {severity}
    </span>
  );
}

export function DiffStatusBadge({ status }) {
  if (!status) return null;
  const style = DIFF_STYLES[status] || DIFF_STYLES.existing;
  return (
    <span
      className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium border ${style}`}
    >
      {DIFF_LABELS[status] || status}
    </span>
  );
}

export function OwaspBadge({ owasp }) {
  if (!owasp) return null;
  return (
    <span className="inline-flex items-center px-2.5 py-0.5 rounded-md text-xs font-mono bg-indigo-500/15 text-indigo-300 border border-indigo-500/30">
      {owasp}
    </span>
  );
}
