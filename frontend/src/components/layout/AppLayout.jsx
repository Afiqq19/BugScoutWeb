import React, { useEffect, useRef, useState } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  Shield,
  LayoutDashboard,
  Crosshair,
  Bot,
  CalendarClock,
  History,
  Settings,
  LogOut,
  Radar,
  Search,
  Menu,
  X,
  Zap,
  FileCode2,
  Sparkles,
  GitCommit,
  CheckCircle2,
  ShieldCheck,
  CreditCard,
  Bell,
  Users,
  HelpCircle,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext.jsx';
import { api } from '../../services/api.js';
import { getSupportSocket } from '../../services/socketClient.js';
import SupportChatWidget from '../chat/SupportChatWidget.jsx';
import TermsPrivacyGateModal from '../auth/TermsPrivacyGateModal.jsx';

const USER_NAV_GROUPS = [
  {
    title: 'Menu Utama',
    items: [
      { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
      { to: '/targets', label: 'Scan Website (URL)', icon: Crosshair },
      { to: '/code-audit', label: 'Audit Kodingan (SAST)', icon: FileCode2 },
      { to: '/defense-guide', label: 'Penanganan Celah', icon: ShieldCheck },
      { to: '/help', label: 'FAQ & Lapor Bug', icon: HelpCircle },
    ],
  },
];

const ADMIN_NAV_GROUPS = [
  {
    title: 'Utama',
    items: [
      { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
      { to: '/targets', label: 'Scan Website (URL)', icon: Crosshair },
      { to: '/code-audit', label: 'Audit Kodingan (SAST)', icon: FileCode2 },
      { to: '/defense-guide', label: 'Penanganan Celah', icon: ShieldCheck },
    ],
  },
  {
    title: 'Bot & Otomasi',
    items: [
      { to: '/bot', label: 'Bot & Uji Login', icon: Bot },
      { to: '/schedules', label: 'Jadwal & Alert', icon: CalendarClock },
    ],
  },
  {
    title: 'Laporan & Pengaturan',
    items: [
      { to: '/users-chat', label: 'Pengguna & Live Chat', icon: Users },
      { to: '/history', label: 'Riwayat & Audit', icon: History },
      { to: '/profile', label: 'Pengaturan & QRIS', icon: Settings },
    ],
  },
];

const PAGE_TITLES = {
  '/dashboard': 'Dashboard Command Center',
  '/targets': 'Scan Keamanan Website (URL)',
  '/code-audit': 'Audit Celah Kodingan (SAST)',
  '/defense-guide': 'Pusat Penanganan Celah & Panduan',
  '/billing': 'Paket Layanan & Pembayaran QRIS',
  '/help': 'Pusat Bantuan, FAQ & Lapor Bug',
  '/users-chat': 'Manajemen Pengguna (NP), Pembayar & Live Chat',
  '/bot': 'Bot Playwright & Uji Login',
  '/schedules': 'Jadwal & Notifikasi Alert',
  '/history': 'Riwayat Scan & Audit Log',
  '/profile': 'Pengaturan (Profil, Keamanan, QRIS & Deploy)',
};

export default function AppLayout({ children }) {
  const { user, quota, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [quickUrl, setQuickUrl] = useState('');
  const [quickScanning, setQuickScanning] = useState(false);
  const [quickErr, setQuickErr] = useState('');
  const [versionInfo, setVersionInfo] = useState({
    version: '4.0.0',
    tag: 'v4.0.0',
    codename: 'Sentinel Vision',
    engine: 'BugScout Engine v4.0 + Playwright Bug Hunter v4',
    commit: 'live',
    changelog: [],
  });
  const [showChangelog, setShowChangelog] = useState(false);
  const [notifData, setNotifData] = useState({ count: 0, items: [] });
  const [unreadChatCount, setUnreadChatCount] = useState(0);
  const [showNotifDropdown, setShowNotifDropdown] = useState(false);
  const notifBoxRef = useRef(null);

  useEffect(() => {
    api
      .getVersion()
      .then((res) => {
        if (res?.version) setVersionInfo(res);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (user?.role !== 'admin') return undefined;
    let active = true;
    const fetchNotifs = () => {
      api
        .adminGetPaymentNotifications()
        .then((res) => {
          if (active && res?.success) {
            setNotifData({ count: Number(res.count || 0), items: res.items || [] });
          }
        })
        .catch(() => {});
      api
        .adminGetUsersNotifications()
        .then((res) => {
          if (active && res?.success) {
            setUnreadChatCount(
              Number(res.unreadChatMessages || 0) + Number(res.openBugReportsCount || 0)
            );
          }
        })
        .catch(() => {});
    };
    fetchNotifs();
    const timer = setInterval(fetchNotifs, 20000);

    const token = sessionStorage.getItem('bugscout_token');
    const socket = token ? getSupportSocket(token) : null;
    const onChatUnread = (c) => {
      if (active && c) {
        setUnreadChatCount(
          Number(c.unreadChatMessages || 0) + Number(c.openBugReportsCount || 0)
        );
      }
    };
    const onBillingNotif = () => {
      if (active) fetchNotifs();
    };
    if (socket) {
      socket.on('chat:unread_update', onChatUnread);
      socket.on('billing:notification', onBillingNotif);
    }

    return () => {
      active = false;
      clearInterval(timer);
      if (socket) {
        socket.off('chat:unread_update', onChatUnread);
        socket.off('billing:notification', onBillingNotif);
      }
    };
  }, [user?.role, location.pathname]);

  useEffect(() => {
    if (!showNotifDropdown) return undefined;
    const onDocClick = (e) => {
      if (notifBoxRef.current && !notifBoxRef.current.contains(e.target)) {
        setShowNotifDropdown(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, [showNotifDropdown]);

  const pageTitle =
    location.pathname === '/profile'
      ? location.search.includes('tab=billing')
        ? 'Pengaturan — QRIS & Verifikasi Pembayaran'
        : location.search.includes('tab=deploy')
        ? 'Pengaturan — Deploy & Update Server'
        : location.search.includes('tab=security')
        ? 'Pengaturan — Keamanan & Face ID'
        : 'Pengaturan — Profil & Password'
      : PAGE_TITLES[location.pathname] ||
        (location.pathname.startsWith('/scans/') ? 'Laporan Detail Pemindaian' : 'BugScoutWeb Console');

  const isAdmin = user?.role === 'admin';
  const isMonthlyMember =
    !isAdmin &&
    user?.active_plan === 'complete_monthly' &&
    (!user?.plan_expires_at || new Date(user.plan_expires_at).getTime() > Date.now());
  const navGroups = isAdmin
    ? ADMIN_NAV_GROUPS
    : [
        {
          ...USER_NAV_GROUPS[0],
          title: isMonthlyMember ? '★ Member Pro Area' : 'Menu Utama',
        },
      ];

  function handleLogout() {
    const wasAdmin = user?.role === 'admin';
    logout();
    navigate(wasAdmin ? '/admin-login' : '/', { replace: true });
  }

  async function handleQuickHeaderScan(e) {
    e.preventDefault();
    const cleaned = quickUrl.trim();
    if (!cleaned || quickScanning) return;
    setQuickScanning(true);
    setQuickErr('');
    try {
      const res = await api.createScan({ domainUrl: cleaned, scanMode: 'quick' });
      setQuickUrl('');
      navigate(`/scans/${res.scan.id}`);
    } catch (err) {
      if (err.code === 'PAYMENT_REQUIRED') {
        navigate('/billing');
        return;
      }
      setQuickErr(err.message);
      setTimeout(() => setQuickErr(''), 4000);
    } finally {
      setQuickScanning(false);
    }
  }

  const initials = (user?.name || 'AD')
    .split(' ')
    .map((w) => w[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  const SidebarInner = () => (
    <div className="flex flex-col h-full min-h-0">
      {/* Brand Logo */}
      <div className="p-4 flex items-center justify-between gap-2 border-b border-slate-800/70 shrink-0">
        <Link to="/dashboard" className="block flex-1 group">
          <img
            src="/assets/branding/bugscout-logo.svg"
            alt="BugScout Web Vulnerability Scanner"
            className="w-full max-w-[196px] h-auto rounded-xl border border-cyan-500/20 shadow-lg shadow-cyan-950/50 group-hover:border-cyan-400/50 transition"
          />
        </Link>
        <button
          type="button"
          onClick={() => setMobileOpen(false)}
          className="lg:hidden p-1.5 rounded-lg text-slate-400 hover:text-white shrink-0"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      {/* Navigation Groups */}
      <nav className="flex-1 min-h-0 overflow-y-auto p-3.5 space-y-4 mt-0.5">
          {navGroups.map((group) => (
            <div key={group.title} className="space-y-1">
              <div className="px-3 text-[10px] font-bold uppercase tracking-widest text-slate-500">
                {group.title}
              </div>
              {group.items.map(({ to, label, icon: Icon }) => {
                const isItemActive =
                  location.pathname === to || location.pathname.startsWith(`${to}/`);

                return (
                  <NavLink
                    key={to}
                    to={to}
                    onClick={() => setMobileOpen(false)}
                    className={`relative flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition ${
                      isItemActive
                        ? 'text-cyan-200'
                        : 'text-slate-400 hover:text-slate-100 hover:bg-slate-800/50'
                    }`}
                  >
                    {isItemActive && (
                      <motion.span
                        layoutId="activeNavPill"
                        className="absolute inset-0 rounded-xl bg-gradient-to-r from-cyan-500/20 via-sky-500/10 to-emerald-500/10 border border-cyan-400/35 shadow-md shadow-cyan-950/40"
                        transition={{ type: 'spring', stiffness: 380, damping: 32 }}
                      />
                    )}
                    <Icon className={`h-4 w-4 relative z-10 ${isItemActive ? 'text-cyan-300' : ''}`} />
                    <span className="relative z-10 flex-1">{label}</span>
                    {isAdmin && to === '/profile' && notifData.count > 0 && (
                      <span className="relative z-10 px-1.5 py-0.5 rounded-full text-[10px] font-extrabold bg-rose-500 text-white animate-pulse">
                        {notifData.count}
                      </span>
                    )}
                    {isAdmin && to === '/users-chat' && unreadChatCount > 0 && (
                      <span className="relative z-10 px-1.5 py-0.5 rounded-full text-[10px] font-extrabold bg-indigo-500 text-white animate-pulse">
                        {unreadChatCount}
                      </span>
                    )}
                  </NavLink>
                );
              })}
            </div>
          ))}
        </nav>

      {/* Bottom Quota, Version & Profile */}
      <div className="p-3.5 border-t border-slate-800/70 space-y-2.5 shrink-0">
        <button
          type="button"
          onClick={() => setShowChangelog(true)}
          className="w-full rounded-xl bg-gradient-to-r from-cyan-500/12 via-indigo-500/10 to-emerald-500/12 border border-cyan-500/30 hover:border-cyan-400/60 px-3 py-2 flex items-center justify-between gap-2 text-left transition group"
          title="Klik untuk melihat riwayat update & versi engine"
        >
          <div className="flex items-center gap-2 min-w-0">
            <Sparkles className="h-3.5 w-3.5 text-cyan-300 shrink-0" />
            <div className="min-w-0">
              <div className="text-[11px] font-extrabold text-cyan-200 truncate">
                {versionInfo.tag} • {versionInfo.codename}
              </div>
              <div className="text-[10px] text-slate-400 truncate">
                Klik lihat catatan update
              </div>
            </div>
          </div>
          <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-900/90 text-emerald-300 border border-emerald-500/30 shrink-0">
            LIVE
          </span>
        </button>

        {isAdmin ? (
          quota && (
            <div className="rounded-xl bg-slate-950/80 border border-slate-800/90 p-3">
              <div className="flex items-center justify-between text-xs text-slate-400 mb-1.5">
                <span className="flex items-center gap-1.5">
                  <Radar className="h-3.5 w-3.5 text-cyan-400" />
                  Kuota Harian
                </span>
                <span className="font-mono font-semibold text-slate-200">
                  {quota.usedToday}/{quota.limit}
                </span>
              </div>
              <div className="h-1.5 w-full rounded-full bg-slate-800 overflow-hidden">
                <div
                  className="h-full bg-gradient-to-r from-cyan-400 to-emerald-400 rounded-full"
                  style={{
                    width: `${Math.min(
                      100,
                      Math.max(4, Math.round((quota.usedToday / Math.max(1, quota.limit)) * 100))
                    )}%`,
                  }}
                />
              </div>
            </div>
          )
        ) : (
          <Link
            to="/billing"
            onClick={() => setMobileOpen(false)}
            className="block rounded-xl bg-gradient-to-r from-cyan-500/15 to-emerald-500/15 border border-cyan-500/35 hover:border-cyan-400 p-3 space-y-1.5 transition"
          >
            <div className="flex items-center justify-between text-xs font-bold text-cyan-200">
              <span className="flex items-center gap-1.5">
                <CreditCard className="h-3.5 w-3.5 text-cyan-400" />
                Paket &amp; QRIS
              </span>
              <span
                className={`text-[10px] px-1.5 py-0.5 rounded font-bold ${
                  isMonthlyMember
                    ? 'bg-emerald-500/25 text-emerald-300'
                    : 'bg-cyan-500/20 text-cyan-200'
                }`}
              >
                {isMonthlyMember ? 'MEMBER PRO' : 'BELUM MEMBER'}
              </span>
            </div>
            <div className="text-[11px] text-slate-300 font-mono">
              Scan: <strong>{user?.scan_credits ?? 0}x</strong> • SAST:{' '}
              <strong>{user?.audit_credits ?? 0}x</strong>
            </div>
          </Link>
        )}

        <div className="flex items-center justify-between gap-2.5 rounded-xl bg-slate-950/60 border border-slate-800/80 p-2.5">
          <Link to={isAdmin ? '/profile' : '/billing'} className="flex items-center gap-2.5 min-w-0 group">
            <div className="h-9 w-9 rounded-lg bg-gradient-to-br from-indigo-500 to-cyan-500 flex items-center justify-center text-xs font-extrabold text-white shrink-0 shadow">
              {initials}
            </div>
            <div className="min-w-0">
              <div className="text-xs font-bold text-white truncate group-hover:text-cyan-300 transition">
                {user?.name || 'Akun Google'}
              </div>
              <div className="text-[11px] font-mono text-cyan-400/90 truncate">
                {isAdmin
                  ? `@${user?.username || 'admin'}`
                  : `NP: ${user?.user_code || '-----'} • ${user?.email || ''}`}
              </div>
            </div>
          </Link>
          <button
            onClick={handleLogout}
            title="Keluar"
            className="p-2 rounded-lg text-slate-400 hover:text-rose-300 hover:bg-rose-500/15 transition shrink-0"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="h-screen overflow-hidden cyber-bg text-slate-100 flex">
      {/* Desktop Fixed Glass Sidebar */}
      <aside className="hidden lg:flex lg:flex-col w-64 bg-slate-950/75 backdrop-blur-xl border-r border-slate-800/70 h-screen shrink-0 overflow-hidden">
        <SidebarInner />
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="w-72 bg-slate-950 border-r border-slate-800 h-full flex flex-col overflow-hidden">
            <SidebarInner />
          </div>
          <div className="flex-1 bg-slate-950/70 backdrop-blur-sm" onClick={() => setMobileOpen(false)} />
        </div>
      )}

      {/* Main Column */}
      <div className="flex-1 min-w-0 flex flex-col h-screen overflow-hidden">
        {/* Top Command Bar */}
        <header className="shrink-0 z-30 h-16 bg-slate-950/70 backdrop-blur-xl border-b border-slate-800/70 px-4 sm:px-7 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="lg:hidden p-2 rounded-lg text-slate-300 hover:bg-slate-800"
            >
              <Menu className="h-5 w-5" />
            </button>
            <img
              src="/assets/branding/bugscout-icon.svg"
              alt="BugScout"
              className="lg:hidden h-8 w-8 rounded-lg border border-cyan-500/30 shrink-0"
            />
            <div className="min-w-0">
              <div className="text-sm font-bold text-white truncate flex items-center gap-2">
                <span>{pageTitle}</span>
                <button
                  type="button"
                  onClick={() => setShowChangelog(true)}
                  className="hidden sm:inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-cyan-500/15 text-cyan-300 border border-cyan-500/35 hover:bg-cyan-500/25 transition"
                >
                  {versionInfo.tag}
                </button>
              </div>
              <div className="text-[11px] text-emerald-400 flex items-center gap-1.5">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
                {versionInfo.engine || 'Live Scanner Engine Active'}
              </div>
            </div>
          </div>

          {/* Instant Global Quick-Scan Bar */}
          <form
            onSubmit={handleQuickHeaderScan}
            className="hidden md:flex items-center gap-2 flex-1 max-w-md"
          >
            <div className="relative flex-1">
              <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={quickUrl}
                onChange={(e) => setQuickUrl(e.target.value)}
                placeholder="Quick scan cepat... ketik https://domain.com + Enter"
                className="w-full rounded-xl bg-slate-900/90 border border-slate-700/70 pl-9 pr-3 py-2 text-xs text-slate-100 placeholder-slate-500 focus:outline-none focus:border-cyan-400/80 focus:ring-2 focus:ring-cyan-400/25 transition"
              />
            </div>
            <button
              type="submit"
              disabled={quickScanning || !quickUrl.trim()}
              className="btn-primary py-2 px-3 text-xs shrink-0"
            >
              <Zap className="h-3.5 w-3.5" />
              {quickScanning ? '...' : 'Scan'}
            </button>
          </form>

          {isAdmin ? (
            <div className="flex items-center gap-2 shrink-0">
              {/* Lonceng Notifikasi Verifikasi Pembayaran Admin */}
              <div ref={notifBoxRef} className="relative">
                <button
                  type="button"
                  onClick={() => setShowNotifDropdown((v) => !v)}
                  className={`relative p-2 rounded-xl border transition ${
                    notifData.count > 0
                      ? 'bg-amber-500/15 border-amber-400/50 text-amber-200 hover:bg-amber-500/25'
                      : 'bg-slate-900/80 border-slate-800 text-slate-300 hover:border-cyan-500/40'
                  }`}
                  title="Notifikasi Permintaan Verifikasi Pembayaran QRIS"
                >
                  <Bell className={`h-4 w-4 ${notifData.count > 0 ? 'animate-bounce' : ''}`} />
                  {notifData.count > 0 && (
                    <span className="absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-500 text-white text-[10px] font-black flex items-center justify-center shadow">
                      {notifData.count}
                    </span>
                  )}
                </button>

                {showNotifDropdown && (
                  <div className="absolute right-0 mt-2 w-80 sm:w-96 rounded-2xl bg-slate-900/98 backdrop-blur-xl border border-cyan-500/35 shadow-2xl z-50 overflow-hidden">
                    <div className="px-4 py-3 border-b border-slate-800 flex items-center justify-between gap-2 bg-slate-950/70">
                      <span className="text-xs font-extrabold text-white flex items-center gap-1.5">
                        <Bell className="h-3.5 w-3.5 text-amber-400" />
                        Minta Verifikasi ACC ({notifData.count})
                      </span>
                      <Link
                        to="/profile?tab=billing"
                        onClick={() => setShowNotifDropdown(false)}
                        className="text-[11px] font-bold text-cyan-300 hover:underline"
                      >
                        Buka Panel QRIS →
                      </Link>
                    </div>

                    {notifData.items.length === 0 ? (
                      <div className="p-5 text-center text-xs text-slate-400">
                        Tidak ada pembayaran yang menunggu ACC saat ini.
                      </div>
                    ) : (
                      <div className="max-h-80 overflow-y-auto divide-y divide-slate-800/80">
                        {notifData.items.map((item) => (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => {
                              setShowNotifDropdown(false);
                              navigate('/profile?tab=billing');
                            }}
                            className="w-full text-left px-4 py-3 hover:bg-cyan-500/10 transition space-y-1"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-mono text-[11px] font-bold text-cyan-300">
                                #{item.order_code}
                              </span>
                              <span
                                className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                  item.ai_verdict === 'pass'
                                    ? 'bg-emerald-500/20 text-emerald-300'
                                    : item.ai_verdict === 'reject'
                                    ? 'bg-rose-500/20 text-rose-300'
                                    : 'bg-amber-500/20 text-amber-200'
                                }`}
                              >
                                {item.ai_verdict === 'pass'
                                  ? `✓ AI Lolos`
                                  : item.ai_verdict === 'reject'
                                  ? `✕ Cek Ulang`
                                  : `Perlu Cek`}
                              </span>
                            </div>
                            <div className="text-xs font-bold text-white truncate">
                              {item.user_name} • Rp {Number(item.total_amount || 0).toLocaleString('id-ID')}
                            </div>
                            <div className="text-[11px] text-slate-400 truncate">
                              {item.plan_name} • Klik untuk cek bukti &amp; ACC
                            </div>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>

              <Link
                to="/profile"
                className="hidden sm:inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-slate-900/80 border border-slate-800 hover:border-cyan-500/40 text-xs text-slate-300 transition shrink-0"
              >
                <span className="h-2 w-2 rounded-full bg-cyan-400" />
                Admin: <strong className="text-white">@{user?.username || 'admin'}</strong>
              </Link>
            </div>
          ) : (
            <div className="flex items-center gap-2 shrink-0">
              {user?.user_code && (
                <span className="hidden md:inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-indigo-500/15 border border-indigo-400/40 font-mono text-[11px] font-bold text-indigo-200">
                  NP: {user.user_code}
                </span>
              )}
              <Link
                to="/billing"
                className="hidden sm:inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-slate-900/80 border border-cyan-500/30 hover:border-cyan-400 text-xs text-cyan-200 transition shrink-0"
              >
                <CreditCard className="h-3.5 w-3.5 text-cyan-400" />
                <span>
                  Scan: <strong>{user?.scan_credits ?? 0}x</strong> • SAST:{' '}
                  <strong>{user?.audit_credits ?? 0}x</strong>
                </span>
              </Link>
            </div>
          )}
        </header>

        {quickErr && (
          <div className="mx-4 sm:mx-7 mt-3 rounded-xl bg-rose-500/15 border border-rose-500/40 px-4 py-2 text-xs text-rose-300">
            {quickErr}
          </div>
        )}

        {/* Animated Page Container */}
        <main
          className={`flex-1 min-h-0 overflow-y-auto max-w-7xl w-full mx-auto ${
            location.pathname === '/users-chat'
              ? 'p-4 lg:px-6 lg:py-4 flex flex-col'
              : 'p-5 lg:p-8'
          }`}
        >
          <motion.div
            key={location.pathname}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.25 }}
            className={
              location.pathname === '/users-chat' ? 'flex-1 min-h-0 flex flex-col' : ''
            }
          >
            {children}
          </motion.div>
        </main>
      </div>

      {/* Modal Versi & Riwayat Update (Changelog) */}
      {showChangelog && (
        <div
          onClick={() => setShowChangelog(false)}
          className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-md flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="glass-panel w-full max-w-2xl max-h-[85vh] overflow-y-auto shadow-2xl border-cyan-500/35"
          >
            <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between gap-3 sticky top-0 bg-slate-900/95 z-10">
              <div>
                <div className="flex items-center gap-2">
                  <span className="px-2.5 py-0.5 rounded-full text-xs font-mono font-extrabold bg-gradient-to-r from-cyan-400 to-emerald-400 text-slate-950">
                    {versionInfo.tag}
                  </span>
                  <h3 className="text-base font-extrabold text-white">
                    BugScoutWeb — {versionInfo.codename}
                  </h3>
                </div>
                <div className="text-[11px] text-slate-400 mt-1 flex items-center gap-2 flex-wrap">
                  <span>{versionInfo.engine}</span>
                  <span>•</span>
                  <span className="inline-flex items-center gap-1 font-mono text-cyan-300">
                    <GitCommit className="h-3 w-3" /> {versionInfo.commit || 'live'}
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowChangelog(false)}
                className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              {(versionInfo.changelog || []).map((rel, idx) => (
                <div
                  key={rel.version}
                  className={`rounded-xl border p-4 space-y-2.5 ${
                    idx === 0
                      ? 'bg-cyan-500/10 border-cyan-500/35'
                      : 'bg-slate-950/70 border-slate-800'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs font-bold text-cyan-300">
                        v{rel.version}
                      </span>
                      <span className="text-xs font-bold text-white">{rel.codename}</span>
                      {idx === 0 && (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/35">
                          Versi Aktif
                        </span>
                      )}
                    </div>
                    <span className="text-[11px] font-mono text-slate-500">{rel.date}</span>
                  </div>
                  <ul className="space-y-1.5 text-xs text-slate-300">
                    {(rel.highlights || []).map((item, i) => (
                      <li key={i} className="flex items-start gap-2 leading-relaxed">
                        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400 shrink-0 mt-0.5" />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Floating Live Chat Socket.IO & Gerbang Syarat Ketentuan Akun Baru */}
      {!isAdmin && <SupportChatWidget />}
      {!isAdmin && <TermsPrivacyGateModal />}
    </div>
  );
}
