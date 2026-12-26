import React, { Component, Suspense, lazy } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext.jsx';
import AppLayout from './components/layout/AppLayout.jsx';

/**
 * Helper lazy-load tahan update/deploy:
 * Jika browser masih memegang index.html lama lalu gagal memuat chunk JS baru setelah auto-deploy,
 * otomatis refresh 1x untuk mengambil bundle terbaru (anti layar gelap blank!).
 */
function lazyWithRetry(importer, chunkKey) {
  return lazy(async () => {
    const storageKey = `bugscout_chunk_retry_${chunkKey}`;
    try {
      const mod = await importer();
      if (!mod || !mod.default) {
        throw new Error('STALE_MODULE_CHUNK');
      }
      try {
        sessionStorage.removeItem(storageKey);
      } catch {
        // ignore
      }
      return mod;
    } catch (err) {
      let alreadyRetried = false;
      try {
        alreadyRetried = sessionStorage.getItem(storageKey) === '1';
      } catch {
        // ignore
      }
      if (!alreadyRetried) {
        try {
          sessionStorage.setItem(storageKey, '1');
        } catch {
          // ignore
        }
        window.location.reload();
        return new Promise(() => {});
      }
      throw err;
    }
  });
}

// Tangkap juga event vite:preloadError global jika ada chunk usang pasca-deploy
if (typeof window !== 'undefined') {
  window.addEventListener('vite:preloadError', (event) => {
    event.preventDefault();
    const key = 'bugscout_vite_preload_reload';
    try {
      if (sessionStorage.getItem(key) !== '1') {
        sessionStorage.setItem(key, '1');
        window.location.reload();
      }
    } catch {
      window.location.reload();
    }
  });
}

// Lazy-load tiap halaman agar ukuran bundle awal super kecil & loading HP/4G jauh lebih cepat!
const LandingPage = lazyWithRetry(() => import('./pages/LandingPage.jsx'), 'landing');
const AuthPage = lazyWithRetry(() => import('./pages/AuthPage.jsx'), 'auth');
const DashboardPage = lazyWithRetry(() => import('./pages/DashboardPage.jsx'), 'dashboard');
const TargetsAndScanPage = lazyWithRetry(() => import('./pages/TargetsAndScanPage.jsx'), 'targets');
const CodeAuditPage = lazyWithRetry(() => import('./pages/CodeAuditPage.jsx'), 'code_audit');
const BotCredentialsPage = lazyWithRetry(() => import('./pages/BotCredentialsPage.jsx'), 'bot');
const SchedulesPage = lazyWithRetry(() => import('./pages/SchedulesPage.jsx'), 'schedules');
const ScanDetailPage = lazyWithRetry(() => import('./pages/ScanDetailPage.jsx'), 'scan_detail');
const HistoryAuditPage = lazyWithRetry(() => import('./pages/HistoryAuditPage.jsx'), 'history');
const ProfileSecurityPage = lazyWithRetry(() => import('./pages/ProfileSecurityPage.jsx'), 'profile');
const DefenseCenterPage = lazyWithRetry(() => import('./pages/DefenseCenterPage.jsx'), 'defense');
const BillingPage = lazyWithRetry(() => import('./pages/BillingPage.jsx'), 'billing');
const SupportCenterPage = lazyWithRetry(() => import('./pages/SupportCenterPage.jsx'), 'help');
const AdminUsersChatPage = lazyWithRetry(() => import('./pages/AdminUsersChatPage.jsx'), 'users_chat');

function formatFriendlyErrorMessage(rawMessage) {
  const msg = String(rawMessage || '').trim();
  const lower = msg.toLowerCase();
  if (
    !msg ||
    lower.includes("reading 'default'") ||
    lower.includes('dynamically imported module') ||
    lower.includes('loading chunk') ||
    lower.includes('chunkloaderror') ||
    lower.includes('stale_module_chunk')
  ) {
    return 'Berkas halaman di browser masih memakai versi lama karena server baru saja diperbarui. Silakan klik tombol di bawah untuk mengambil versi terbaru.';
  }
  if (lower.includes('failed to fetch') || lower.includes('networkerror')) {
    return 'Koneksi ke server terputus sesaat atau server sedang restart update. Tunggu 3 detik lalu klik muat ulang.';
  }
  return `Terjadi kendala saat memuat tampilan halaman (${msg}).`;
}

class AppErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error) {
    return {
      hasError: true,
      message: formatFriendlyErrorMessage(error?.message),
    };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen cyber-bg flex flex-col items-center justify-center p-6 text-center">
          <div className="max-w-md w-full rounded-2xl bg-slate-900/90 border border-cyan-500/30 p-6 space-y-4 shadow-2xl">
            <img
              src="/assets/branding/bugscout-icon.svg"
              alt="BugScout"
              className="h-14 w-14 mx-auto rounded-2xl shadow-lg shadow-cyan-500/20"
            />
            <h2 className="text-lg font-bold text-white">Pembaruan Versi Terdeteksi</h2>
            <p className="text-xs text-slate-300 leading-relaxed">
              {this.state.message}
            </p>
            <button
              type="button"
              onClick={() => {
                try {
                  Object.keys(sessionStorage).forEach((k) => {
                    if (k.startsWith('bugscout_chunk_retry_') || k === 'bugscout_vite_preload_reload') {
                      sessionStorage.removeItem(k);
                    }
                  });
                } catch {
                  // ignore
                }
                window.location.reload();
              }}
              className="w-full py-2.5 px-4 rounded-xl bg-gradient-to-r from-cyan-500 to-emerald-500 text-slate-950 font-bold text-sm hover:opacity-95 transition"
            >
              Muat Ulang Versi Terbaru
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

function PageLoader({ fullScreen = false }) {
  return (
    <div
      className={`${
        fullScreen ? 'min-h-screen cyber-bg' : 'min-h-[55vh]'
      } flex flex-col items-center justify-center gap-3 text-xs text-slate-400`}
    >
      <img
        src="/assets/branding/bugscout-icon.svg"
        alt="BugScout"
        className="h-12 w-12 rounded-2xl animate-pulse shadow-lg shadow-cyan-500/25"
      />
      <span>Memuat modul BugScoutWeb...</span>
    </div>
  );
}

function ProtectedRoute({ children }) {
  const { user, loading } = useAuth();
  if (loading) {
    return <PageLoader fullScreen />;
  }
  if (!user) return <Navigate to="/" replace />;
  return (
    <AppLayout>
      <Suspense fallback={<PageLoader />}>{children}</Suspense>
    </AppLayout>
  );
}

function AdminRoute({ children }) {
  const { user, loading } = useAuth();
  if (loading) return <PageLoader fullScreen />;
  if (!user) return <Navigate to="/admin-login" replace />;
  if (user.role !== 'admin') return <Navigate to="/dashboard" replace />;
  return (
    <AppLayout>
      <Suspense fallback={<PageLoader />}>{children}</Suspense>
    </AppLayout>
  );
}

export default function App() {
  return (
    <AppErrorBoundary>
      <AuthProvider>
        <BrowserRouter>
          <Suspense fallback={<PageLoader fullScreen />}>
            <Routes>
              {/* Halaman Depan Publik (Landing Page SEO + Login Google khusus Pengguna) */}
              <Route path="/" element={<LandingPage />} />
              <Route path="/login" element={<AuthPage portal="user" />} />
              <Route path="/auth" element={<AuthPage portal="user" />} />
              {/* Login Khusus Admin (Face ID / Password) di link terpisah */}
              <Route path="/admin-login" element={<AuthPage portal="admin" />} />
              <Route path="/admin" element={<AuthPage portal="admin" />} />
              <Route
                path="/dashboard"
                element={
                  <ProtectedRoute>
                    <DashboardPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/targets"
                element={
                  <ProtectedRoute>
                    <TargetsAndScanPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/code-audit"
                element={
                  <ProtectedRoute>
                    <CodeAuditPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/bot"
                element={
                  <AdminRoute>
                    <BotCredentialsPage />
                  </AdminRoute>
                }
              />
              <Route
                path="/schedules"
                element={
                  <AdminRoute>
                    <SchedulesPage />
                  </AdminRoute>
                }
              />
              <Route
                path="/scans/:scanId"
                element={
                  <ProtectedRoute>
                    <ScanDetailPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/history"
                element={
                  <AdminRoute>
                    <HistoryAuditPage />
                  </AdminRoute>
                }
              />
              <Route
                path="/defense-guide"
                element={
                  <ProtectedRoute>
                    <DefenseCenterPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/billing"
                element={
                  <ProtectedRoute>
                    <BillingPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/help"
                element={
                  <ProtectedRoute>
                    <SupportCenterPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/profile"
                element={
                  <AdminRoute>
                    <ProfileSecurityPage />
                  </AdminRoute>
                }
              />
              <Route
                path="/users-chat"
                element={
                  <AdminRoute>
                    <AdminUsersChatPage />
                  </AdminRoute>
                }
              />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </Suspense>
        </BrowserRouter>
      </AuthProvider>
    </AppErrorBoundary>
  );
}
