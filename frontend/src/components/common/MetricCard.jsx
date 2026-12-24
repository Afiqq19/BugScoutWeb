import React from 'react';
import { motion } from 'framer-motion';

const ACCENTS = {
  cyan: {
    bar: 'from-cyan-400 to-sky-500',
    icon: 'text-cyan-300 bg-cyan-500/15 border-cyan-400/30 shadow-cyan-500/20',
  },
  emerald: {
    bar: 'from-emerald-400 to-teal-500',
    icon: 'text-emerald-300 bg-emerald-500/15 border-emerald-400/30 shadow-emerald-500/20',
  },
  rose: {
    bar: 'from-rose-400 to-pink-600',
    icon: 'text-rose-300 bg-rose-500/15 border-rose-400/30 shadow-rose-500/20',
  },
  amber: {
    bar: 'from-amber-400 to-orange-500',
    icon: 'text-amber-300 bg-amber-500/15 border-amber-400/30 shadow-amber-500/20',
  },
  indigo: {
    bar: 'from-indigo-400 to-violet-500',
    icon: 'text-indigo-300 bg-indigo-500/15 border-indigo-400/30 shadow-indigo-500/20',
  },
};

export default function MetricCard({ title, value, subtitle, icon: Icon, accent = 'cyan', delay = 0 }) {
  const theme = ACCENTS[accent] || ACCENTS.cyan;

  return (
    <motion.div
      initial={{ opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.35, delay }}
      className="glass-panel-hover p-5 relative overflow-hidden group"
    >
      {/* Top gradient light line */}
      <div className={`absolute top-0 left-0 right-0 h-[2px] bg-gradient-to-r ${theme.bar} opacity-70`} />

      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">{title}</p>
          <p className="text-3xl font-extrabold tracking-tight text-white mt-1.5">{value}</p>
          {subtitle && <p className="text-xs text-slate-400 mt-1.5 truncate">{subtitle}</p>}
        </div>

        {Icon && (
          <div className={`p-3 rounded-xl border shadow-lg shrink-0 ${theme.icon}`}>
            <Icon className="h-5 w-5" />
          </div>
        )}
      </div>
    </motion.div>
  );
}
