import React, { createContext, useContext, useEffect, useState } from 'react';
import { api, clearAuthStorage, getAuthToken } from '../services/api.js';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [quota, setQuota] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    // Bersihkan sisa flag demo lama jika pernah tersimpan di browser
    localStorage.removeItem('bugscout_demo');

    async function bootstrap() {
      const token = getAuthToken();
      if (!token || token === 'demo-mode-token') {
        clearAuthStorage();
        setLoading(false);
        return;
      }
      try {
        const res = await api.getMe();
        setUser(res.user);
        setQuota(res.quota);
      } catch {
        clearAuthStorage();
        setUser(null);
      } finally {
        setLoading(false);
      }
    }
    bootstrap();
  }, []);

  async function login(identifier, password) {
    clearAuthStorage();
    const res = await api.login(identifier, password);
    localStorage.setItem('bugscout_token', res.token);
    setUser(res.user);
    setQuota(res.quota || null);
    return res;
  }

  async function loginWithFace(descriptor) {
    clearAuthStorage();
    const res = await api.verifyFaceLogin(descriptor);
    localStorage.setItem('bugscout_token', res.token);
    setUser(res.user);
    setQuota(res.quota || null);
    return res;
  }

  async function loginWithGoogle(credential) {
    clearAuthStorage();
    const res = await api.loginWithGoogle(credential);
    localStorage.setItem('bugscout_token', res.token);
    setUser(res.user);
    setQuota(res.quota || null);
    return res;
  }

  function logout() {
    clearAuthStorage();
    setUser(null);
    setQuota(null);
  }

  async function refreshProfile() {
    const res = await api.getMe();
    setUser(res.user);
    setQuota(res.quota || null);
    return res;
  }

  return (
    <AuthContext.Provider
      value={{
        user,
        quota,
        loading,
        login,
        loginWithFace,
        loginWithGoogle,
        logout,
        refreshProfile,
        setUser,
        setQuota,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
