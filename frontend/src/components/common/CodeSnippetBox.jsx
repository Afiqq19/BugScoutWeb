import React, { useState } from 'react';
import { Check, Copy, Terminal } from 'lucide-react';

export default function CodeSnippetBox({ code, label = 'Konfigurasi Perbaikan Siap-Salin' }) {
  const [copied, setCopied] = useState(false);

  if (!code) return null;

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore clipboard fallback
    }
  }

  return (
    <div className="mt-3 rounded-xl overflow-hidden border border-slate-700/80 bg-slate-950">
      <div className="flex items-center justify-between px-3.5 py-2 bg-slate-900 border-b border-slate-800">
        <span className="text-xs font-medium text-slate-300 flex items-center gap-1.5">
          <Terminal className="h-3.5 w-3.5 text-cyan-400" />
          {label}
        </span>
        <button
          type="button"
          onClick={handleCopy}
          className="inline-flex items-center gap-1 text-xs font-medium text-cyan-300 hover:text-cyan-200 transition"
        >
          {copied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
          {copied ? 'Tersalin' : 'Salin'}
        </button>
      </div>
      <pre className="p-3.5 text-xs font-mono text-emerald-300 overflow-x-auto leading-relaxed">
        <code>{code}</code>
      </pre>
    </div>
  );
}
