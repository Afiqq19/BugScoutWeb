import React, { useEffect, useState } from 'react';
import { Bot, Send, ShieldAlert, X, Sparkles } from 'lucide-react';
import { api } from '../../services/api.js';
import { OwaspBadge, SeverityBadge } from '../common/SeverityBadge.jsx';

const QUICK_PROMPTS = [
  'Ini bahayanya apa bagi website kami?',
  'Bagaimana cara perbaikinya di cPanel / .htaccess?',
  'Berikan contoh konfigurasi Nginx yang aman.',
];

export default function FindingChatDrawer({ finding, onClose }) {
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState('');
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (!finding) return;
    setLoadingHistory(true);
    setError(null);
    api
      .getFindingChat(finding.id)
      .then((res) => setMessages(res.messages || []))
      .catch((err) => setError(err.message))
      .finally(() => setLoadingHistory(false));
  }, [finding]);

  if (!finding) return null;

  async function handleSend(textToSend) {
    const q = (textToSend ?? input).trim();
    if (!q || sending) return;
    setSending(true);
    setError(null);
    setInput('');
    try {
      const res = await api.sendFindingChat(finding.id, q);
      setMessages((prev) => [...prev, res.userMessage, res.aiMessage]);
    } catch (err) {
      setError(err.message);
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-slate-950/75 backdrop-blur-sm">
      <div className="w-full max-w-lg bg-slate-900 border-l border-slate-800 h-full flex flex-col shadow-2xl">
        {/* Header */}
        <div className="p-5 border-b border-slate-800 flex items-start justify-between gap-3">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2 text-cyan-400 text-xs font-semibold">
              <Sparkles className="h-4 w-4" />
              AI Security Assistant (Tanya-Jawab Temuan)
            </div>
            <h3 className="font-bold text-white text-sm leading-snug">{finding.title}</h3>
            <div className="flex flex-wrap items-center gap-2">
              <SeverityBadge severity={finding.severity} />
              <OwaspBadge owasp={finding.owasp_category} />
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Redaction Notice */}
        <div className="px-5 py-2.5 bg-slate-950/70 border-b border-slate-800 text-[11px] text-slate-400 flex items-center gap-2">
          <ShieldAlert className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
          Data sensitif (password, token, cookie) disensor otomatis sebelum dikirim ke AI.
        </div>

        {/* Messages */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {loadingHistory ? (
            <div className="text-xs text-slate-400">Memuat riwayat percakapan...</div>
          ) : messages.length === 0 ? (
            <div className="space-y-4">
              <div className="rounded-xl bg-slate-800/60 border border-slate-700/70 p-4 text-xs text-slate-300 leading-relaxed">
                Halo! Tanyakan apa saja tentang temuan ini — mulai dari dampak risikonya, langkah
                perbaikan di cPanel, Nginx, Apache, hingga Laravel.
              </div>
              <div className="space-y-2">
                <p className="text-xs font-semibold text-slate-400">Pertanyaan cepat:</p>
                {QUICK_PROMPTS.map((q) => (
                  <button
                    key={q}
                    type="button"
                    onClick={() => handleSend(q)}
                    className="block w-full text-left text-xs px-3.5 py-2.5 rounded-xl bg-slate-950/80 hover:bg-slate-800 border border-slate-800 text-cyan-300 transition"
                  >
                    {q}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            messages.map((m) => (
              <div
                key={m.id}
                className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}
              >
                <div
                  className={`max-w-[88%] rounded-2xl px-4 py-3 text-xs leading-relaxed whitespace-pre-wrap ${
                    m.role === 'user'
                      ? 'bg-cyan-500 text-slate-950 font-medium'
                      : 'bg-slate-800/90 text-slate-100 border border-slate-700/80'
                  }`}
                >
                  {m.role === 'ai' && (
                    <div className="flex items-center gap-1.5 text-[11px] font-semibold text-cyan-400 mb-1.5">
                      <Bot className="h-3.5 w-3.5" />
                      BugScout AI
                    </div>
                  )}
                  {m.message}
                </div>
              </div>
            ))
          )}

          {sending && (
            <div className="text-xs text-cyan-400 animate-pulse">AI sedang menyusun jawaban...</div>
          )}
          {error && (
            <div className="rounded-xl bg-rose-500/15 border border-rose-500/40 px-3 py-2 text-xs text-rose-300">
              {error}
            </div>
          )}
        </div>

        {/* Input */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleSend();
          }}
          className="p-4 border-t border-slate-800 flex items-center gap-2"
        >
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Tulis pertanyaan tentang temuan ini..."
            className="input-field"
          />
          <button type="submit" disabled={sending || !input.trim()} className="btn-primary shrink-0">
            <Send className="h-4 w-4" />
          </button>
        </form>
      </div>
    </div>
  );
}
