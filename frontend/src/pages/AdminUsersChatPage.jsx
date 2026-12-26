import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Users,
  MessageSquare,
  Receipt,
  Search,
  CheckCircle2,
  XCircle,
  Clock,
  ShieldCheck,
  Bot,
  Sliders,
  PlusCircle,
  Send,
  ImagePlus,
  Loader2,
  RefreshCw,
  Ban,
  Check,
  Copy,
  Sparkles,
  Wallet,
  Bug,
  AlertTriangle,
  FileCheck2,
  Download,
  Scale,
} from 'lucide-react';
import { api } from '../services/api.js';
import { getSupportSocket } from '../services/socketClient.js';
import { PRIVACY_SECTIONS, TERMS_SECTIONS } from '../utils/legalContent.js';

function formatRupiah(amount) {
  return `Rp ${Number(amount || 0).toLocaleString('id-ID')}`;
}

function formatWib(dt) {
  if (!dt) return '-';
  return (
    new Date(dt).toLocaleString('id-ID', {
      timeZone: 'Asia/Jakarta',
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }) + ' WIB'
  );
}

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

export default function AdminUsersChatPage() {
  const [tab, setTab] = useState('users'); // 'users' | 'payments' | 'chat' | 'bugs'
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [users, setUsers] = useState([]);
  const [recentPayments, setRecentPayments] = useState([]);
  const [bugReports, setBugReports] = useState([]);
  const [plans, setPlans] = useState([]);
  const [bugModalReport, setBugModalReport] = useState(null);
  const [bugReplyForm, setBugReplyForm] = useState({ status: 'in_progress', adminReply: '' });
  const [savingBugReply, setSavingBugReply] = useState(false);
  const [chatAiGlobalEnabled, setChatAiGlobalEnabled] = useState(true);
  const [msg, setMsg] = useState(null);
  const [err, setErr] = useState(null);
  const [copiedNp, setCopiedNp] = useState('');
  const [zoomImg, setZoomImg] = useState('');
  const [focusedOrderCode, setFocusedOrderCode] = useState('');
  const [returnToChatFromOrder, setReturnToChatFromOrder] = useState(false);

  // State Live Chat
  const [selectedUserId, setSelectedUserId] = useState(null);
  const [chatData, setChatData] = useState(null);
  const [chatLoading, setChatLoading] = useState(false);
  const [chatText, setChatText] = useState('');
  const [chatAttachment, setChatAttachment] = useState('');
  const [sendingChat, setSendingChat] = useState(false);
  const [userTyping, setUserTyping] = useState(false);
  const [socketConnected, setSocketConnected] = useState(false);

  // Modal Edit Kuota / Status
  const [editUserModal, setEditUserModal] = useState(null);
  const [editForm, setEditForm] = useState({
    scanCredits: 0,
    auditCredits: 0,
    defenseAccess: false,
    activePlan: '',
    durationDays: 0,
    clearExpiry: false,
    isSuspended: false,
    regenerateUserCode: false,
  });
  const [savingEdit, setSavingEdit] = useState(false);

  // Modal Aktivasi / Dana Masuk Manual
  const [manualModalUser, setManualModalUser] = useState(null);
  const [manualForm, setManualForm] = useState({
    planId: 'scan_single',
    scanCredits: 1,
    auditCredits: 0,
    unlockDefense: false,
    durationDays: 0,
    amountPaid: '',
    paymentNote: 'Dana QRIS/Transfer sudah masuk — aktivasi manual oleh Admin',
    sendChatReceipt: true,
  });
  const [savingManual, setSavingManual] = useState(false);

  // Modal Bukti Hukum Persetujuan S&K Pengguna
  const [termsProofModal, setTermsProofModal] = useState(null); // { loading, data }
  const [downloadingProofPdf, setDownloadingProofPdf] = useState(false);
  const [copiedProofText, setCopiedProofText] = useState(false);
  const [togglingSuspend, setTogglingSuspend] = useState(false);

  const selectedUserIdRef = useRef(selectedUserId);
  selectedUserIdRef.current = selectedUserId;
  const tabRef = useRef(tab);
  tabRef.current = tab;
  const chatEndRef = useRef(null);
  const fileRef = useRef(null);
  const typingTimerRef = useRef(null);

  async function loadOverview(silent = false) {
    if (!silent) setLoading(true);
    try {
      const res = await api.adminGetUsersOverview();
      setUsers(res.users || []);
      setRecentPayments(res.recentPayments || []);
      setBugReports(res.bugReports || []);
      setPlans(res.plans || []);
      setChatAiGlobalEnabled(Boolean(res.chatAiGlobalEnabled));
      if (!selectedUserIdRef.current && res.users?.length) {
        setSelectedUserId(res.users[0].id);
      }
    } catch (e) {
      setErr(e.message);
    } finally {
      if (!silent) setLoading(false);
    }
  }

  async function loadChatThread(userId, joinSocket = true) {
    if (!userId) return;
    setChatLoading(true);
    try {
      const res = await api.adminGetUserChatThread(userId);
      setChatData(res);
      setUserTyping(false);
      setUsers((prev) =>
        prev.map((u) => (Number(u.id) === Number(userId) ? { ...u, unread_count: 0 } : u))
      );
      if (joinSocket) {
        const token = sessionStorage.getItem('bugscout_token');
        const socket = token ? getSupportSocket(token) : null;
        if (socket?.connected) {
          socket.emit('chat:join_room', { roomUserId: Number(userId) });
        }
      }
    } catch (e) {
      setErr(e.message);
    } finally {
      setChatLoading(false);
    }
  }

  useEffect(() => {
    loadOverview();
  }, []);

  useEffect(() => {
    if (tab === 'chat' && selectedUserId) {
      loadChatThread(selectedUserId, true);
    } else {
      const token = sessionStorage.getItem('bugscout_token');
      const socket = token ? getSupportSocket(token) : null;
      if (socket?.connected) {
        socket.emit('chat:join_room', { roomUserId: null });
      }
    }
  }, [tab, selectedUserId]);

  useEffect(() => {
    if (tab === 'chat') {
      setTimeout(() => chatEndRef.current?.scrollIntoView({ behavior: 'smooth' }), 60);
    }
  }, [chatData?.messages?.length, userTyping, tab]);

  // Socket.IO Real-time Listeners
  useEffect(() => {
    const token = sessionStorage.getItem('bugscout_token');
    if (!token) return undefined;
    const socket = getSupportSocket(token);
    if (!socket) return undefined;

    const onConnect = () => {
      setSocketConnected(true);
      if (tabRef.current === 'chat' && selectedUserIdRef.current) {
        socket.emit('chat:join_room', { roomUserId: Number(selectedUserIdRef.current) });
      }
    };
    const onDisconnect = () => setSocketConnected(false);

    const onMessage = (incoming) => {
      const roomId = Number(incoming.room_user_id);
      const isActiveOpen = tabRef.current === 'chat' && Number(selectedUserIdRef.current) === roomId;

      if (isActiveOpen) {
        setChatData((prev) => {
          if (!prev) return prev;
          const exists = (prev.messages || []).some((m) => m.id === incoming.id);
          if (exists) return prev;
          return {
            ...prev,
            aiPaused: incoming.sender_role === 'admin' ? true : prev.aiPaused,
            messages: [...(prev.messages || []), incoming],
          };
        });
        if (incoming.sender_role === 'user') {
          socket.emit('chat:join_room', { roomUserId: roomId });
        }
      }

      setUsers((prev) => {
        const updated = prev.map((u) => {
          if (Number(u.id) !== roomId) return u;
          return {
            ...u,
            last_message: incoming.message || (incoming.attachment_image ? '[Mengirim gambar]' : ''),
            last_message_role: incoming.sender_role,
            last_message_at: incoming.created_at,
            ai_paused: incoming.sender_role === 'admin' ? true : u.ai_paused,
            unread_count:
              incoming.sender_role === 'user' && !isActiveOpen ? (u.unread_count || 0) + 1 : 0,
          };
        });
        return [...updated].sort((a, b) => {
          if (b.unread_count !== a.unread_count) return b.unread_count - a.unread_count;
          const at = a.last_message_at ? new Date(a.last_message_at).getTime() : 0;
          const bt = b.last_message_at ? new Date(b.last_message_at).getTime() : 0;
          if (bt !== at) return bt - at;
          return b.id - a.id;
        });
      });
    };

    const onTyping = (data) => {
      if (data.senderRole !== 'user') return;
      if (Number(data.roomUserId) === Number(selectedUserIdRef.current)) {
        setUserTyping(Boolean(data.isTyping));
      }
    };

    const onThreadUpdated = (data) => {
      if (Number(data.userId) === Number(selectedUserIdRef.current)) {
        setChatData((prev) =>
          prev && typeof data.aiPaused === 'boolean' ? { ...prev, aiPaused: data.aiPaused } : prev
        );
      }
      setUsers((prev) =>
        prev.map((u) =>
          Number(u.id) === Number(data.userId) && typeof data.aiPaused === 'boolean'
            ? { ...u, ai_paused: data.aiPaused }
            : u
        )
      );
    };

    const onBillingNotif = () => {
      loadOverview(true);
    };

    socket.on('connect', onConnect);
    socket.on('disconnect', onDisconnect);
    socket.on('chat:message', onMessage);
    socket.on('chat:typing', onTyping);
    socket.on('chat:thread_updated', onThreadUpdated);
    socket.on('billing:notification', onBillingNotif);
    setSocketConnected(socket.connected);

    return () => {
      socket.off('connect', onConnect);
      socket.off('disconnect', onDisconnect);
      socket.off('chat:message', onMessage);
      socket.off('chat:typing', onTyping);
      socket.off('chat:thread_updated', onThreadUpdated);
      socket.off('billing:notification', onBillingNotif);
    };
  }, []);

  const filteredUsers = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return users;
    return users.filter(
      (u) =>
        String(u.user_code || '').toLowerCase().includes(q) ||
        String(u.name || '').toLowerCase().includes(q) ||
        String(u.email || '').toLowerCase().includes(q) ||
        String(u.last_order?.order_code || '').toLowerCase().includes(q)
    );
  }, [users, search]);

  const filteredPayments = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return recentPayments;
    return recentPayments.filter(
      (p) =>
        String(p.order_code || '').toLowerCase().includes(q) ||
        String(p.user_code || '').toLowerCase().includes(q) ||
        String(p.user_name || '').toLowerCase().includes(q) ||
        String(p.user_email || '').toLowerCase().includes(q)
    );
  }, [recentPayments, search]);

  const totalUnreadChats = useMemo(
    () => users.reduce((acc, u) => acc + Number(u.unread_count || 0), 0),
    [users]
  );

  const openBugsCount = useMemo(
    () => bugReports.filter((b) => b.status === 'open' || b.status === 'in_progress').length,
    [bugReports]
  );

  const filteredBugReports = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return bugReports;
    return bugReports.filter(
      (b) =>
        String(b.report_code || '').toLowerCase().includes(q) ||
        String(b.user_code || '').toLowerCase().includes(q) ||
        String(b.user_name || '').toLowerCase().includes(q) ||
        String(b.title || '').toLowerCase().includes(q) ||
        String(b.description || '').toLowerCase().includes(q)
    );
  }, [bugReports, search]);

  function openBugModal(rep) {
    setBugModalReport(rep);
    setBugReplyForm({
      status: rep.status === 'open' ? 'in_progress' : rep.status,
      adminReply: rep.admin_reply || '',
    });
  }

  async function handleSaveBugReply(e) {
    e.preventDefault();
    if (!bugModalReport) return;
    setSavingBugReply(true);
    setErr(null);
    try {
      const res = await api.adminUpdateBugReport(bugModalReport.id, bugReplyForm);
      setMsg(res.message);
      setBugModalReport(null);
      await loadOverview(true);
    } catch (ex) {
      setErr(ex.message);
    } finally {
      setSavingBugReply(false);
    }
  }

  function openEditModal(u) {
    setEditUserModal(u);
    setEditForm({
      scanCredits: Number(u.scan_credits || 0),
      auditCredits: Number(u.audit_credits || 0),
      defenseAccess: Boolean(u.defense_access),
      activePlan: u.active_plan || '',
      durationDays: 0,
      clearExpiry: false,
      isSuspended: Boolean(u.is_suspended),
      regenerateUserCode: false,
    });
  }

  async function handleSaveEditUser(e) {
    e.preventDefault();
    if (!editUserModal) return;
    setSavingEdit(true);
    setErr(null);
    try {
      const res = await api.adminUpdateUserCredits(editUserModal.id, editForm);
      setMsg(res.message);
      setEditUserModal(null);
      await loadOverview(true);
      if (tab === 'chat' && Number(selectedUserId) === Number(editUserModal.id)) {
        await loadChatThread(editUserModal.id, false);
      }
    } catch (ex) {
      setErr(ex.message);
    } finally {
      setSavingEdit(false);
    }
  }

  function openManualModal(u) {
    const defaultPlan = plans.find((p) => p.id === 'scan_single') || plans[0];
    setManualModalUser(u);
    setManualForm({
      planId: defaultPlan ? defaultPlan.id : 'custom',
      scanCredits: defaultPlan ? defaultPlan.scanCredits : 1,
      auditCredits: defaultPlan ? defaultPlan.auditCredits : 0,
      unlockDefense: defaultPlan ? Boolean(defaultPlan.unlockDefense) : false,
      durationDays: defaultPlan ? defaultPlan.durationDays : 0,
      amountPaid: defaultPlan ? String(defaultPlan.price) : '',
      paymentNote: 'Dana sudah masuk ke rekening/QRIS Admin (Aktivasi Manual)',
      sendChatReceipt: true,
    });
  }

  function handleManualPlanSelect(planId) {
    if (planId === 'custom') {
      setManualForm((prev) => ({ ...prev, planId: 'custom' }));
      return;
    }
    const found = plans.find((p) => p.id === planId);
    if (!found) return;
    setManualForm((prev) => ({
      ...prev,
      planId: found.id,
      scanCredits: found.scanCredits,
      auditCredits: found.auditCredits,
      unlockDefense: Boolean(found.unlockDefense),
      durationDays: found.durationDays,
      amountPaid: String(found.price),
    }));
  }

  async function handleSaveManualActivate(e) {
    e.preventDefault();
    if (!manualModalUser) return;
    setSavingManual(true);
    setErr(null);
    try {
      const res = await api.adminManualActivatePayment(manualModalUser.id, {
        ...manualForm,
        amountPaid: Number(manualForm.amountPaid || 0),
      });
      setMsg(res.message);
      setManualModalUser(null);
      await loadOverview(true);
      if (tab === 'chat' && Number(selectedUserId) === Number(manualModalUser.id)) {
        await loadChatThread(manualModalUser.id, false);
      }
    } catch (ex) {
      setErr(ex.message);
    } finally {
      setSavingManual(false);
    }
  }

  async function handleQuickApproveOrder(orderId) {
    setErr(null);
    try {
      const res = await api.adminApproveOrder(orderId, 'Disetujui Admin dari Panel Pembayar Terakhir');
      setMsg(res.message);
      await loadOverview(true);
    } catch (ex) {
      setErr(ex.message);
    }
  }

  async function handleToggleGlobalAi() {
    try {
      const res = await api.adminToggleGlobalChatAi(!chatAiGlobalEnabled);
      setChatAiGlobalEnabled(Boolean(res.chatAiGlobalEnabled));
      setMsg(res.message);
    } catch (ex) {
      setErr(ex.message);
    }
  }

  async function handleToggleThreadAi(userId, nextPaused) {
    try {
      const res = await api.adminToggleThreadAiMode(userId, nextPaused);
      setMsg(res.message);
      setChatData((prev) => (prev ? { ...prev, aiPaused: Boolean(res.aiPaused) } : prev));
      setUsers((prev) =>
        prev.map((u) => (Number(u.id) === Number(userId) ? { ...u, ai_paused: Boolean(res.aiPaused) } : u))
      );
    } catch (ex) {
      setErr(ex.message);
    }
  }

  function emitAdminTyping(isTyping) {
    if (!selectedUserId) return;
    const token = sessionStorage.getItem('bugscout_token');
    const socket = token ? getSupportSocket(token) : null;
    if (socket?.connected) {
      socket.emit('chat:typing', { roomUserId: Number(selectedUserId), isTyping });
    }
  }

  function handleAdminTextChange(val) {
    setChatText(val);
    emitAdminTyping(Boolean(val.trim()));
    if (typingTimerRef.current) clearTimeout(typingTimerRef.current);
    typingTimerRef.current = setTimeout(() => emitAdminTyping(false), 1800);
  }

  async function handleAttachFile(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const img = await compressChatImage(file);
      setChatAttachment(img);
    } catch (ex) {
      setErr(ex.message);
    } finally {
      e.target.value = '';
    }
  }

  async function handleSendAdminChat(e) {
    e.preventDefault();
    if (!selectedUserId || (!chatText.trim() && !chatAttachment) || sendingChat) return;

    const payload = {
      roomUserId: Number(selectedUserId),
      message: chatText.trim(),
      attachmentImage: chatAttachment || null,
    };

    setSendingChat(true);
    emitAdminTyping(false);

    const token = sessionStorage.getItem('bugscout_token');
    const socket = token ? getSupportSocket(token) : null;

    if (socket?.connected) {
      socket.emit('chat:send', payload, async (ack) => {
        setSendingChat(false);
        if (ack?.success) {
          setChatText('');
          setChatAttachment('');
          if (ack.message) {
            setChatData((prev) =>
              prev
                ? {
                    ...prev,
                    aiPaused: true,
                    messages: (prev.messages || []).some((m) => m.id === ack.message.id)
                      ? prev.messages
                      : [...(prev.messages || []), ack.message],
                  }
                : prev
            );
          }
        } else {
          try {
            const res = await api.adminPostChatMessage(selectedUserId, payload);
            setChatText('');
            setChatAttachment('');
            if (res.message) {
              setChatData((prev) =>
                prev
                  ? { ...prev, aiPaused: true, messages: [...(prev.messages || []), res.message] }
                  : prev
              );
            }
          } catch (ex) {
            setErr(ex.message);
          }
        }
      });
      return;
    }

    try {
      const res = await api.adminPostChatMessage(selectedUserId, payload);
      setChatText('');
      setChatAttachment('');
      if (res.message) {
        setChatData((prev) =>
          prev ? { ...prev, aiPaused: true, messages: [...(prev.messages || []), res.message] } : prev
        );
      }
    } catch (ex) {
      setErr(ex.message);
    } finally {
      setSendingChat(false);
    }
  }

  function copyNp(code) {
    if (!code) return;
    navigator.clipboard?.writeText(code);
    setCopiedNp(code);
    setTimeout(() => setCopiedNp(''), 1800);
  }

  function jumpToPaymentOrder(orderCode, fromChat = false) {
    if (!orderCode) return;
    const clean = String(orderCode).replace(/^#/, '').trim();
    setFocusedOrderCode(clean);
    setReturnToChatFromOrder(Boolean(fromChat));
    setSearch(clean);
    setTab('payments');
  }

  async function openTermsProofModal(userId) {
    setTermsProofModal({ loading: true, data: null });
    setCopiedProofText(false);
    try {
      const res = await api.adminGetUserTermsProof(userId);
      setTermsProofModal({ loading: false, data: res });
    } catch (ex) {
      setTermsProofModal(null);
      setErr(ex.message);
    }
  }

  async function handleDownloadProofPdf(userObj) {
    if (!userObj || downloadingProofPdf) return;
    setDownloadingProofPdf(true);
    try {
      const blob = await api.adminDownloadUserTermsProofPdf(userObj.id);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `BugScoutWeb-Bukti-Persetujuan-NP-${userObj.user_code || userObj.id}.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (ex) {
      setErr(ex.message);
    } finally {
      setDownloadingProofPdf(false);
    }
  }

  function handleCopyProofText(proofData) {
    if (!proofData?.user) return;
    const u = proofData.user;
    const scansText = proofData.recentScans?.length
      ? proofData.recentScans
          .slice(0, 8)
          .map((s) => `- ${s.domain_url} (${formatWib(s.created_at)})`)
          .join('\n')
      : '- Belum ada riwayat scan URL.';

    const txt = `BUKTI PERSETUJUAN SYARAT & KETENTUAN LAYANAN — BUGSCOUTWEB
=============================================================
Nama Pengguna       : ${u.name}
Nomor Pengguna (NP) : ${u.user_code || '-'}
Email Google        : ${u.email}
Status Akun         : ${u.is_suspended ? 'NONAKTIF / DIBLOKIR ADMIN' : 'AKTIF'}

REKAM JEJAK DIGITAL PERSETUJUAN ELEKTRONIK:
Status Persetujuan  : ${u.terms_accepted_at ? 'SAH & DISETUJUI SECARA ELEKTRONIK' : 'BELUM MENYETUJUI'}
Versi Ketentuan     : ${u.terms_version || '-'}
Waktu Persetujuan   : ${formatWib(u.terms_accepted_at)}
Alamat IP Pengguna  : ${u.terms_accepted_ip || proofData.auditLog?.ip_address || '-'}
Browser / Perangkat : ${u.terms_user_agent || '-'}
ID Audit Log Server : ${proofData.auditLog?.id ? `#${proofData.auditLog.id}` : '-'}
Hash Integritas     : ${proofData.proofHash || '-'}

RIWAYAT TARGET YANG DIPINDAI AKUN INI:
${scansText}

RINGKASAN KLAUSUL YANG DISETUJUI:
Pengguna menyatakan secara sadar bahwa pemindaian URL/SAST hanya boleh dilakukan pada aset milik sendiri atau dengan izin tertulis sah, dilarang melakukan serangan/DDoS/pemindaian tanpa izin, memikul tanggung jawab hukum pribadi (termasuk UU ITE), serta menyetujui penonaktifan akun permanen bila terbukti melanggar.`;

    navigator.clipboard?.writeText(txt);
    setCopiedProofText(true);
    setTimeout(() => setCopiedProofText(false), 2200);
  }

  async function handleToggleSuspendFromProof(userObj) {
    if (!userObj || togglingSuspend) return;
    setTogglingSuspend(true);
    setErr(null);
    try {
      const nextSuspended = !userObj.is_suspended;
      const res = await api.adminUpdateUserCredits(userObj.id, { isSuspended: nextSuspended });
      setMsg(res.message);
      await Promise.all([loadOverview(true), openTermsProofModal(userObj.id)]);
    } catch (ex) {
      setErr(ex.message);
    } finally {
      setTogglingSuspend(false);
    }
  }

  return (
    <div className={tab === 'chat' ? 'flex-1 min-h-0 flex flex-col gap-3' : 'space-y-5'}>
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 shrink-0">
        <div className="min-w-0">
          <h1 className="text-xl sm:text-2xl font-extrabold text-white flex items-center gap-2">
            <Users className="h-6 w-6 text-cyan-400 shrink-0" />
            <span className="truncate">Manajemen Pengguna, NP &amp; Live Chat</span>
          </h1>
          {tab !== 'chat' && (
            <p className="text-xs text-slate-400 mt-0.5">
              Atur kuota member (NP 5 angka), cek pembayar terakhir &amp; No. Reg, aktivasi dana masuk, Laporan Bug, serta Live Chat Socket.IO + Agen AI.
            </p>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0 whitespace-nowrap">
          <button
            type="button"
            onClick={handleToggleGlobalAi}
            className={`px-3 py-2 rounded-xl text-xs font-bold border flex items-center gap-1.5 transition ${
              chatAiGlobalEnabled
                ? 'bg-indigo-500/20 border-indigo-400/50 text-indigo-200'
                : 'bg-slate-900 border-slate-700 text-slate-400'
            }`}
          >
            <Bot className="h-4 w-4 shrink-0" />
            <span>Agen AI: {chatAiGlobalEnabled ? 'AKTIF' : 'NONAKTIF'}</span>
          </button>

          <button
            type="button"
            onClick={() => loadOverview(false)}
            className="btn-secondary text-xs py-2 px-3"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {msg && (
        <div className="rounded-xl bg-emerald-500/15 border border-emerald-500/40 px-4 py-3 text-xs text-emerald-200 flex items-center justify-between gap-3">
          <span>{msg}</span>
          <button type="button" onClick={() => setMsg(null)} className="text-emerald-300 font-bold">
            ✕
          </button>
        </div>
      )}
      {err && (
        <div className="rounded-xl bg-rose-500/15 border border-rose-500/40 px-4 py-3 text-xs text-rose-200 flex items-center justify-between gap-3">
          <span>{err}</span>
          <button type="button" onClick={() => setErr(null)} className="text-rose-300 font-bold">
            ✕
          </button>
        </div>
      )}

      {/* Navigation Tabs + Search */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-2.5 shrink-0">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setTab('users')}
            className={`px-3 py-2 rounded-xl text-xs font-bold border flex items-center gap-1.5 whitespace-nowrap transition ${
              tab === 'users'
                ? 'bg-cyan-500/20 border-cyan-400/60 text-cyan-200'
                : 'bg-slate-900/70 border-slate-800 text-slate-400 hover:text-white'
            }`}
          >
            <Users className="h-3.5 w-3.5" />
            Pengguna &amp; NP ({users.length})
          </button>

          <button
            type="button"
            onClick={() => setTab('payments')}
            className={`px-3 py-2 rounded-xl text-xs font-bold border flex items-center gap-1.5 whitespace-nowrap transition ${
              tab === 'payments'
                ? 'bg-emerald-500/20 border-emerald-400/60 text-emerald-200'
                : 'bg-slate-900/70 border-slate-800 text-slate-400 hover:text-white'
            }`}
          >
            <Receipt className="h-3.5 w-3.5" />
            Pembayar Terakhir ({recentPayments.length})
          </button>

          <button
            type="button"
            onClick={() => setTab('chat')}
            className={`px-3 py-2 rounded-xl text-xs font-bold border flex items-center gap-1.5 whitespace-nowrap transition ${
              tab === 'chat'
                ? 'bg-indigo-500/20 border-indigo-400/60 text-indigo-200'
                : 'bg-slate-900/70 border-slate-800 text-slate-400 hover:text-white'
            }`}
          >
            <MessageSquare className="h-3.5 w-3.5" />
            Live Chat
            {totalUnreadChats > 0 && (
              <span className="px-1.5 py-0.5 rounded-full bg-rose-500 text-white text-[10px] font-black">
                {totalUnreadChats}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setTab('bugs')}
            className={`px-3 py-2 rounded-xl text-xs font-bold border flex items-center gap-1.5 whitespace-nowrap transition ${
              tab === 'bugs'
                ? 'bg-rose-500/20 border-rose-400/60 text-rose-200'
                : 'bg-slate-900/70 border-slate-800 text-slate-400 hover:text-white'
            }`}
          >
            <Bug className="h-3.5 w-3.5" />
            Laporan Bug ({bugReports.length})
            {openBugsCount > 0 && (
              <span className="px-1.5 py-0.5 rounded-full bg-rose-500 text-white text-[10px] font-black">
                {openBugsCount}
              </span>
            )}
          </button>
        </div>

        {tab !== 'chat' && (
          <div className="relative w-full xl:w-64 shrink-0">
            <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari NP, Nama, No. Reg..."
              className="w-full rounded-xl bg-slate-900/90 border border-slate-700/80 pl-8 pr-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-cyan-400"
            />
          </div>
        )}
      </div>

      {/* TAB 1: MANAJEMEN PENGGUNA & NP */}
      {tab === 'users' && (
        <div className="grid grid-cols-1 gap-3">
          {filteredUsers.length === 0 ? (
            <div className="glass-panel p-8 text-center text-xs text-slate-400">
              {loading ? 'Memuat daftar pengguna...' : 'Belum ada pengguna yang cocok dengan pencarian.'}
            </div>
          ) : (
            filteredUsers.map((u) => {
              const isMonthly =
                u.active_plan === 'complete_monthly' &&
                (!u.plan_expires_at || new Date(u.plan_expires_at).getTime() > Date.now());

              return (
                <div
                  key={u.id}
                  className="glass-panel p-4 sm:p-5 flex flex-col xl:flex-row xl:items-center justify-between gap-4 border-slate-800 hover:border-cyan-500/35 transition"
                >
                  <div className="space-y-2 min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <button
                        type="button"
                        onClick={() => copyNp(u.user_code)}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-cyan-500/15 border border-cyan-400/50 text-cyan-200 font-mono text-xs font-black hover:bg-cyan-500/25"
                        title="Klik salin NP 5 angka pengguna"
                      >
                        NP: {u.user_code || '-----'}
                        {copiedNp === u.user_code ? (
                          <Check className="h-3 w-3 text-emerald-300" />
                        ) : (
                          <Copy className="h-3 w-3" />
                        )}
                      </button>

                      <span className="text-sm font-extrabold text-white flex items-center gap-1.5">
                        {u.is_online && (
                          <span
                            className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse"
                            title="Pengguna sedang online"
                          />
                        )}
                        {u.name}
                      </span>

                      <span className="text-xs font-mono text-slate-400">{u.email}</span>

                      {u.is_suspended ? (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-500/20 text-rose-300 border border-rose-500/40">
                          NONAKTIF
                        </span>
                      ) : isMonthly ? (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/40">
                          ★ MEMBER PRO
                        </span>
                      ) : u.scan_credits > 0 || u.audit_credits > 0 ? (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-cyan-500/15 text-cyan-200 border border-cyan-500/40">
                          KUOTA AKTIF
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-800 text-slate-400 border border-slate-700">
                          BELUM BAYAR
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-3 text-xs text-slate-300">
                      <span>
                        Scan Website: <strong className="text-cyan-300">{u.scan_credits}x</strong>
                      </span>
                      <span>•</span>
                      <span>
                        Audit SAST: <strong className="text-emerald-300">{u.audit_credits}x</strong>
                      </span>
                      <span>•</span>
                      <span>
                        Penanganan Celah:{' '}
                        <strong className={u.defense_access ? 'text-emerald-300' : 'text-slate-500'}>
                          {u.defense_access ? 'Aktif' : 'Terkunci'}
                        </strong>
                      </span>
                      {u.plan_expires_at && (
                        <>
                          <span>•</span>
                          <span className="text-amber-300 font-mono text-[11px]">
                            Habis: {formatWib(u.plan_expires_at)}
                          </span>
                        </>
                      )}
                    </div>

                    {u.terms_accepted_at ? (
                      <div className="text-[10px] font-mono text-emerald-300/90 flex items-center gap-2 flex-wrap">
                        <span>
                          ✓ Bukti S&amp;K Disetujui ({u.terms_version || 'v1'}) •{' '}
                          {formatWib(u.terms_accepted_at)}
                        </span>
                        {u.terms_accepted_ip && <span>• IP: {u.terms_accepted_ip}</span>}
                        <button
                          type="button"
                          onClick={() => openTermsProofModal(u.id)}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-400/45 text-emerald-200 hover:bg-emerald-500/30 font-sans font-bold transition"
                        >
                          <FileCheck2 className="h-3 w-3" /> Lihat / Cetak Bukti S&amp;K
                        </button>
                      </div>
                    ) : (
                      <div className="text-[10px] font-mono text-amber-300/80 flex items-center gap-2 flex-wrap">
                        <span>⚠ Belum mencentang Syarat &amp; Ketentuan Layanan</span>
                        <button
                          type="button"
                          onClick={() => openTermsProofModal(u.id)}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-800 border border-slate-700 text-slate-300 hover:border-cyan-400 font-sans font-bold transition"
                        >
                          <FileCheck2 className="h-3 w-3" /> Lihat Status S&amp;K
                        </button>
                      </div>
                    )}

                    {u.last_order ? (
                      <div className="text-[11px] text-slate-400 flex items-center gap-2 flex-wrap">
                        <span>Pembayaran Terakhir:</span>
                        <button
                          type="button"
                          onClick={() => jumpToPaymentOrder(u.last_order.order_code, false)}
                          className="font-mono font-bold text-cyan-300 hover:text-cyan-200 underline decoration-cyan-500/50 underline-offset-2"
                          title="Klik langsung ke Pembayar Terakhir untuk transaksi ini"
                        >
                          #{u.last_order.order_code} ↗
                        </button>
                        <span>({u.last_order.plan_name} — {formatRupiah(u.last_order.total_amount)})</span>
                        <span
                          className={`px-1.5 py-0.5 rounded text-[10px] font-bold uppercase ${
                            u.last_order.status === 'paid'
                              ? 'bg-emerald-500/20 text-emerald-300'
                              : u.last_order.status === 'waiting_verification'
                              ? 'bg-amber-500/20 text-amber-200'
                              : 'bg-slate-800 text-slate-400'
                          }`}
                        >
                          {u.last_order.status}
                        </span>
                      </div>
                    ) : (
                      <div className="text-[11px] text-slate-500">
                        Belum pernah membuat tagihan / pembayaran.
                      </div>
                    )}
                  </div>

                  {/* Tombol Aksi Admin */}
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => openManualModal(u)}
                      className="btn-primary text-xs py-2 px-3"
                      title="Aktifkan paket/kuota jika dana sudah masuk tapi belum masuk sistem"
                    >
                      <PlusCircle className="h-3.5 w-3.5" />
                      Aktivasi / Dana Masuk
                    </button>

                    <button
                      type="button"
                      onClick={() => openEditModal(u)}
                      className="btn-secondary text-xs py-2 px-3"
                    >
                      <Sliders className="h-3.5 w-3.5" />
                      Atur Kuota &amp; Status
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setSelectedUserId(u.id);
                        setTab('chat');
                      }}
                      className="relative px-3 py-2 rounded-xl bg-indigo-500/20 border border-indigo-400/50 text-indigo-200 hover:bg-indigo-500/30 text-xs font-bold flex items-center gap-1.5 transition"
                    >
                      <MessageSquare className="h-3.5 w-3.5" />
                      Chat
                      {u.unread_count > 0 && (
                        <span className="px-1.5 py-0.5 rounded-full bg-rose-500 text-white text-[10px] font-black">
                          {u.unread_count}
                        </span>
                      )}
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {/* TAB 2: PEMBAYAR TERAKHIR & NO. REGISTRASI PEMBAYARAN */}
      {tab === 'payments' && (
        <div className="glass-panel p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-extrabold text-white flex items-center gap-2">
                <Wallet className="h-5 w-5 text-emerald-400" />
                Urutan Pembayar Terakhir &amp; Nomor Registrasi Pembayaran
              </h2>
              <p className="text-xs text-slate-400">
                Cocokkan mutasi dana yang masuk dengan <strong>No. Reg Pembayaran (#BSW-...)</strong>,{' '}
                <strong>Kode Pengguna (NP 5 Digit)</strong>, nominal, dan waktu bayar WIB.
              </p>
            </div>

            {(focusedOrderCode || search || returnToChatFromOrder) && (
              <div className="flex items-center gap-2 flex-wrap">
                {returnToChatFromOrder && (
                  <button
                    type="button"
                    onClick={() => {
                      setReturnToChatFromOrder(false);
                      setFocusedOrderCode('');
                      setSearch('');
                      setTab('chat');
                    }}
                    className="px-3 py-1.5 rounded-xl bg-indigo-500/20 border border-indigo-400/50 text-indigo-200 hover:bg-indigo-500/30 text-xs font-bold transition"
                  >
                    ← Kembali ke Live Chat
                  </button>
                )}
                {(focusedOrderCode || search) && (
                  <button
                    type="button"
                    onClick={() => {
                      setFocusedOrderCode('');
                      setSearch('');
                    }}
                    className="btn-secondary text-xs py-1.5 px-3"
                  >
                    Tampilkan Semua ({recentPayments.length})
                  </button>
                )}
              </div>
            )}
          </div>

          {filteredPayments.length === 0 ? (
            <div className="text-xs text-slate-400 py-6 text-center">
              Belum ada data transaksi pembayaran.
            </div>
          ) : (
            <div className="space-y-2.5">
              {filteredPayments.map((ord) => {
                const isPaid = ord.status === 'paid';
                const isWaiting = ord.status === 'waiting_verification';
                const isFocused =
                  focusedOrderCode &&
                  String(ord.order_code || '').toLowerCase() === focusedOrderCode.toLowerCase();

                return (
                  <div
                    key={ord.id}
                    className={`rounded-xl p-4 border flex flex-col lg:flex-row lg:items-center justify-between gap-4 transition ${
                      isFocused
                        ? 'bg-cyan-500/15 border-cyan-400 ring-2 ring-cyan-400/50 shadow-lg shadow-cyan-500/20'
                        : isWaiting
                        ? 'bg-amber-500/10 border-amber-500/40'
                        : isPaid
                        ? 'bg-emerald-500/5 border-emerald-500/30'
                        : 'bg-slate-950/75 border-slate-800'
                    }`}
                  >
                    <div className="space-y-1.5 min-w-0 flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="px-2.5 py-0.5 rounded bg-cyan-500/20 border border-cyan-500/40 font-mono text-xs font-black text-cyan-200">
                          No. Reg: #{ord.order_code}
                        </span>
                        <span className="px-2 py-0.5 rounded bg-indigo-500/20 border border-indigo-500/40 font-mono text-xs font-bold text-indigo-200">
                          NP: {ord.user_code || '-----'}
                        </span>
                        <span className="text-sm font-bold text-white">{ord.user_name}</span>
                        <span className="text-xs text-slate-400 font-mono">({ord.user_email})</span>
                      </div>

                      <div className="flex flex-wrap items-center gap-3 text-xs">
                        <span className="font-bold text-slate-200">{ord.plan_name}</span>
                        <span className="font-mono font-black text-emerald-300">
                          {formatRupiah(ord.total_amount)}
                        </span>
                        <span className="px-2 py-0.5 rounded bg-slate-800 text-[10px] font-mono text-slate-300">
                          {ord.payment_method === 'manual_admin' ? 'Aktivasi Manual Admin' : 'QRIS'}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-mono">
                        <span className="px-2 py-0.5 rounded bg-slate-900 border border-slate-700 text-slate-300">
                          🕒 Buat QRIS: {formatWib(ord.created_at)}
                        </span>
                        {ord.proof_submitted_at && (
                          <span className="px-2 py-0.5 rounded bg-cyan-500/15 border border-cyan-500/40 text-cyan-200">
                            📤 Submit Bukti: {formatWib(ord.proof_submitted_at)}
                          </span>
                        )}
                        {ord.paid_at && (
                          <span className="px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/40 text-emerald-200">
                            ✅ ACC/Lunas: {formatWib(ord.paid_at)}
                          </span>
                        )}
                      </div>

                      {(ord.payer_note || ord.admin_note || ord.ai_summary) && (
                        <div className="text-[11px] text-slate-300 space-y-0.5">
                          {ord.payer_note && <div>Catatan Pembeli: {ord.payer_note}</div>}
                          {ord.admin_note && <div className="text-emerald-300">Catatan Admin: {ord.admin_note}</div>}
                          {ord.ai_summary && <div className="text-indigo-200">AI Vision: {ord.ai_summary}</div>}
                        </div>
                      )}
                    </div>

                    <div className="flex items-center gap-3 shrink-0">
                      {ord.proof_image_data && (
                        <img
                          src={ord.proof_image_data}
                          alt="Bukti"
                          onClick={() => setZoomImg(ord.proof_image_data)}
                          className="h-14 w-14 rounded-lg object-cover border border-cyan-500/40 cursor-zoom-in bg-white"
                          title="Klik perbesar bukti transfer"
                        />
                      )}

                      <div className="flex flex-col items-end gap-2">
                        <span
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold border ${
                            isPaid
                              ? 'bg-emerald-500/20 border-emerald-500/40 text-emerald-300'
                              : isWaiting
                              ? 'bg-amber-500/20 border-amber-500/40 text-amber-200'
                              : 'bg-slate-800 border-slate-700 text-slate-400'
                          }`}
                        >
                          {isPaid ? (
                            <CheckCircle2 className="h-3.5 w-3.5" />
                          ) : isWaiting ? (
                            <Clock className="h-3.5 w-3.5" />
                          ) : (
                            <XCircle className="h-3.5 w-3.5" />
                          )}
                          {ord.status.toUpperCase()}
                        </span>

                        {isWaiting && (
                          <button
                            type="button"
                            onClick={() => handleQuickApproveOrder(ord.id)}
                            className="btn-primary text-[11px] py-1.5 px-3"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" /> ACC &amp; Aktifkan
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: LIVE CHAT REAL-TIME SOCKET.IO + AGEN AI */}
      {tab === 'chat' && (
        <div className="flex-1 min-h-[420px] grid grid-cols-1 lg:grid-cols-12 gap-3 overflow-hidden">
          {/* Sidebar Daftar Percakapan */}
          <div className="lg:col-span-4 glass-panel flex flex-col h-full min-h-0 overflow-hidden">
            <div className="p-3 border-b border-slate-800 space-y-2">
              <div className="flex items-center justify-between text-xs font-bold text-white">
                <span>Daftar Chat Member ({filteredUsers.length})</span>
                <span
                  className={`text-[10px] font-mono ${
                    socketConnected ? 'text-emerald-300' : 'text-amber-300'
                  }`}
                >
                  {socketConnected ? '● Socket.IO Live' : '○ Menghubungkan...'}
                </span>
              </div>
              <div className="relative">
                <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Cari NP / Nama..."
                  className="w-full rounded-lg bg-slate-950 border border-slate-800 pl-8 pr-2.5 py-1.5 text-xs text-white"
                />
              </div>
            </div>

            <div className="flex-1 overflow-y-auto divide-y divide-slate-800/70">
              {filteredUsers.map((u) => {
                const active = Number(selectedUserId) === Number(u.id);
                return (
                  <button
                    key={u.id}
                    type="button"
                    onClick={() => setSelectedUserId(u.id)}
                    className={`w-full text-left p-3.5 transition space-y-1 ${
                      active ? 'bg-cyan-500/15 border-l-2 border-l-cyan-400' : 'hover:bg-slate-900/60'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="px-1.5 py-0.5 rounded bg-cyan-500/20 text-cyan-200 font-mono text-[10px] font-bold shrink-0">
                          NP {u.user_code || '-----'}
                        </span>
                        <span className="text-xs font-bold text-white truncate">{u.name}</span>
                        {u.is_online && <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 shrink-0" />}
                      </div>

                      {u.unread_count > 0 && (
                        <span className="px-1.5 py-0.5 rounded-full bg-rose-500 text-white text-[10px] font-black shrink-0">
                          {u.unread_count}
                        </span>
                      )}
                    </div>

                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span className="text-slate-400 truncate">
                        {u.last_message || u.email}
                      </span>
                      <span
                        className={`text-[9px] font-bold shrink-0 ${
                          u.ai_paused || !chatAiGlobalEnabled ? 'text-emerald-300' : 'text-indigo-300'
                        }`}
                      >
                        {u.ai_paused || !chatAiGlobalEnabled ? 'Admin' : 'AI Siaga'}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Room Chat Aktif */}
          <div className="lg:col-span-8 glass-panel flex flex-col h-full min-h-0 overflow-hidden">
            {!selectedUserId ? (
              <div className="flex-1 flex items-center justify-center text-xs text-slate-400">
                Pilih pengguna di sebelah kiri untuk membuka Live Chat.
              </div>
            ) : (
              <>
                {/* Room Header */}
                <div className="px-4 py-3 border-b border-slate-800 bg-slate-950/70 flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="px-2 py-0.5 rounded bg-cyan-500/20 border border-cyan-400/50 font-mono text-xs font-black text-cyan-200">
                        NP: {chatData?.user?.user_code || '-----'}
                      </span>
                      <span className="text-sm font-extrabold text-white">
                        {chatData?.user?.name || 'Memuat...'}
                      </span>
                      <span className="text-xs font-mono text-slate-400">
                        {chatData?.user?.email}
                      </span>
                    </div>
                    {chatData?.user && (
                      <div className="text-[11px] text-slate-400 mt-1 flex flex-wrap items-center gap-2">
                        <span>
                          Kuota: <strong className="text-cyan-300">{chatData.user.scan_credits}x Scan</strong> •{' '}
                          <strong className="text-emerald-300">{chatData.user.audit_credits}x SAST</strong>
                        </span>
                        {chatData.orders?.[0] && (
                          <span>
                            • Reg Terakhir:{' '}
                            <button
                              type="button"
                              onClick={() => jumpToPaymentOrder(chatData.orders[0].order_code, true)}
                              className="font-mono font-bold text-amber-300 hover:text-cyan-200 underline decoration-amber-400/50 underline-offset-2 transition"
                              title="Klik untuk langsung membuka pembayaran ini di Tab Pembayar Terakhir"
                            >
                              #{chatData.orders[0].order_code} ({chatData.orders[0].status}) ↗
                            </button>
                          </span>
                        )}
                      </div>
                    )}
                  </div>

                  {chatData?.user && (
                    <div className="flex items-center gap-2 flex-wrap">
                      <button
                        type="button"
                        onClick={() => openManualModal(chatData.user)}
                        className="btn-primary text-[11px] py-1.5 px-3"
                      >
                        <PlusCircle className="h-3.5 w-3.5" />
                        + Aktivasi Manual
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          handleToggleThreadAi(chatData.user.id, !chatData.aiPaused)
                        }
                        className={`px-3 py-1.5 rounded-xl text-[11px] font-bold border flex items-center gap-1.5 transition ${
                          chatData.aiPaused
                            ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-200'
                            : 'bg-indigo-500/20 border-indigo-400/50 text-indigo-200'
                        }`}
                        title="Saat Admin membalas, AI otomatis dijeda agar tidak menyela"
                      >
                        {chatData.aiPaused ? (
                          <>
                            <ShieldCheck className="h-3.5 w-3.5" /> Mode Admin (AI Jeda)
                          </>
                        ) : (
                          <>
                            <Bot className="h-3.5 w-3.5" /> Agen AI Siaga
                          </>
                        )}
                      </button>
                    </div>
                  )}
                </div>

                {/* Messages */}
                <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-slate-950/50">
                  {chatLoading ? (
                    <div className="h-full flex items-center justify-center text-xs text-slate-400 gap-2">
                      <Loader2 className="h-4 w-4 animate-spin text-cyan-400" />
                      Memuat riwayat chat...
                    </div>
                  ) : !chatData?.messages?.length ? (
                    <div className="h-full flex flex-col items-center justify-center text-center text-xs text-slate-400 space-y-2">
                      <Sparkles className="h-6 w-6 text-cyan-400" />
                      <p>Belum ada pesan dengan member ini. Mulai percakapan di bawah!</p>
                    </div>
                  ) : (
                    chatData.messages.map((m) => {
                      const isAdminMsg = m.sender_role === 'admin';
                      const isAi = m.sender_role === 'ai';
                      const isSystem = m.sender_role === 'system';

                      if (isSystem) {
                        return (
                          <div
                            key={m.id}
                            className="rounded-xl bg-emerald-500/10 border border-emerald-500/30 px-3.5 py-2.5 text-[11px] text-emerald-200 whitespace-pre-line"
                          >
                            {m.message}
                          </div>
                        );
                      }

                      return (
                        <div
                          key={m.id}
                          className={`flex flex-col ${isAdminMsg || isAi ? 'items-end' : 'items-start'}`}
                        >
                          <div className="flex items-center gap-1.5 mb-0.5 px-1 text-[10px]">
                            <span
                              className={`font-bold flex items-center gap-1 ${
                                isAi
                                  ? 'text-indigo-300'
                                  : isAdminMsg
                                  ? 'text-emerald-300'
                                  : 'text-cyan-300'
                              }`}
                            >
                              {isAi && <Bot className="h-3 w-3" />}
                              {m.sender_name}
                            </span>
                            <span className="text-slate-500">{formatWib(m.created_at)}</span>
                          </div>

                          <div
                            className={`max-w-[80%] rounded-2xl px-3.5 py-2.5 text-xs space-y-2 ${
                              isAdminMsg
                                ? 'bg-emerald-500/20 border border-emerald-500/40 text-white rounded-tr-sm'
                                : isAi
                                ? 'bg-indigo-500/20 border border-indigo-500/40 text-indigo-100 rounded-tr-sm'
                                : 'bg-slate-900 border border-slate-700 text-slate-100 rounded-tl-sm'
                            }`}
                          >
                            {m.related_order_code && (
                              <div className="border-b border-white/10 pb-1">
                                <button
                                  type="button"
                                  onClick={() => jumpToPaymentOrder(m.related_order_code, true)}
                                  className="text-[10px] font-mono text-amber-300 hover:text-cyan-200 underline decoration-amber-400/50 underline-offset-2 transition"
                                  title="Klik untuk langsung cek detail & bukti bayar di Pembayar Terakhir"
                                >
                                  No. Reg: #{m.related_order_code} ↗
                                </button>
                              </div>
                            )}
                            {m.attachment_image && (
                              <img
                                src={m.attachment_image}
                                alt="Lampiran"
                                onClick={() => setZoomImg(m.attachment_image)}
                                className="max-h-52 rounded-lg border border-white/15 cursor-zoom-in bg-white"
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

                  {userTyping && (
                    <div className="text-[11px] text-cyan-300 italic flex items-center gap-1.5">
                      <Loader2 className="h-3 w-3 animate-spin" />
                      Member sedang mengetik...
                    </div>
                  )}
                  <div ref={chatEndRef} />
                </div>

                {chatAttachment && (
                  <div className="px-4 py-2 bg-slate-900 border-t border-slate-800 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <img
                        src={chatAttachment}
                        alt="Preview"
                        className="h-10 w-10 rounded object-cover border border-cyan-500/40 bg-white"
                      />
                      <span className="text-xs text-cyan-200">Gambar siap dikirim ke member</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setChatAttachment('')}
                      className="text-xs text-rose-300"
                    >
                      Hapus
                    </button>
                  </div>
                )}

                <form
                  onSubmit={handleSendAdminChat}
                  className="p-3 bg-slate-900/95 border-t border-slate-800 flex items-center gap-2"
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
                    className="p-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-cyan-300"
                    title="Kirim Gambar"
                  >
                    <ImagePlus className="h-4 w-4" />
                  </button>

                  <input
                    type="text"
                    value={chatText}
                    onChange={(e) => handleAdminTextChange(e.target.value)}
                    placeholder="Balas member sebagai Admin (AI otomatis mundur saat Anda membalas)..."
                    className="flex-1 rounded-xl bg-slate-950 border border-slate-700 px-3.5 py-2.5 text-xs text-white focus:outline-none focus:border-emerald-400"
                  />

                  <button
                    type="submit"
                    disabled={sendingChat || (!chatText.trim() && !chatAttachment)}
                    className="btn-primary py-2.5 px-4 text-xs disabled:opacity-40"
                  >
                    {sendingChat ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                    Kirim
                  </button>
                </form>
              </>
            )}
          </div>
        </div>
      )}

      {/* MODAL EDIT KUOTA & STATUS PENGGUNA */}
      {editUserModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveEditUser}
            className="w-full max-w-md rounded-2xl bg-slate-900 border border-cyan-500/40 p-6 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-extrabold text-white">
                Atur Pengguna • NP {editUserModal.user_code}
              </h3>
              <button
                type="button"
                onClick={() => setEditUserModal(null)}
                className="text-slate-400 hover:text-white"
              >
                ✕
              </button>
            </div>
            <div className="text-xs text-slate-400">
              {editUserModal.name} ({editUserModal.email})
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-slate-300 mb-1">Kuota Scan Website</label>
                <input
                  type="number"
                  min={0}
                  value={editForm.scanCredits}
                  onChange={(e) => setEditForm((p) => ({ ...p, scanCredits: Number(e.target.value) }))}
                  className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-sm text-white"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-300 mb-1">Kuota Audit SAST</label>
                <input
                  type="number"
                  min={0}
                  value={editForm.auditCredits}
                  onChange={(e) => setEditForm((p) => ({ ...p, auditCredits: Number(e.target.value) }))}
                  className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-sm text-white"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs text-slate-300 mb-1">
                Perpanjang / Set Masa Aktif (Hari, 0 = tidak ubah)
              </label>
              <input
                type="number"
                min={0}
                value={editForm.durationDays}
                onChange={(e) => setEditForm((p) => ({ ...p, durationDays: Number(e.target.value) }))}
                className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-sm text-white"
              />
            </div>

            <div className="space-y-2 text-xs text-slate-200">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={editForm.defenseAccess}
                  onChange={(e) => setEditForm((p) => ({ ...p, defenseAccess: e.target.checked }))}
                />
                <span>Buka Akses Penanganan Celah &amp; Master PDF</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={editForm.isSuspended}
                  onChange={(e) => setEditForm((p) => ({ ...p, isSuspended: e.target.checked }))}
                />
                <span className="text-rose-300 flex items-center gap-1">
                  <Ban className="h-3.5 w-3.5" /> Nonaktifkan / Tangguhkan Akun Ini
                </span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={editForm.regenerateUserCode}
                  onChange={(e) =>
                    setEditForm((p) => ({ ...p, regenerateUserCode: e.target.checked }))
                  }
                />
                <span>Acak ulang Kode NP 5 angka</span>
              </label>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditUserModal(null)}
                className="btn-secondary text-xs py-2 px-4"
              >
                Batal
              </button>
              <button type="submit" disabled={savingEdit} className="btn-primary text-xs py-2 px-4">
                {savingEdit ? 'Menyimpan...' : 'Simpan Pengaturan'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MODAL AKTIVASI MANUAL (DANA MASUK TAPI TIDAK TERCATAT SISTEM) */}
      {manualModalUser && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveManualActivate}
            className="w-full max-w-lg rounded-2xl bg-slate-900 border border-emerald-500/40 p-6 space-y-4 shadow-2xl max-h-[92vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-extrabold text-white flex items-center gap-2">
                <Wallet className="h-5 w-5 text-emerald-400" />
                Aktivasi Manual Dana Masuk • NP {manualModalUser.user_code}
              </h3>
              <button
                type="button"
                onClick={() => setManualModalUser(null)}
                className="text-slate-400 hover:text-white"
              >
                ✕
              </button>
            </div>

            <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/30 p-3 text-xs text-emerald-200">
              Penerima: <strong>{manualModalUser.name}</strong> ({manualModalUser.email}). Sistem
              akan membuat <strong>No. Registrasi Pembayaran resmi (#BSW-...)</strong> berstatus{' '}
              <strong>PAID</strong> agar tercatat rapi di Pembayar Terakhir.
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-300 mb-1">
                Pilih Paket / Kuota Custom
              </label>
              <select
                value={manualForm.planId}
                onChange={(e) => handleManualPlanSelect(e.target.value)}
                className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-xs text-white"
              >
                {plans.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} — {formatRupiah(p.price)}
                  </option>
                ))}
                <option value="custom">Custom Tambah Kuota Sendiri</option>
              </select>
            </div>

            {manualForm.planId === 'custom' && (
              <div className="grid grid-cols-3 gap-2.5">
                <div>
                  <label className="block text-[11px] text-slate-300 mb-1">+ Scan</label>
                  <input
                    type="number"
                    min={0}
                    value={manualForm.scanCredits}
                    onChange={(e) =>
                      setManualForm((p) => ({ ...p, scanCredits: Number(e.target.value) }))
                    }
                    className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-xs text-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-300 mb-1">+ Audit SAST</label>
                  <input
                    type="number"
                    min={0}
                    value={manualForm.auditCredits}
                    onChange={(e) =>
                      setManualForm((p) => ({ ...p, auditCredits: Number(e.target.value) }))
                    }
                    className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-xs text-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-300 mb-1">+ Masa (Hari)</label>
                  <input
                    type="number"
                    min={0}
                    value={manualForm.durationDays}
                    onChange={(e) =>
                      setManualForm((p) => ({ ...p, durationDays: Number(e.target.value) }))
                    }
                    className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-xs text-white"
                  />
                </div>
              </div>
            )}

            <div>
              <label className="block text-xs font-bold text-slate-300 mb-1">
                Nominal Dana Masuk (Rp)
              </label>
              <input
                type="number"
                min={0}
                value={manualForm.amountPaid}
                onChange={(e) => setManualForm((p) => ({ ...p, amountPaid: e.target.value }))}
                placeholder="Mis. 5000"
                className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-xs text-white font-mono"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-300 mb-1">
                Catatan / No. Referensi Bank
              </label>
              <input
                type="text"
                value={manualForm.paymentNote}
                onChange={(e) => setManualForm((p) => ({ ...p, paymentNote: e.target.value }))}
                className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-xs text-white"
              />
            </div>

            <label className="flex items-center gap-2 text-xs text-slate-200 cursor-pointer">
              <input
                type="checkbox"
                checked={manualForm.sendChatReceipt}
                onChange={(e) =>
                  setManualForm((p) => ({ ...p, sendChatReceipt: e.target.checked }))
                }
              />
              <span>Kirim struk aktivasi otomatis ke Live Chat member ini</span>
            </label>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setManualModalUser(null)}
                className="btn-secondary text-xs py-2 px-4"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={savingManual}
                className="btn-primary text-xs py-2 px-4"
              >
                {savingManual ? 'Mengaktifkan...' : '✓ Aktifkan & Catat No. Reg'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* TAB 4: LAPORAN BUG / ERROR SISTEM DARI USER */}
      {tab === 'bugs' && (
        <div className="glass-panel p-5 space-y-4">
          <div>
            <h2 className="text-base font-extrabold text-white flex items-center gap-2">
              <Bug className="h-5 w-5 text-rose-400" />
              Kotak Laporan Bug &amp; Error Sistem dari Pengguna
            </h2>
            <p className="text-xs text-slate-400">
              Setiap laporan kendala yang dikirim pengguna lewat menu <strong>FAQ &amp; Lapor Bug</strong> langsung masuk ke sini beserta NP 5 digit, screenshot, dan deskripsi masalahnya.
            </p>
          </div>

          {filteredBugReports.length === 0 ? (
            <div className="text-xs text-slate-400 py-6 text-center">
              Belum ada laporan bug yang dikirim pengguna.
            </div>
          ) : (
            <div className="space-y-3">
              {filteredBugReports.map((rep) => {
                const stMap = {
                  open: { label: 'BARU', cls: 'bg-amber-500/20 text-amber-200 border-amber-500/40', Icon: Clock },
                  in_progress: { label: 'DIPROSES', cls: 'bg-cyan-500/20 text-cyan-200 border-cyan-500/40', Icon: AlertTriangle },
                  resolved: { label: 'SELESAI', cls: 'bg-emerald-500/20 text-emerald-200 border-emerald-500/40', Icon: CheckCircle2 },
                  rejected: { label: 'DITUTUP', cls: 'bg-rose-500/20 text-rose-200 border-rose-500/40', Icon: XCircle },
                };
                const st = stMap[rep.status] || stMap.open;
                const StIcon = st.Icon;

                return (
                  <div
                    key={rep.id}
                    className={`rounded-xl p-4 border flex flex-col lg:flex-row lg:items-center justify-between gap-4 ${
                      rep.status === 'open'
                        ? 'bg-rose-500/5 border-rose-500/40'
                        : 'bg-slate-950/75 border-slate-800'
                    }`}
                  >
                    <div className="space-y-1.5 min-w-0 flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="px-2 py-0.5 rounded bg-rose-500/20 border border-rose-400/40 font-mono text-xs font-black text-rose-200">
                          #{rep.report_code}
                        </span>
                        <span className="px-2 py-0.5 rounded bg-indigo-500/20 border border-indigo-400/40 font-mono text-xs font-bold text-indigo-200">
                          NP: {rep.user_code || '-----'}
                        </span>
                        <span className="text-xs font-bold text-white">{rep.user_name}</span>
                        <span className="text-[11px] font-mono text-slate-400">({rep.user_email})</span>
                      </div>

                      <div className="text-sm font-extrabold text-white">{rep.title}</div>
                      <div className="text-xs text-slate-300 whitespace-pre-line">{rep.description}</div>
                      <div className="text-[10px] font-mono text-slate-400">
                        Kategori: {rep.category} {rep.page_url ? `• Halaman: ${rep.page_url}` : ''} •{' '}
                        {formatWib(rep.created_at)}
                      </div>
                      {rep.admin_reply && (
                        <div className="rounded-lg bg-emerald-500/10 border border-emerald-500/30 p-2 text-xs text-emerald-200">
                          <strong>Balasan Admin:</strong> {rep.admin_reply}
                        </div>
                      )}
                    </div>

                    <div className="flex items-center gap-3 shrink-0">
                      {rep.screenshot_data && (
                        <img
                          src={rep.screenshot_data}
                          alt="Screenshot Bug"
                          onClick={() => setZoomImg(rep.screenshot_data)}
                          className="h-16 w-16 rounded-lg object-cover border border-rose-400/40 cursor-zoom-in bg-white"
                          title="Klik perbesar screenshot bug"
                        />
                      )}

                      <div className="flex flex-col items-end gap-2">
                        <span
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-bold border ${st.cls}`}
                        >
                          <StIcon className="h-3 w-3" /> {st.label}
                        </span>
                        <button
                          type="button"
                          onClick={() => openBugModal(rep)}
                          className="btn-primary text-xs py-1.5 px-3"
                        >
                          Tanggapi / Ubah Status
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* MODAL TANGGAPI LAPORAN BUG USER */}
      {bugModalReport && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveBugReply}
            className="w-full max-w-md rounded-2xl bg-slate-900 border border-rose-500/40 p-6 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-extrabold text-white">
                Tanggapi #{bugModalReport.report_code}
              </h3>
              <button
                type="button"
                onClick={() => setBugModalReport(null)}
                className="text-slate-400 hover:text-white"
              >
                ✕
              </button>
            </div>
            <div className="text-xs text-slate-300 font-semibold">{bugModalReport.title}</div>

            <div>
              <label className="block text-xs font-bold text-slate-300 mb-1">Status Penanganan</label>
              <select
                value={bugReplyForm.status}
                onChange={(e) => setBugReplyForm((p) => ({ ...p, status: e.target.value }))}
                className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-xs text-white"
              >
                <option value="open">Baru (Open)</option>
                <option value="in_progress">Sedang Dicek / Diperbaiki</option>
                <option value="resolved">Selesai Diperbaiki (Resolved)</option>
                <option value="rejected">Ditutup / Bukan Bug</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-300 mb-1">
                Balasan / Catatan untuk Pelapor
              </label>
              <textarea
                rows={3}
                value={bugReplyForm.adminReply}
                onChange={(e) => setBugReplyForm((p) => ({ ...p, adminReply: e.target.value }))}
                placeholder="Mis. Sudah diperbaiki di v8.6.0, silakan refresh Ctrl+F5..."
                className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-xs text-white"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setBugModalReport(null)}
                className="btn-secondary text-xs py-2 px-4"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={savingBugReply}
                className="btn-primary text-xs py-2 px-4"
              >
                {savingBugReply ? 'Menyimpan...' : 'Simpan Tanggapan'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MODAL BUKTI HUKUM PERSETUJUAN S&K PENGGUNA (UNTUK ADMIN) */}
      {termsProofModal && (
        <div
          onClick={() => setTermsProofModal(null)}
          className="fixed inset-0 z-[65] bg-slate-950/90 backdrop-blur-md flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="glass-panel w-full max-w-3xl max-h-[92vh] border-cyan-500/45 shadow-2xl flex flex-col overflow-hidden"
          >
            <div className="px-5 py-4 bg-slate-900/95 border-b border-slate-800 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="p-2 rounded-xl bg-emerald-500/15 border border-emerald-400/40 text-emerald-300 shrink-0">
                  <Scale className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-base font-extrabold text-white truncate">
                    Surat Bukti Persetujuan Syarat &amp; Ketentuan Layanan
                  </h3>
                  <p className="text-[11px] text-slate-400 truncate">
                    Dokumen Audit Trail Resmi Pengelola BugScoutWeb (Penyesuaian Identitas Member)
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setTermsProofModal(null)}
                className="btn-secondary text-xs py-1.5 px-3 shrink-0"
              >
                ✕ Tutup
              </button>
            </div>

            {termsProofModal.loading ? (
              <div className="p-12 flex items-center justify-center gap-2 text-xs text-slate-400">
                <Loader2 className="h-5 w-5 animate-spin text-cyan-400" />
                Memuat bukti persetujuan &amp; audit log pengguna...
              </div>
            ) : termsProofModal.data?.user ? (
              <>
                <div className="p-5 overflow-y-auto space-y-4 text-xs">
                  {/* Identitas + Bukti Elektronik */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <div className="rounded-xl bg-slate-950/85 border border-cyan-500/35 p-4 space-y-1.5">
                      <div className="text-[11px] font-bold uppercase tracking-wider text-cyan-300">
                        Identitas Akun Member
                      </div>
                      <div>
                        <span className="text-slate-400">Nama:</span>{' '}
                        <strong className="text-white">{termsProofModal.data.user.name}</strong>
                      </div>
                      <div>
                        <span className="text-slate-400">Nomor Pengguna (NP):</span>{' '}
                        <strong className="font-mono text-cyan-300">
                          {termsProofModal.data.user.user_code || '-'}
                        </strong>
                      </div>
                      <div>
                        <span className="text-slate-400">Email Google:</span>{' '}
                        <strong className="font-mono text-slate-200">
                          {termsProofModal.data.user.email}
                        </strong>
                      </div>
                      <div>
                        <span className="text-slate-400">Status Akun:</span>{' '}
                        <strong
                          className={
                            termsProofModal.data.user.is_suspended
                              ? 'text-rose-300'
                              : 'text-emerald-300'
                          }
                        >
                          {termsProofModal.data.user.is_suspended ? 'NONAKTIF / DIBLOKIR' : 'AKTIF'}
                        </strong>
                      </div>
                    </div>

                    <div className="rounded-xl bg-slate-950/85 border border-emerald-500/35 p-4 space-y-1.5">
                      <div className="text-[11px] font-bold uppercase tracking-wider text-emerald-300">
                        Bukti Digital Persetujuan
                      </div>
                      <div>
                        <span className="text-slate-400">Status:</span>{' '}
                        <strong
                          className={
                            termsProofModal.data.user.terms_accepted_at
                              ? 'text-emerald-300'
                              : 'text-amber-300'
                          }
                        >
                          {termsProofModal.data.user.terms_accepted_at
                            ? '✓ DISETUJUI SECARA ELEKTRONIK'
                            : 'BELUM MENYETUJUI'}
                        </strong>
                      </div>
                      <div>
                        <span className="text-slate-400">Waktu WIB:</span>{' '}
                        <span className="font-mono text-slate-200">
                          {formatWib(termsProofModal.data.user.terms_accepted_at)}
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-400">Versi Ketentuan:</span>{' '}
                        <span className="font-mono text-cyan-200">
                          {termsProofModal.data.user.terms_version || '-'}
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-400">IP Pengguna:</span>{' '}
                        <span className="font-mono text-slate-200">
                          {termsProofModal.data.user.terms_accepted_ip ||
                            termsProofModal.data.auditLog?.ip_address ||
                            '-'}
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-400">Audit Log ID:</span>{' '}
                        <span className="font-mono text-slate-200">
                          {termsProofModal.data.auditLog?.id
                            ? `#${termsProofModal.data.auditLog.id}`
                            : '-'}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* User Agent & SHA-256 Proof Hash */}
                  <div className="rounded-xl bg-slate-950/75 border border-slate-800 p-3.5 space-y-1 font-mono text-[11px] text-slate-300 break-all">
                    <div>
                      <span className="text-slate-500">Perangkat / Browser:</span>{' '}
                      {termsProofModal.data.user.terms_user_agent || '-'}
                    </div>
                    <div>
                      <span className="text-slate-500">Checksum Integritas SHA-256:</span>{' '}
                      <span className="text-cyan-300">{termsProofModal.data.proofHash}</span>
                    </div>
                  </div>

                  {/* Riwayat Target Scan User Ini */}
                  <div className="rounded-xl bg-slate-950/75 border border-slate-800 p-4 space-y-2">
                    <div className="font-bold text-white">
                      Riwayat Target URL yang Pernah Dipindai Akun Ini (
                      {termsProofModal.data.recentScans?.length || 0})
                    </div>
                    {!termsProofModal.data.recentScans?.length ? (
                      <div className="text-slate-400">
                        Akun ini belum pernah menjalankan pemindaian website.
                      </div>
                    ) : (
                      <div className="max-h-36 overflow-y-auto divide-y divide-slate-800/80 font-mono text-[11px]">
                        {termsProofModal.data.recentScans.map((sc) => (
                          <div
                            key={sc.id}
                            className="py-1.5 flex flex-wrap items-center justify-between gap-2"
                          >
                            <span className="text-cyan-300">{sc.domain_url}</span>
                            <span className="text-slate-400">
                              {String(sc.scan_mode || 'quick').toUpperCase()} • {sc.status} •{' '}
                              {formatWib(sc.created_at)}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Pasal Lengkap yang Disetujui */}
                  <div className="rounded-xl bg-slate-900/70 border border-slate-800 p-4 space-y-2.5">
                    <div className="font-bold text-emerald-300">
                      Isi Syarat, Ketentuan Hukum &amp; Kebijakan Privasi yang Disetujui Akun Ini:
                    </div>
                    {TERMS_SECTIONS.map((sec) => (
                      <div key={sec.id} className="space-y-1">
                        <div className="font-semibold text-white">{sec.title}</div>
                        <ul className="list-disc pl-5 space-y-0.5 text-slate-300">
                          {sec.points.map((pt, i) => (
                            <li key={i}>{pt}</li>
                          ))}
                        </ul>
                      </div>
                    ))}
                    <div className="pt-2 border-t border-slate-800 space-y-1.5">
                      <div className="font-semibold text-emerald-300">Kebijakan Privasi:</div>
                      {PRIVACY_SECTIONS.map((ps) => (
                        <div key={ps.id} className="text-slate-300">
                          <strong>{ps.title}:</strong> {ps.points.join(' ')}
                        </div>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Action Bar */}
                <div className="px-5 py-3.5 bg-slate-900/95 border-t border-slate-800 flex flex-wrap items-center justify-between gap-2">
                  <button
                    type="button"
                    disabled={togglingSuspend}
                    onClick={() => handleToggleSuspendFromProof(termsProofModal.data.user)}
                    className={
                      termsProofModal.data.user.is_suspended
                        ? 'btn-primary text-xs py-2 px-3.5'
                        : 'btn-danger text-xs py-2 px-3.5'
                    }
                  >
                    <Ban className="h-3.5 w-3.5" />
                    {togglingSuspend
                      ? 'Memproses...'
                      : termsProofModal.data.user.is_suspended
                      ? 'Aktifkan Kembali Akun'
                      : 'Nonaktifkan Akun Ini Sekarang'}
                  </button>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleCopyProofText(termsProofModal.data)}
                      className="btn-secondary text-xs py-2 px-3.5"
                    >
                      {copiedProofText ? (
                        <>
                          <Check className="h-3.5 w-3.5 text-emerald-300" /> Teks Bukti Disalin!
                        </>
                      ) : (
                        <>
                          <Copy className="h-3.5 w-3.5" /> Salin Teks Bukti (Kirim ke Pelapor)
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      disabled={downloadingProofPdf}
                      onClick={() => handleDownloadProofPdf(termsProofModal.data.user)}
                      className="btn-primary text-xs py-2 px-4"
                    >
                      <Download className="h-3.5 w-3.5" />
                      {downloadingProofPdf ? 'Membuat PDF...' : 'Download PDF Bukti Resmi'}
                    </button>
                  </div>
                </div>
              </>
            ) : null}
          </div>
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
    </div>
  );
}
