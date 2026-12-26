import React, { useEffect, useRef, useState } from 'react';
import {
  MessageSquare,
  X,
  Send,
  ImagePlus,
  Bot,
  ShieldCheck,
  Copy,
  Check,
  Loader2,
  Receipt,
  Sparkles,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext.jsx';
import { api } from '../../services/api.js';
import { getSupportSocket } from '../../services/socketClient.js';

async function compressChatImage(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const maxDim = 1080;
        let { width: w, height: h } = img;
        if (w > maxDim || h > maxDim) {
          const r = Math.min(maxDim / w, maxDim / h);
          w = Math.round(w * r);
          h = Math.round(h * r);
        }
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        canvas.getContext('2d').drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL('image/jpeg', 0.78));
      };
      img.onerror = () => reject(new Error('File gambar tidak valid.'));
      img.src = reader.result;
    };
    reader.onerror = () => reject(new Error('Gagal membaca gambar.'));
    reader.readAsDataURL(file);
  });
}

export default function SupportChatWidget() {
  const { user, refreshProfile } = useAuth();
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState([]);
  const [recentOrders, setRecentOrders] = useState([]);
  const [userCode, setUserCode] = useState(user?.user_code || '');
  const [adminOnline, setAdminOnline] = useState(false);
  const [aiPaused, setAiPaused] = useState(false);
  const [chatAiGlobalEnabled, setChatAiGlobalEnabled] = useState(true);
  const [unreadCount, setUnreadCount] = useState(0);
  const [text, setText] = useState('');
  const [attachment, setAttachment] = useState('');
  const [relatedOrderCode, setRelatedOrderCode] = useState('');
  const [sending, setSending] = useState(false);
  const [loading, setLoading] = useState(false);
  const [typingInfo, setTypingInfo] = useState(null);
  const [copiedNp, setCopiedNp] = useState(false);
  const [zoomImg, setZoomImg] = useState('');
  const [socketConnected, setSocketConnected] = useState(false);
  const [chatErr, setChatErr] = useState('');

  const listEndRef = useRef(null);
  const fileRef = useRef(null);
  const typingTimerRef = useRef(null);
  const openRef = useRef(open);
  openRef.current = open;

  useEffect(() => {
    if (user?.user_code) setUserCode(user.user_code);
  }, [user?.user_code]);

  async function loadThread() {
    setLoading(true);
    try {
      const res = await api.getMyChat();
      setMessages(res.messages || []);
      setRecentOrders(res.recentOrders || []);
      if (res.userCode) setUserCode(res.userCode);
      setAdminOnline(Boolean(res.adminOnline));
      setAiPaused(Boolean(res.aiPaused));
      setChatAiGlobalEnabled(Boolean(res.chatAiGlobalEnabled));
      setUnreadCount(0);
      if (!relatedOrderCode && res.recentOrders?.length) {
        const activeOrderOnly = res.recentOrders.find(
          (o) => o.status === 'pending' || o.status === 'waiting_verification'
        );
        if (activeOrderOnly) setRelatedOrderCode(activeOrderOnly.order_code);
      }
    } catch {
      // abaikan
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (!user || user.role === 'admin') return undefined;

    api
      .getMyUnreadChat()
      .then((res) => {
        setUnreadCount(Number(res.unreadCount || 0));
        setAdminOnline(Boolean(res.adminOnline));
      })
      .catch(() => {});

    const token = sessionStorage.getItem('bugscout_token');
    if (!token) return undefined;

    const socket = getSupportSocket(token);
    if (!socket) return undefined;

    const onConnect = () => setSocketConnected(true);
    const onDisconnect = () => setSocketConnected(false);
    const onPresence = (data) => {
      if (typeof data?.adminOnline === 'boolean') setAdminOnline(data.adminOnline);
      if (typeof data?.chatAiGlobalEnabled === 'boolean') {
        setChatAiGlobalEnabled(data.chatAiGlobalEnabled);
      }
    };
    const onMessage = (msg) => {
      if (Number(msg.room_user_id) !== Number(user.id)) return;
      setMessages((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]));
      if (!openRef.current && msg.sender_role !== 'user') {
        setUnreadCount((c) => c + 1);
      }
      if (msg.sender_role === 'admin') {
        setAiPaused(true);
      }
    };
    const onTyping = (data) => {
      if (Number(data.roomUserId) !== Number(user.id)) return;
      if (data.senderRole === 'user') return;
      setTypingInfo(data.isTyping ? data : null);
    };
    const onThreadUpdated = (data) => {
      if (Number(data.userId) !== Number(user.id)) return;
      if (typeof data.aiPaused === 'boolean') setAiPaused(data.aiPaused);
    };
    const onCreditsUpdated = () => {
      refreshProfile().catch(() => {});
      if (openRef.current) loadThread();
    };

    socket.on('connect', onConnect);
    socket.on('disconnect', onDisconnect);
    socket.on('chat:presence', onPresence);
    socket.on('chat:message', onMessage);
    socket.on('chat:typing', onTyping);
    socket.on('chat:thread_updated', onThreadUpdated);
    socket.on('user:credits_updated', onCreditsUpdated);
    setSocketConnected(socket.connected);

    return () => {
      socket.off('connect', onConnect);
      socket.off('disconnect', onDisconnect);
      socket.off('chat:presence', onPresence);
      socket.off('chat:message', onMessage);
      socket.off('chat:typing', onTyping);
      socket.off('chat:thread_updated', onThreadUpdated);
      socket.off('user:credits_updated', onCreditsUpdated);
    };
  }, [user?.id, user?.role]);

  // Dengarkan event custom dari halaman Billing ("Chat Admin & Kirim Bukti")
  useEffect(() => {
    const handler = (e) => {
      const orderCode = e?.detail?.orderCode;
      if (orderCode) setRelatedOrderCode(orderCode);
      setOpen(true);
      loadThread();
    };
    window.addEventListener('bugscout:open-chat', handler);
    return () => window.removeEventListener('bugscout:open-chat', handler);
  }, []);

  useEffect(() => {
    if (open) {
      loadThread();
    }
  }, [open]);

  useEffect(() => {
    if (open) {
      setTimeout(() => listEndRef.current?.scrollIntoView({ behavior: 'smooth' }), 60);
    }
  }, [messages.length, typingInfo, open]);

  if (!user || user.role === 'admin') return null;

  function emitTyping(isTyping) {
    const token = sessionStorage.getItem('bugscout_token');
    const socket = token ? getSupportSocket(token) : null;
    if (socket?.connected) {
      socket.emit('chat:typing', { isTyping });
    }
  }

  function handleTextChange(val) {
    setText(val);
    emitTyping(Boolean(val.trim()));
    if (typingTimerRef.current) clearTimeout(typingTimerRef.current);
    typingTimerRef.current = setTimeout(() => emitTyping(false), 1800);
  }

  async function handleAttachFile(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    setChatErr('');
    try {
      const img = await compressChatImage(file);
      setAttachment(img);
    } catch (err) {
      setChatErr(err.message);
    } finally {
      e.target.value = '';
    }
  }

  async function handleSend(e) {
    e.preventDefault();
    if ((!text.trim() && !attachment) || sending) return;

    const payload = {
      message: text.trim(),
      attachmentImage: attachment || null,
      relatedOrderCode: relatedOrderCode || null,
    };

    setSending(true);
    setChatErr('');
    emitTyping(false);

    const token = sessionStorage.getItem('bugscout_token');
    const socket = token ? getSupportSocket(token) : null;

    if (socket?.connected) {
      socket.emit('chat:send', payload, async (ack) => {
        setSending(false);
        if (ack?.success) {
          setText('');
          setAttachment('');
          if (ack.message) {
            setMessages((prev) =>
              prev.some((m) => m.id === ack.message.id) ? prev : [...prev, ack.message]
            );
          }
        } else {
          try {
            const res = await api.sendMyChatMessage(payload);
            setText('');
            setAttachment('');
            if (res.message) {
              setMessages((prev) =>
                prev.some((m) => m.id === res.message.id) ? prev : [...prev, res.message]
              );
            }
          } catch (err) {
            setChatErr(err.message || 'Gagal mengirim pesan. Coba kirim ulang sebentar lagi.');
          }
        }
      });
      return;
    }

    try {
      const res = await api.sendMyChatMessage(payload);
      setText('');
      setAttachment('');
      if (res.message) {
        setMessages((prev) =>
          prev.some((m) => m.id === res.message.id) ? prev : [...prev, res.message]
        );
      }
    } catch (err) {
      setChatErr(err.message || 'Koneksi sedang memuat ulang. Silakan klik Kirim sekali lagi.');
    } finally {
      setSending(false);
    }
  }

  return (
    <>
      {/* Floating Circular Chat Button */}
      {!open && (
        <button
          type="button"
          onClick={() => setOpen(true)}
          title={`Chat Admin${userCode ? ` (NP: ${userCode})` : ''}`}
          aria-label="Chat Admin"
          className="fixed bottom-5 right-5 z-40 h-14 w-14 rounded-full bg-gradient-to-br from-cyan-400 via-teal-400 to-emerald-500 text-slate-950 shadow-2xl shadow-cyan-500/40 border border-white/25 flex items-center justify-center hover:scale-105 active:scale-95 transition group"
        >
          <MessageSquare className="h-6 w-6 stroke-[2.3]" />
          <span
            className={`absolute bottom-0.5 right-0.5 h-3.5 w-3.5 rounded-full border-2 border-slate-950 ${
              adminOnline ? 'bg-emerald-400' : 'bg-indigo-400'
            }`}
          />
          {unreadCount > 0 && (
            <span className="absolute -top-1 -right-1 min-w-[22px] h-[22px] px-1 rounded-full bg-rose-600 text-white text-[10px] font-black flex items-center justify-center border-2 border-slate-950 animate-bounce">
              {unreadCount}
            </span>
          )}
        </button>
      )}

      {/* Drawer / Chat Window */}
      {open && (
        <div className="fixed bottom-4 right-4 z-50 w-[calc(100vw-2rem)] sm:w-[410px] h-[560px] max-h-[82vh] flex flex-col rounded-2xl bg-slate-950/95 backdrop-blur-xl border border-cyan-500/40 shadow-2xl overflow-hidden">
          {/* Header */}
          <div className="px-4 py-3 bg-gradient-to-r from-slate-900 via-slate-900 to-cyan-950/60 border-b border-slate-800 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="text-sm font-extrabold text-white truncate">
                  Live Chat Admin
                </span>
                <span
                  className={`h-2 w-2 rounded-full ${
                    socketConnected ? 'bg-emerald-400' : 'bg-amber-400'
                  }`}
                  title={socketConnected ? 'Socket.IO Terhubung Real-time' : 'Menghubungkan Socket.IO...'}
                />
              </div>
              <div className="flex items-center gap-2 mt-0.5 flex-wrap">
                <span
                  className={`text-[10px] font-bold flex items-center gap-1 ${
                    adminOnline ? 'text-emerald-300' : 'text-indigo-300'
                  }`}
                >
                  {adminOnline ? (
                    <>
                      <ShieldCheck className="h-3 w-3" /> Admin Online
                    </>
                  ) : chatAiGlobalEnabled && !aiPaused ? (
                    <>
                      <Bot className="h-3 w-3" /> Admin Offline (Dibantu Agen AI)
                    </>
                  ) : (
                    <>Admin Sedang Offline</>
                  )}
                </span>
                {userCode && (
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(userCode);
                      setCopiedNp(true);
                      setTimeout(() => setCopiedNp(false), 1800);
                    }}
                    className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-cyan-500/15 border border-cyan-500/35 text-[10px] font-mono font-bold text-cyan-200 hover:bg-cyan-500/25"
                    title="Klik salin Kode Pengguna (NP) 5 digit Anda"
                  >
                    NP: {userCode}
                    {copiedNp ? <Check className="h-2.5 w-2.5 text-emerald-300" /> : <Copy className="h-2.5 w-2.5" />}
                  </button>
                )}
              </div>
            </div>

            <button
              type="button"
              onClick={() => setOpen(false)}
              className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition shrink-0"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* Banner Info No. Reg Order Terakhir */}
          {recentOrders.length > 0 && (
            <div className="px-3 py-2 bg-slate-900/90 border-b border-slate-800/80 flex items-center justify-between gap-2 text-[11px]">
              <span className="text-slate-400 flex items-center gap-1 shrink-0">
                <Receipt className="h-3.5 w-3.5 text-cyan-400" />
                No. Reg:
              </span>
              <select
                value={relatedOrderCode}
                onChange={(e) => setRelatedOrderCode(e.target.value)}
                className="flex-1 bg-slate-950 border border-slate-700/80 rounded-lg px-2 py-1 text-[11px] font-mono text-cyan-200 focus:outline-none focus:border-cyan-400"
              >
                <option value="">-- Umum --</option>
                {recentOrders.map((o) => (
                  <option key={o.id} value={o.order_code}>
                    #{o.order_code} • Rp {Number(o.total_amount).toLocaleString('id-ID')} ({o.status})
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Message List */}
          <div className="flex-1 overflow-y-auto p-3.5 space-y-3 bg-slate-950/60">
            {loading && messages.length === 0 ? (
              <div className="flex items-center justify-center h-full text-xs text-slate-400 gap-2">
                <Loader2 className="h-4 w-4 animate-spin text-cyan-400" />
                Memuat percakapan...
              </div>
            ) : messages.length === 0 ? (
              <div className="rounded-xl bg-slate-900/80 border border-slate-800 p-4 text-center space-y-2 my-4">
                <Sparkles className="h-6 w-6 text-cyan-400 mx-auto" />
                <div className="text-xs font-bold text-white">
                  Butuh bantuan, kendala sistem, atau konfirmasi pembayaran?
                </div>
                <p className="text-[11px] text-slate-400 leading-relaxed">
                  Tulis pesan atau lampirkan screenshot kendala Anda langsung ke Admin. Sebutkan{' '}
                  <strong className="text-cyan-300 font-mono">NP {userCode || '-'}</strong> agar
                  Admin mudah mengecek akun Anda. Jika Admin sedang offline, Agen AI akan membantu
                  menjawab terlebih dahulu.
                </p>
              </div>
            ) : (
              messages.map((m) => {
                const isUser = m.sender_role === 'user';
                const isAi = m.sender_role === 'ai';
                const isSystem = m.sender_role === 'system';

                if (isSystem) {
                  return (
                    <div
                      key={m.id}
                      className="rounded-xl bg-emerald-500/10 border border-emerald-500/30 px-3 py-2 text-[11px] text-emerald-200 whitespace-pre-line"
                    >
                      {m.message}
                    </div>
                  );
                }

                return (
                  <div
                    key={m.id}
                    className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}
                  >
                    <div className="flex items-center gap-1.5 mb-0.5 px-1">
                      <span
                        className={`text-[10px] font-bold flex items-center gap-1 ${
                          isUser
                            ? 'text-cyan-300'
                            : isAi
                            ? 'text-indigo-300'
                            : 'text-emerald-300'
                        }`}
                      >
                        {isAi && <Bot className="h-3 w-3" />}
                        {!isUser && !isAi && <ShieldCheck className="h-3 w-3" />}
                        {m.sender_name}
                      </span>
                      <span className="text-[9px] text-slate-500">
                        {new Date(m.created_at).toLocaleTimeString('id-ID', {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    </div>

                    <div
                      className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 text-xs space-y-2 ${
                        isUser
                          ? 'bg-cyan-500/20 border border-cyan-500/40 text-white rounded-tr-sm'
                          : isAi
                          ? 'bg-indigo-500/15 border border-indigo-500/35 text-slate-100 rounded-tl-sm'
                          : 'bg-emerald-500/15 border border-emerald-500/35 text-slate-100 rounded-tl-sm'
                      }`}
                    >
                      {m.related_order_code && (
                        <div className="text-[10px] font-mono text-cyan-300/90 border-b border-white/10 pb-1">
                          No. Reg: #{m.related_order_code}
                        </div>
                      )}
                      {m.attachment_image && (
                        <img
                          src={m.attachment_image}
                          alt="Bukti"
                          onClick={() => setZoomImg(m.attachment_image)}
                          className="max-h-44 rounded-lg border border-white/15 cursor-zoom-in object-contain bg-white/95"
                        />
                      )}
                      {m.message && (
                        <div className="whitespace-pre-line leading-relaxed">{m.message}</div>
                      )}
                    </div>
                  </div>
                );
              })
            )}

            {typingInfo?.isTyping && (
              <div className="flex items-center gap-2 text-[11px] text-slate-400 italic px-1">
                <Loader2 className="h-3 w-3 animate-spin text-cyan-400" />
                {typingInfo.senderName || 'Admin / Agen AI'} sedang mengetik...
              </div>
            )}
            <div ref={listEndRef} />
          </div>

          {/* Attachment Preview */}
          {attachment && (
            <div className="px-3 py-2 bg-slate-900 border-t border-slate-800 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <img
                  src={attachment}
                  alt="Preview"
                  className="h-10 w-10 rounded object-cover border border-cyan-500/40 bg-white"
                />
                <span className="text-[11px] text-cyan-200">Gambar bukti siap dikirim</span>
              </div>
              <button
                type="button"
                onClick={() => setAttachment('')}
                className="text-xs text-rose-300 hover:text-rose-200 px-2 py-1"
              >
                Hapus
              </button>
            </div>
          )}

          {chatErr && (
            <div className="px-3 py-2 bg-rose-500/15 border-t border-rose-500/35 text-[11px] text-rose-200 flex items-center justify-between gap-2">
              <span>{chatErr}</span>
              <button type="button" onClick={() => setChatErr('')} className="font-bold">
                ✕
              </button>
            </div>
          )}

          {/* Input Bar */}
          <form
            onSubmit={handleSend}
            className="p-2.5 bg-slate-900/95 border-t border-slate-800 flex items-center gap-2"
          >
            <input
              ref={fileRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              onChange={handleAttachFile}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              title="Lampirkan Screenshot Bukti Pembayaran"
              className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-cyan-300 transition shrink-0"
            >
              <ImagePlus className="h-4 w-4" />
            </button>

            <input
              type="text"
              value={text}
              onChange={(e) => handleTextChange(e.target.value)}
              placeholder="Tulis pesan ke Admin..."
              className="flex-1 rounded-xl bg-slate-950 border border-slate-700/80 px-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-cyan-400"
            />

            <button
              type="submit"
              disabled={sending || (!text.trim() && !attachment)}
              className="p-2.5 rounded-xl bg-gradient-to-r from-cyan-500 to-emerald-500 text-slate-950 font-bold disabled:opacity-40 transition shrink-0"
            >
              {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
            </button>
          </form>
        </div>
      )}

      {/* Zoom Modal */}
      {zoomImg && (
        <div
          onClick={() => setZoomImg('')}
          className="fixed inset-0 z-[70] bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <img
            src={zoomImg}
            alt="Bukti Diperbesar"
            className="max-h-[90vh] max-w-[92vw] rounded-2xl border border-cyan-500/40 shadow-2xl bg-white"
          />
        </div>
      )}
    </>
  );
}
