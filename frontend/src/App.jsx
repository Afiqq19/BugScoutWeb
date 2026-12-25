import React, { Suspense, lazy } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext.jsx';
import AppLayout from './components/layout/AppLayout.jsx';

// Lazy-load tiap halaman agar ukuran bundle awal super kecil & loading HP/4G jauh lebih cepat!
const AuthPage = lazy(() => import('./pages/AuthPage.jsx'));
const DashboardPage = lazy(() => import('./pages/DashboardPage.jsx'));
const TargetsAndScanPage = lazy(() => import('./pages/TargetsAndScanPage.jsx'));
const CodeAuditPage = lazy(() => import('./pages/CodeAuditPage.jsx'));
const BotCredentialsPage = lazy(() => import('./pages/BotCredentialsPage.jsx'));
const SchedulesPage = lazy(() => import('./pages/SchedulesPage.jsx'));
const ScanDetailPage = lazy(() => import('./pages/ScanDetailPage.jsx'));
const HistoryAuditPage = lazy(() => import('./pages/HistoryAuditPage.jsx'));
const ProfileSecurityPage = lazy(() => import('./pages/ProfileSecurityPage.jsx'));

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

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Suspense fallback={<PageLoader fullScreen />}>
          <Routes>
            {/* Langsung Login / Verifikasi Wajah di root (tanpa Landing Page) */}
            <Route path="/" element={<AuthPage />} />
            <Route path="/auth" element={<AuthPage />} />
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
                <ProtectedRoute>
                  <BotCredentialsPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/schedules"
              element={
                <ProtectedRoute>
                  <SchedulesPage />
                </ProtectedRoute>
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
                <ProtectedRoute>
                  <HistoryAuditPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/profile"
              element={
                <ProtectedRoute>
                  <ProfileSecurityPage />
                </ProtectedRoute>
              }
            />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Suspense>
      </BrowserRouter>
    </AuthProvider>
  );
}
