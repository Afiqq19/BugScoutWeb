import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext.jsx';
import AppLayout from './components/layout/AppLayout.jsx';
import AuthPage from './pages/AuthPage.jsx';
import DashboardPage from './pages/DashboardPage.jsx';
import TargetsAndScanPage from './pages/TargetsAndScanPage.jsx';
import CodeAuditPage from './pages/CodeAuditPage.jsx';
import BotCredentialsPage from './pages/BotCredentialsPage.jsx';
import SchedulesPage from './pages/SchedulesPage.jsx';
import ScanDetailPage from './pages/ScanDetailPage.jsx';
import HistoryAuditPage from './pages/HistoryAuditPage.jsx';
import ProfileSecurityPage from './pages/ProfileSecurityPage.jsx';

function ProtectedRoute({ children }) {
  const { user, loading } = useAuth();
  if (loading) {
    return (
      <div className="min-h-screen cyber-bg flex items-center justify-center text-sm text-slate-400">
        Memuat sesi BugScoutWeb...
      </div>
    );
  }
  if (!user) return <Navigate to="/" replace />;
  return <AppLayout>{children}</AppLayout>;
}

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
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
      </BrowserRouter>
    </AuthProvider>
  );
}
