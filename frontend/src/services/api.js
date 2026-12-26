const API_BASE = import.meta.env.VITE_API_BASE_URL || '/api';

export function getAuthToken() {
  try {
    // Wajib login ulang setelah tutup tab / keluar Chrome: gunakan sessionStorage (hapus sisa localStorage lama)
    localStorage.removeItem('bugscout_token');
    return sessionStorage.getItem('bugscout_token');
  } catch {
    return null;
  }
}

export function setAuthToken(token) {
  try {
    localStorage.removeItem('bugscout_token');
    localStorage.removeItem('bugscout_demo');
    sessionStorage.setItem('bugscout_token', token);
  } catch {
    // ignore storage quota errors
  }
}

export function clearAuthStorage() {
  try {
    sessionStorage.removeItem('bugscout_token');
    sessionStorage.removeItem('bugscout_demo');
    localStorage.removeItem('bugscout_token');
    localStorage.removeItem('bugscout_demo');
  } catch {
    // ignore
  }
}

async function request(path, options = {}) {
  const token = getAuthToken();
  const headers = {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(options.headers || {}),
  };

  let res;
  const timeoutMs = Number(options.timeoutMs || 45000);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    res = await fetch(`${API_BASE}${path}`, {
      ...options,
      signal: options.signal || controller.signal,
      headers,
    });
  } catch (err) {
    if (err?.name === 'AbortError') {
      throw new Error('Permintaan ke server memakan waktu terlalu lama (timeout). Silakan coba lagi.');
    }
    const isLocal =
      typeof window !== 'undefined' &&
      ['localhost', '127.0.0.1'].includes(window.location.hostname);
    throw new Error(
      isLocal
        ? 'Tidak dapat terhubung ke Backend API (http://localhost:4000). Pastikan server backend sudah menyala.'
        : 'Koneksi ke server terputus sementara (kemungkinan server sedang restart update). Tunggu 3 detik lalu coba lagi.'
    );
  } finally {
    clearTimeout(timer);
  }

  if (!res.ok) {
    const rawText = await res.text().catch(() => '');
    let errBody = {};
    try {
      errBody = rawText ? JSON.parse(rawText) : {};
    } catch {
      errBody = {};
    }

    const isLocal =
      typeof window !== 'undefined' &&
      ['localhost', '127.0.0.1'].includes(window.location.hostname);
    const message =
      errBody.message ||
      (res.status >= 500 && !rawText
        ? isLocal
          ? 'Server Backend (port 4000) belum menyala. Buka terminal baru lalu jalankan: cd backend && npm.cmd run dev'
          : 'Server sedang memulai ulang setelah update. Tunggu 3–5 detik lalu klik ulang.'
        : `Permintaan gagal (HTTP ${res.status})`);

    const err = new Error(message);
    err.status = res.status;
    err.code = errBody.code;
    err.details = errBody.details || null;
    throw err;
  }

  if (options.responseType === 'blob') {
    return res.blob();
  }
  return res.json();
}

export const api = {
  getVersion() {
    return request('/version');
  },

  getHealth() {
    return request('/health');
  },

  getDeployInfo() {
    return request('/mss-deploy/info');
  },

  triggerDeploy() {
    return request('/mss-deploy/trigger', {
      method: 'POST',
    });
  },

  login(identifier, password) {
    return request('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ identifier, password }),
    });
  },

  loginWithGoogle(credential) {
    return request('/auth/google', {
      method: 'POST',
      body: JSON.stringify({ credential }),
    });
  },

  getPublicBillingConfig() {
    return request('/billing/public-config');
  },

  getBillingOverview() {
    return request('/billing/overview');
  },

  createPaymentOrder(planId) {
    return request('/billing/orders', {
      method: 'POST',
      body: JSON.stringify({ planId }),
    });
  },

  confirmPaymentOrder(orderId, payload) {
    return request(`/billing/orders/${orderId}/confirm`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  cancelPaymentOrder(orderId) {
    return request(`/billing/orders/${orderId}/cancel`, {
      method: 'POST',
    });
  },

  clearExpiredPaymentOrders() {
    return request('/billing/orders/expired', {
      method: 'DELETE',
    });
  },

  adminGetPaymentNotifications() {
    return request('/billing/admin/notifications');
  },

  adminGetBillingPanel() {
    return request('/billing/admin/panel');
  },

  adminUpdateBillingSettings(payload) {
    return request('/billing/admin/settings', {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  },

  adminApproveOrder(orderId, adminNote = '') {
    return request(`/billing/admin/orders/${orderId}/approve`, {
      method: 'POST',
      body: JSON.stringify({ adminNote }),
    });
  },

  adminRejectOrder(orderId, adminNote = '') {
    return request(`/billing/admin/orders/${orderId}/reject`, {
      method: 'POST',
      body: JSON.stringify({ adminNote }),
    });
  },

  adminReverifyOrderWithAi(orderId) {
    return request(`/billing/admin/orders/${orderId}/ai-verify`, {
      method: 'POST',
    });
  },

  adminClearExpiredOrders() {
    return request('/billing/admin/orders/expired', {
      method: 'DELETE',
    });
  },

  // Live Chat Member (Socket.IO + REST Fallback)
  getMyChat() {
    return request('/chat/my');
  },

  getMyUnreadChat() {
    return request('/chat/unread-count');
  },

  sendMyChatMessage(payload) {
    return request('/chat/my/messages', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  acceptTerms() {
    return request('/auth/accept-terms', {
      method: 'POST',
    });
  },

  listMyBugReports() {
    return request('/chat/bug-reports');
  },

  createMyBugReport(payload) {
    return request('/chat/bug-reports', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  adminUpdateBugReport(reportId, payload) {
    return request(`/admin/users/bug-reports/${reportId}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  },

  adminGetUserTermsProof(userId) {
    return request(`/admin/users/${userId}/terms-proof`);
  },

  adminDownloadUserTermsProofPdf(userId) {
    return request(`/admin/users/${userId}/terms-proof/pdf`, {
      responseType: 'blob',
    });
  },

  // Admin: Manajemen Pengguna (NP), Pembayar Terakhir & Live Chat
  adminGetUsersNotifications() {
    return request('/admin/users/notifications');
  },

  adminGetUsersOverview(search = '') {
    const qs = search ? `?search=${encodeURIComponent(search)}` : '';
    return request(`/admin/users/overview${qs}`);
  },

  adminUpdateUserCredits(userId, payload) {
    return request(`/admin/users/${userId}/credits`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  },

  adminManualActivatePayment(userId, payload) {
    return request(`/admin/users/${userId}/manual-payment`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  adminGetUserChatThread(userId) {
    return request(`/admin/users/chat/${userId}`);
  },

  adminPostChatMessage(userId, payload) {
    return request(`/admin/users/chat/${userId}/messages`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  adminToggleThreadAiMode(userId, aiPaused) {
    return request(`/admin/users/chat/${userId}/ai-mode`, {
      method: 'POST',
      body: JSON.stringify({ aiPaused }),
    });
  },

  adminToggleGlobalChatAi(enabled) {
    return request('/admin/users/chat/global-ai', {
      method: 'PUT',
      body: JSON.stringify({ enabled }),
    });
  },

  getFaceStatus() {
    return request('/auth/face-status');
  },

  verifyFaceLogin(descriptor) {
    return request('/auth/face-verify', {
      method: 'POST',
      body: JSON.stringify({ descriptor }),
    });
  },

  enrollFace(descriptor) {
    return request('/auth/face-enroll', {
      method: 'POST',
      body: JSON.stringify({ descriptor }),
    });
  },

  removeFace(currentPassword) {
    return request('/auth/face-enroll', {
      method: 'DELETE',
      body: JSON.stringify({ currentPassword }),
    });
  },

  getMe() {
    return request('/auth/me');
  },

  updateProfile(payload) {
    return request('/auth/profile', {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  },

  changePassword(currentPassword, newPassword) {
    return request('/auth/change-password', {
      method: 'POST',
      body: JSON.stringify({ currentPassword, newPassword }),
    });
  },

  getSecurityStatus() {
    return request('/auth/security-status');
  },

  getDashboardOverview() {
    return request('/dashboard/overview');
  },

  listTargets() {
    return request('/targets');
  },

  createTarget(domainUrl, method) {
    return request('/targets', {
      method: 'POST',
      body: JSON.stringify({ domainUrl, method }),
    });
  },

  verifyTarget(targetId, method) {
    return request(`/targets/${targetId}/verify`, {
      method: 'POST',
      body: JSON.stringify({ method }),
    });
  },

  saveCredentials(targetId, payload) {
    return request(`/targets/${targetId}/credentials`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  },

  deleteCredentials(targetId) {
    return request(`/targets/${targetId}/credentials`, {
      method: 'DELETE',
    });
  },

  deleteTarget(targetId) {
    return request(`/targets/${targetId}`, { method: 'DELETE' });
  },

  listScans() {
    return request('/scans');
  },

  createScan(payload) {
    return request('/scans', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  getScanDetail(scanId) {
    return request(`/scans/${scanId}`);
  },

  cancelScan(scanId) {
    return request(`/scans/${scanId}/cancel`, { method: 'POST' });
  },

  deleteScan(scanId) {
    return request(`/scans/${scanId}`, { method: 'DELETE' });
  },

  cleanupScans(mode = 'failed') {
    return request(`/scans/cleanup?mode=${encodeURIComponent(mode)}`, { method: 'DELETE' });
  },

  async downloadScanPdf(scanId, scope = 'unfixed', meta = {}) {
    const validScope = ['unfixed', 'new', 'all'].includes(scope) ? scope : 'unfixed';
    const suffixMap = {
      unfixed: 'belum-diperbaiki',
      new: 'temuan-baru',
      all: 'semua',
    };
    const blob = await request(`/scans/${scanId}/pdf?scope=${validScope}`, {
      responseType: 'blob',
    });

    const modeSlug = meta.useAuthBot
      ? 'bot'
      : meta.scanMode === 'deep'
      ? 'deep'
      : 'quick';
    const hostSlug = String(meta.host || `scan-${scanId}`).replace(/[^a-zA-Z0-9.-]/g, '-');
    const nowParts = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Jakarta',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    }).formatToParts(meta.date ? new Date(meta.date) : new Date());
    const dateSlug = `${nowParts.find((p) => p.type === 'day')?.value || '01'}-${
      nowParts.find((p) => p.type === 'month')?.value || '01'
    }-${nowParts.find((p) => p.type === 'year')?.value || '2026'}`;

    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `BugScoutWeb-${modeSlug}-${hostSlug}-${suffixMap[validScope]}-${dateSlug}.pdf`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    return true;
  },

  getFindingChat(findingId) {
    return request(`/ai/findings/${findingId}/chat`);
  },

  sendFindingChat(findingId, message) {
    return request(`/ai/findings/${findingId}/chat`, {
      method: 'POST',
      body: JSON.stringify({ message }),
    });
  },

  listSchedules() {
    return request('/schedules');
  },

  createSchedule(payload) {
    return request('/schedules', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  toggleSchedule(scheduleId, isActive) {
    return request(`/schedules/${scheduleId}`, {
      method: 'PATCH',
      body: JSON.stringify({ isActive }),
    });
  },

  deleteSchedule(scheduleId) {
    return request(`/schedules/${scheduleId}`, { method: 'DELETE' });
  },

  listAuditLogs() {
    return request('/audit/logs');
  },

  deleteAuditLog(logId) {
    return request(`/audit/logs/${logId}`, { method: 'DELETE' });
  },

  clearAuditLogs() {
    return request('/audit/logs', { method: 'DELETE' });
  },

  getQuota() {
    return request('/audit/quota');
  },

  getVulnerabilitySummary() {
    return request('/audit/vulnerability-summary');
  },

  async downloadExecutiveSummaryPdf() {
    const blob = await request('/audit/vulnerability-summary/pdf', {
      responseType: 'blob',
    });
    const nowParts = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Jakarta',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    }).formatToParts(new Date());
    const dateSlug = `${nowParts.find((p) => p.type === 'day')?.value || '01'}-${
      nowParts.find((p) => p.type === 'month')?.value || '01'
    }-${nowParts.find((p) => p.type === 'year')?.value || '2026'}`;

    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `BugScoutWeb-Ringkasan-Semua-Website-${dateSlug}.pdf`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    return true;
  },

  getCodeAuditWorkspaces() {
    return request('/code-audit/workspaces');
  },

  runCodeAudit(projectPath) {
    return request('/code-audit/scan', {
      method: 'POST',
      body: JSON.stringify({ projectPath }),
    });
  },

  checkCodeAuditCves(dependencies = []) {
    return request('/code-audit/check-cve', {
      method: 'POST',
      body: JSON.stringify({ dependencies }),
    });
  },

  saveLocalCodeAudit(auditData) {
    return request('/code-audit/save-local', {
      method: 'POST',
      body: JSON.stringify({ auditData }),
    });
  },

  listCodeAuditHistory() {
    return request('/code-audit/history');
  },

  getCodeAuditHistoryDetail(runId) {
    return request(`/code-audit/history/${runId}`);
  },

  deleteCodeAuditHistory(runId) {
    return request(`/code-audit/history/${runId}`, { method: 'DELETE' });
  },

  clearCodeAuditHistory() {
    return request('/code-audit/history', { method: 'DELETE' });
  },

  async downloadCodeAuditPdf(projectPath, auditData = null) {
    const blob = await request('/code-audit/pdf', {
      method: 'POST',
      body: JSON.stringify(auditData ? { auditData } : { projectPath }),
      responseType: 'blob',
    });
    const rawName =
      auditData?.projectName ||
      String(projectPath || 'proyek').split(/[\\/]/).filter(Boolean).pop() ||
      'proyek';
    const safeName = rawName.replace(/[^a-zA-Z0-9._-]/g, '-');
    const sourceSlug = auditData?.sourceType === 'local_laptop' ? 'lokal' : 'server';
    const nowParts = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Jakarta',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    }).formatToParts(new Date());
    const dateSlug = `${nowParts.find((p) => p.type === 'day')?.value || '01'}-${
      nowParts.find((p) => p.type === 'month')?.value || '01'
    }-${nowParts.find((p) => p.type === 'year')?.value || '2026'}`;

    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `BugScoutWeb-sast-${sourceSlug}-${safeName}-${dateSlug}.pdf`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    return true;
  },
};
