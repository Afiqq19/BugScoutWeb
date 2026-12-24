import React, { useState } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  Shield,
  LayoutDashboard,
  Crosshair,
  Bot,
  CalendarClock,
  History,
  UserCog,
  LogOut,
  Radar,
  Search,
  Menu,
  X,
  Zap,
  FileCode2,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext.jsx';
import { api } from '../../services/api.js';

const NAV_GROUPS = [
  {
    title: 'Utama',
    items: [
      { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
      { to: '/targets', label: 'Scan Website (URL)', icon: Crosshair },
      { to: '/code-audit', label: 'Audit Kodingan (SAST)', icon: FileCode2 },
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
    title: 'Laporan & Keamanan',
    items: [
      { to: '/history', label: 'Riwayat & Audit', icon: History },
      { to: '/profile', label: 'Profil & Keamanan', icon: UserCog },
    ],
  },
];

const PAGE_TITLES = {
  '/dashboard': 'Dashboard Command Center',
  '/targets': 'Scan Keamanan Website (URL)',
  '/code-audit': 'Audit Celah Kodingan (SAST)',
  '/bot': 'Bot Playwright & Uji Login',
  '/schedules': 'Jadwal & Notifikasi Alert',
  '/history': 'Riwayat Scan & Audit Log',
  '/profile': 'Profil Admin & Keamanan Sistem',
};

export default function AppLayout({ children }) {
  const { user, quota, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [quickUrl, setQuickUrl] = useState('');
  const [quickScanning, setQuickScanning] = useState(false);
  const [quickErr, setQuickErr] = useState('');

  const pageTitle =
    PAGE_TITLES[location.pathname] ||
    (location.pathname.startsWith('/scans/') ? 'Laporan Detail Pemindaian' : 'BugScoutWeb Console');

  function handleLogout() {
    logout();
    navigate('/auth');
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
    <div className="flex flex-col justify-between h-full">
      <div>
        {/* Brand */}
        <div className="p-5 flex items-center justify-between border-b border-slate-800/70">
          <Link to="/dashboard" className="flex items-center gap-3 group">
            <div className="h-10 w-10 rounded-xl bg-gradient-to-br from-cyan-400 via-sky-400 to-emerald-400 flex items-center justify-center text-slate-950 shadow-lg shadow-cyan-500/25 group-hover:scale-105 transition">
              <Shield className="h-5 w-5 stroke-[2.5]" />
            </div>
            <div>
              <div className="font-extrabold text-base tracking-tight text-white leading-tight">
                BugScout<span className="text-cyan-400">Web</span>
              </div>
              <div className="text-[11px] text-slate-400">AI Security Platform</div>
            </div>
          </Link>
          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            className="lg:hidden p-1.5 rounded-lg text-slate-400 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Navigation Groups */}
        <nav className="p-3.5 space-y-5 mt-1">
          {NAV_GROUPS.map((group) => (
            <div key={group.title} className="space-y-1">
              <div className="px-3 text-[10px] font-bold uppercase tracking-widest text-slate-500">
                {group.title}
              </div>
              {group.items.map(({ to, label, icon: Icon }) => (
                <NavLink
                  key={to}
                  to={to}
                  onClick={() => setMobileOpen(false)}
                  className={({ isActive }) =>
                    `relative flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition ${
                      isActive ? 'text-cyan-200' : 'text-slate-400 hover:text-slate-100 hover:bg-slate-800/50'
                    }`
                  }
                >
                  {({ isActive }) => (
                    <>
                      {isActive && (
                        <motion.span
                          layoutId="activeNavPill"
                          className="absolute inset-0 rounded-xl bg-gradient-to-r from-cyan-500/20 via-sky-500/10 to-emerald-500/10 border border-cyan-400/35 shadow-md shadow-cyan-950/40"
                          transition={{ type: 'spring', stiffness: 380, damping: 32 }}
                        />
                      )}
                      <Icon className={`h-4 w-4 relative z-10 ${isActive ? 'text-cyan-300' : ''}`} />
                      <span className="relative z-10">{label}</span>
                    </>
                  )}
                </NavLink>
              ))}
            </div>
          ))}
        </nav>
      </div>

      {/* Bottom Quota & Profile */}
      <div className="p-4 border-t border-slate-800/70 space-y-3">
        {quota && (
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
        )}

        <div className="flex items-center justify-between gap-2.5 rounded-xl bg-slate-950/60 border border-slate-800/80 p-2.5">
          <Link to="/profile" className="flex items-center gap-2.5 min-w-0 group">
            <div className="h-9 w-9 rounded-lg bg-gradient-to-br from-indigo-500 to-cyan-500 flex items-center justify-center text-xs font-extrabold text-white shrink-0 shadow">
              {initials}
            </div>
            <div className="min-w-0">
              <div className="text-xs font-bold text-white truncate group-hover:text-cyan-300 transition">
                {user?.name || 'Admin'}
              </div>
              <div className="text-[11px] font-mono text-cyan-400/90 truncate">
                @{user?.username || 'admin'}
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
    <div className="min-h-screen cyber-bg text-slate-100 flex">
      {/* Desktop Glass Sidebar */}
      <aside className="hidden lg:block w-64 bg-slate-950/75 backdrop-blur-xl border-r border-slate-800/70 sticky top-0 h-screen shrink-0">
        <SidebarInner />
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="w-72 bg-slate-950 border-r border-slate-800 h-full">
            <SidebarInner />
          </div>
          <div className="flex-1 bg-slate-950/70 backdrop-blur-sm" onClick={() => setMobileOpen(false)} />
        </div>
      )}

      {/* Main Column */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Command Bar */}
        <header className="sticky top-0 z-30 h-16 bg-slate-950/70 backdrop-blur-xl border-b border-slate-800/70 px-4 sm:px-7 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="lg:hidden p-2 rounded-lg text-slate-300 hover:bg-slate-800"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="min-w-0">
              <div className="text-sm font-bold text-white truncate">{pageTitle}</div>
              <div className="text-[11px] text-emerald-400 flex items-center gap-1.5">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
                Live Scanner Engine Active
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

          <Link
            to="/profile"
            className="hidden sm:inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-slate-900/80 border border-slate-800 hover:border-cyan-500/40 text-xs text-slate-300 transition shrink-0"
          >
            <span className="h-2 w-2 rounded-full bg-cyan-400" />
            Admin: <strong className="text-white">@{user?.username || 'admin'}</strong>
          </Link>
        </header>

        {quickErr && (
          <div className="mx-4 sm:mx-7 mt-3 rounded-xl bg-rose-500/15 border border-rose-500/40 px-4 py-2 text-xs text-rose-300">
            {quickErr}
          </div>
        )}

        {/* Animated Page Container */}
        <main className="flex-1 p-5 lg:p-8 max-w-7xl w-full mx-auto">
          <motion.div
            key={location.pathname}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.25 }}
          >
            {children}
          </motion.div>
        </main>
      </div>
    </div>
  );
}
