import React from 'react';

const GRADE_STYLES = {
  A: 'from-emerald-400 to-teal-500 text-slate-950 shadow-emerald-500/25',
  B: 'from-cyan-400 to-sky-500 text-slate-950 shadow-cyan-500/25',
  C: 'from-amber-400 to-yellow-500 text-slate-950 shadow-amber-500/25',
  D: 'from-orange-400 to-orange-600 text-white shadow-orange-500/25',
  E: 'from-rose-500 to-red-600 text-white shadow-rose-500/25',
  F: 'from-red-600 to-rose-800 text-white shadow-red-600/30',
};

export default function GradeBadge({ grade, score, size = 'md' }) {
  const g = grade || '-';
  const style = GRADE_STYLES[g] || 'from-slate-700 to-slate-800 text-slate-200';
  const dim =
    size === 'lg'
      ? 'h-16 w-16 text-3xl rounded-2xl'
      : size === 'sm'
      ? 'h-8 w-8 text-sm rounded-lg'
      : 'h-11 w-11 text-lg rounded-xl';

  return (
    <div className="inline-flex items-center gap-3">
      <div
        className={`${dim} bg-gradient-to-br ${style} font-extrabold flex items-center justify-center shadow-lg shrink-0`}
      >
        {g}
      </div>
      {score !== undefined && score !== null && (
        <div>
          <div className="text-xs text-slate-400">Skor Keamanan</div>
          <div className="text-lg font-bold text-white leading-tight">{score}/100</div>
        </div>
      )}
    </div>
  );
}
