import React, { useState } from 'react';
import { Check, Copy, Wand2, ChevronDown, ChevronUp } from 'lucide-react';

/**
 * Kotak Prompt Perbaikan Siap-Salin untuk AI Coding Assistant (Antigravity / Cursor / ChatGPT / Claude).
 */
export default function AiFixPromptBox({ prompt, title = 'Prompt Perbaikan AI (Siap-Salin)', compact = false }) {
  const [copied, setCopied] = useState(false);
  const [expanded, setExpanded] = useState(!compact);

  if (!prompt) return null;

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(prompt);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Fallback select
    }
  }

  return (
    <div className="rounded-2xl border border-indigo-500/35 bg-gradient-to-br from-indigo-950/40 via-slate-900/90 to-slate-950 overflow-hidden shadow-lg shadow-indigo-950/20">
      <div className="px-4 sm:px-5 py-3.5 border-b border-indigo-500/20 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="p-2 rounded-lg bg-indigo-500/20 text-indigo-300">
            <Wand2 className="h-4 w-4" />
          </div>
          <div>
            <div className="text-sm font-bold text-white">{title}</div>
            <div className="text-[11px] text-slate-400">
              Salin & tempel ke AI coding Anda agar langsung memperbaiki semua celah di repositori
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {compact && (
            <button
              type="button"
              onClick={() => setExpanded((v) => !v)}
              className="btn-secondary text-xs py-1.5 px-3"
            >
              {expanded ? (
                <>
                  Sembunyikan <ChevronUp className="h-3.5 w-3.5" />
                </>
              ) : (
                <>
                  Lihat Prompt <ChevronDown className="h-3.5 w-3.5" />
                </>
              )}
            </button>
          )}
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-500 hover:bg-indigo-400 text-white font-semibold px-3.5 py-2 text-xs transition shadow-md shadow-indigo-500/25"
          >
            {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
            {copied ? 'Prompt Tersalin!' : 'Salin Prompt AI'}
          </button>
        </div>
      </div>

      {expanded && (
        <pre className="p-4 sm:p-5 text-xs font-mono text-indigo-100/95 bg-slate-950/75 overflow-x-auto max-h-80 overflow-y-auto whitespace-pre-wrap leading-relaxed">
          {prompt}
        </pre>
      )}
    </div>
  );
}
