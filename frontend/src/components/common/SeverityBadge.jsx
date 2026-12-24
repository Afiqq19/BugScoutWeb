import React from 'react';
import { CheckCircle2, Sparkles, Clock } from 'lucide-react';

const SEVERITY_STYLES = {
  critical: 'bg-rose-500/15 text-rose-300 border-rose-500/40',
  high: 'bg-orange-500/15 text-orange-300 border-orange-500/40',
  medium: 'bg-amber-500/15 text-amber-300 border-amber-500/40',
  low: 'bg-sky-500/15 text-sky-300 border-sky-500/40',
};

const DIFF_CONFIG = {
  new: {
    label: 'Temuan Baru',
    style: 'bg-rose-500/20 text-rose-200 border-rose-400/50 font-bold',
    icon: Sparkles,
  },
  existing: {
    label: 'Masih Ada',
    style: 'bg-amber-500/15 text-amber-200 border-amber-500/35 font-semibold',
    icon: Clock,
  },
  resolved: {
    label: 'SUDAH DIPERBAIKI',
    style:
      'bg-emerald-500/25 text-emerald-200 border-emerald-400/70 font-extrabold shadow-sm shadow-emerald-500/20 px-3.5 py-1 text-xs tracking-wide',
    icon: CheckCircle2,
  },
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
  const cfg = DIFF_CONFIG[status] || DIFF_CONFIG.existing;
  const Icon = cfg.icon;
  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs border ${cfg.style}`}
    >
      {Icon && <Icon className="h-3.5 w-3.5 shrink-0" />}
      {cfg.label}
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
