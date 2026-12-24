import React from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Cell,
} from 'recharts';

const LABELS = {
  security_headers: 'Headers',
  ssl_tls: 'SSL/TLS',
  cookie_cors: 'Cookie/CORS',
  exposed_paths: 'Exposed Path',
  outdated_js: 'JS Library',
  email_security: 'SPF/DMARC',
  authenticated_bot: 'Auth Bot',
};

function barColor(score) {
  if (score >= 85) return '#34d399';
  if (score >= 70) return '#22d3ee';
  if (score >= 55) return '#fbbf24';
  return '#fb7185';
}

export default function CategoryScoreChart({ categoryScores = {} }) {
  const data = Object.entries(categoryScores).map(([key, score]) => ({
    name: LABELS[key] || key,
    score: Number(score || 0),
  }));

  if (!data.length) return null;

  return (
    <div className="h-60 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
          <XAxis dataKey="name" stroke="#94a3b8" fontSize={11} />
          <YAxis domain={[0, 100]} stroke="#94a3b8" fontSize={11} />
          <Tooltip
            contentStyle={{
              backgroundColor: '#0f172a',
              borderColor: '#334155',
              borderRadius: '10px',
              fontSize: '12px',
            }}
          />
          <Bar dataKey="score" name="Skor Kategori" radius={[6, 6, 0, 0]}>
            {data.map((entry, idx) => (
              <Cell key={idx} fill={barColor(entry.score)} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
