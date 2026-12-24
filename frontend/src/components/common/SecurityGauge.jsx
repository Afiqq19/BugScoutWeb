import React from 'react';
import { motion } from 'framer-motion';

function getPalette(score) {
  if (score >= 90) return { stroke: '#34d399', glow: 'rgba(52,211,153,0.45)', label: 'Sangat Aman', text: 'text-emerald-300' };
  if (score >= 80) return { stroke: '#22d3ee', glow: 'rgba(34,211,238,0.45)', label: 'Keamanan Baik', text: 'text-cyan-300' };
  if (score >= 65) return { stroke: '#fbbf24', glow: 'rgba(251,191,36,0.4)', label: 'Perlu Ditingkatkan', text: 'text-amber-300' };
  if (score >= 50) return { stroke: '#fb923c', glow: 'rgba(251,146,60,0.4)', label: 'Rentan', text: 'text-orange-300' };
  return { stroke: '#fb7185', glow: 'rgba(251,113,133,0.45)', label: 'Berisiko Tinggi', text: 'text-rose-300' };
}

export default function SecurityGauge({ score = 0, grade = '-', size = 152 }) {
  const safeScore = Math.max(0, Math.min(100, Number(score || 0)));
  const palette = getPalette(safeScore);
  const strokeWidth = 10;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (safeScore / 100) * circumference;

  return (
    <div className="flex flex-col items-center">
      <div className="relative flex items-center justify-center" style={{ width: size, height: size }}>
        <svg width={size} height={size} className="-rotate-90">
          <defs>
            <filter id="gaugeGlow" x="-30%" y="-30%" width="160%" height="160%">
              <feDropShadow dx="0" dy="0" stdDeviation="4" floodColor={palette.stroke} floodOpacity="0.65" />
            </filter>
          </defs>
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke="rgba(30, 41, 59, 0.9)"
            strokeWidth={strokeWidth}
          />
          <motion.circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke={palette.stroke}
            strokeWidth={strokeWidth}
            strokeLinecap="round"
            strokeDasharray={circumference}
            initial={{ strokeDashoffset: circumference }}
            animate={{ strokeDashoffset: offset }}
            transition={{ duration: 1.1, ease: 'easeOut' }}
            filter="url(#gaugeGlow)"
          />
        </svg>

        <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
          <span className={`text-4xl font-black tracking-tight ${palette.text}`}>{grade || '-'}</span>
          <span className="text-xs font-mono font-bold text-slate-300 mt-0.5">{safeScore}/100</span>
        </div>
      </div>

      <span
        className="mt-2.5 px-3 py-0.5 rounded-full text-[11px] font-semibold bg-slate-900/90 border border-slate-700/80"
        style={{ color: palette.stroke }}
      >
        {palette.label}
      </span>
    </div>
  );
}
