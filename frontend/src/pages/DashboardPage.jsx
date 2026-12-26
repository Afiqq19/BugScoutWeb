import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Globe,
  ShieldAlert,
  Award,
  Radar,
  ArrowRight,
  PlusCircle,
  Bot,
  UserCog,
  CalendarClock,
  FileCode2,
  ShieldCheck,
  CreditCard,
  Bell,
  CheckCircle2,
} from 'lucide-react';
import { api } from '../services/api.js';
import { useAuth } from '../context/AuthContext.jsx';
import MetricCard from '../components/common/MetricCard.jsx';
import GradeBadge from '../components/common/GradeBadge.jsx';
import StatusBadge from '../components/common/StatusBadge.jsx';
import SecurityGauge from '../components/common/SecurityGauge.jsx';
import SecurityTrendChart from '../components/charts/SecurityTrendChart.jsx';
import CyberGlobeCanvas from '../components/visuals/CyberGlobeCanvas.jsx';

export default function DashboardPage() {
  const { user, refreshProfile } = useAuth();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [adminPaymentAlerts, setAdminPaymentAlerts] = useState({ count: 0, items: [] });

  useEffect(() => {
    refreshProfile().catch(() => {});
    api
      .getDashboardOverview()
      .then(setData)
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
    if (user?.role === 'admin') {
      api
        .adminGetPaymentNotifications()
        .then((res) => {
          if (res?.success) {
            setAdminPaymentAlerts({ count: Number(res.count || 0), items: res.items || [] });
          }
        })
        .catch(() => {});
    }
  }, [user?.role]);

  if (loading) {
    return (
      <div className="space-y-6 animate-pulse">
        <div className="h-44 rounded-2xl bg-slate-900/70 border border-slate-800" />
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-28 rounded-2xl bg-slate-900/70 border border-slate-800" />
          ))}
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="rounded-xl bg-rose-500/15 border border-rose-500/40 p-4 text-sm text-rose-300">
        {error}
      </div>
    );
  }

  const m = data?.metrics || {};
  const recentScans = data?.recentScans || [];
  const sev = m.severityBreakdown || { critical: 0, high: 0, medium: 0, low: 0 };
  const totalSev = Math.max(1, sev.critical + sev.high + sev.medium + sev.low);

  const isAdmin = user?.role === 'admin';
  const isMonthlyMember =
    !isAdmin &&
    user?.active_plan === 'complete_monthly' &&
    (!user?.plan_expires_at || new Date(user.plan_expires_at).getTime() > Date.now());
  const hasAnyCredits =
    !isAdmin &&
    ((user?.scan_credits ?? 0) > 0 || (user?.audit_credits ?? 0) > 0 || Boolean(user?.defense_access));

  const severityBars = [
    { label: 'Critical', count: sev.critical, color: 'bg-rose-500', text: 'text-rose-300' },
    { label: 'High', count: sev.high, color: 'bg-orange-500', text: 'text-orange-300' },
    { label: 'Medium', count: sev.medium, color: 'bg-amber-400', text: 'text-amber-300' },
    { label: 'Low', count: sev.low, color: 'bg-sky-400', text: 'text-sky-300' },
  ];

  return (
    <div className="space-y-6">
      {/* 3D Cyber Command Hero Banner */}
      <div className="neon-frame">
        <div className="relative overflow-hidden rounded-[1.2rem] bg-gradient-to-br from-slate-900 via-slate-950/95 to-cyan-950/40 p-6 sm:p-8">
          <div className="absolute right-0 top-0 bottom-0 w-80 sm:w-96 opacity-85 pointer-events-none hidden md:block">
            <CyberGlobeCanvas variant="banner" />
          </div>

          <div className="relative z-10 max-w-2xl space-y-4">
            <div>
              <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-cyan-300 bg-cyan-500/10 border border-cyan-400/30 px-3 py-1 rounded-full">
                <Radar className="h-3 w-3 animate-pulse" />{' '}
                {isAdmin
                  ? 'Security Command Center'
                  : isMonthlyMember
                  ? '★ Member Pro Aktif (30 Hari)'
                  : hasAnyCredits
                  ? 'Paket Eceran Aktif'
                  : 'Akun Google • Belum Member'}
              </span>
              <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-white mt-3">
                {isAdmin
                  ? 'Pantau & Lindungi Website Anda Secara Real-Time'
                  : isMonthlyMember
                  ? `Selamat Datang, Member Pro ${user?.name || ''}`
                  : `Halo, ${user?.name || 'Pengunjung'} — Pilih Paket atau Daftar Member`}
              </h1>
              <p className="text-sm text-slate-300 mt-1.5 leading-relaxed">
                {isAdmin
                  ? 'Audit otomatis 7 modul keamanan, bot Playwright berscreenshot, export PDF, serta prompt perbaikan siap-salin untuk AI coding Anda.'
                  : isMonthlyMember
                  ? 'Status Member Pro Anda aktif (berlaku 30 hari penuh, sisa kuota otomatis hangus saat masa aktif berakhir meski baru 1x scan).'
                  : 'Akun Anda saat ini belum berstatus Member. Beli kuota satuan atau aktifkan Paket Komplit Pro (Bulanan 30 Hari) lewat QRIS untuk menjadi Member Pro.'}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 pt-1">
              <Link to="/targets" className="btn-primary">
                <PlusCircle className="h-4 w-4" />
                Scan Link Website
              </Link>
              <Link to="/code-audit" className="btn-secondary border-cyan-500/35 text-cyan-200">
                <FileCode2 className="h-4 w-4 text-cyan-400" />
                Audit Celah Kodingan
              </Link>
              <Link to="/defense-guide" className="btn-secondary border-emerald-500/35 text-emerald-200">
                <ShieldCheck className="h-4 w-4 text-emerald-400" />
                Penanganan Celah
              </Link>
              {user?.role === 'admin' ? (
                <>
                  <Link to="/bot" className="btn-secondary">
                    <Bot className="h-4 w-4 text-emerald-400" />
                    Bot & Uji Login
                  </Link>
                  <Link to="/profile" className="btn-secondary">
                    <UserCog className="h-4 w-4 text-indigo-400" />
                    Keamanan &amp; QRIS
                  </Link>
                </>
              ) : (
                <Link to="/billing" className="btn-secondary border-amber-500/40 text-amber-200">
                  <CreditCard className="h-4 w-4 text-amber-300" />
                  Beli Paket / Bayar QRIS
                </Link>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Notifikasi Antrean ACC Pembayaran Khusus Admin */}
      {isAdmin && adminPaymentAlerts.count > 0 && (
        <div className="rounded-2xl bg-amber-500/12 border border-amber-400/50 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-lg shadow-amber-950/20">
          <div className="flex items-start gap-3">
            <div className="p-2.5 rounded-xl bg-amber-500/20 text-amber-300 shrink-0">
              <Bell className="h-5 w-5 animate-bounce" />
            </div>
            <div className="space-y-0.5">
              <div className="text-sm font-extrabold text-amber-200">
                Ada {adminPaymentAlerts.count} Pembayaran QRIS Menunggu Verifikasi ACC!
              </div>
              <div className="text-xs text-slate-300">
                {adminPaymentAlerts.items
                  .slice(0, 2)
                  .map(
                    (it) =>
                      `#${it.order_code} (${it.user_name} • Rp ${Number(
                        it.total_amount || 0
                      ).toLocaleString('id-ID')})`
                  )
                  .join(' • ')}
                {adminPaymentAlerts.count > 2 ? ` • dan ${adminPaymentAlerts.count - 2} lainnya` : ''}
              </div>
            </div>
          </div>
          <Link to="/profile?tab=billing" className="btn-primary text-xs py-2.5 px-4 shrink-0">
            <CheckCircle2 className="h-4 w-4" />
            Lihat &amp; ACC Sekarang
          </Link>
        </div>
      )}

      {/* Banner Status Akun & Kuota (Non-Admin) */}
      {!isAdmin && (
        <div
          className={`glass-panel p-4 sm:p-5 flex flex-col md:flex-row md:items-center justify-between gap-4 ${
            isMonthlyMember ? 'border-emerald-500/45 bg-emerald-950/15' : 'border-cyan-500/30'
          }`}
        >
          <div className="space-y-1">
            <div className="text-xs font-bold uppercase tracking-wider text-cyan-300 flex items-center gap-2 flex-wrap">
              <CreditCard className="h-3.5 w-3.5" />
              <span>Status Akun ({user?.email}):</span>
              <span
                className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold ${
                  isMonthlyMember
                    ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/40'
                    : hasAnyCredits
                    ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-400/40'
                    : 'bg-amber-500/20 text-amber-200 border border-amber-400/40'
                }`}
              >
                {isMonthlyMember
                  ? `★ MEMBER PRO s/d ${new Date(user.plan_expires_at).toLocaleDateString('id-ID')}`
                  : hasAnyCredits
                  ? 'PAKET ECERAN (BELUM MEMBER)'
                  : 'BELUM MEMBER (FREE)'}
              </span>
            </div>
            <div className="text-xs text-slate-300 flex flex-wrap items-center gap-3 pt-0.5">
              <span>
                Scan Website: <strong className="text-white">{user?.scan_credits ?? 0}x</strong>
              </span>
              <span>•</span>
              <span>
                Audit Kodingan: <strong className="text-white">{user?.audit_credits ?? 0}x</strong>
              </span>
              <span>•</span>
              <span>
                Penanganan Celah &amp; PDF Gabungan:{' '}
                <strong className={user?.defense_access ? 'text-emerald-300' : 'text-amber-300'}>
                  {user?.defense_access ? 'Aktif' : 'Belum Dibuka'}
                </strong>
              </span>
              {isMonthlyMember && (
                <>
                  <span>•</span>
                  <span className="text-[11px] text-amber-200">
                    Hangus otomatis 1 bulan walau baru 1x scan
                  </span>
                </>
              )}
            </div>
          </div>
          <Link to="/billing" className="btn-primary text-xs shrink-0">
            <CreditCard className="h-4 w-4" />
            {isMonthlyMember ? 'Perpanjang Member Pro' : 'Bayar Paket / Daftar Member'}
          </Link>
        </div>
      )}

      {/* Kartu Metrik */}
      {user?.role === 'admin' ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <MetricCard
            title="Total Website"
            value={m.totalWebsites ?? 0}
            subtitle="Website tersimpan di console"
            icon={Globe}
            accent="cyan"
            delay={0}
          />
          <MetricCard
            title="Skor Rata-rata"
            value={`${m.averageSecurityScore ?? 0}/100`}
            subtitle={`Grade Keseluruhan: ${m.averageSecurityGrade || '-'}`}
            icon={Award}
            accent="emerald"
            delay={0.05}
          />
          <MetricCard
            title="Temuan Critical"
            value={m.totalCriticalFindings ?? 0}
            subtitle={`High: ${sev.high} • Medium: ${sev.medium}`}
            icon={ShieldAlert}
            accent="rose"
            delay={0.1}
          />
          <MetricCard
            title="Sisa Kuota Hari Ini"
            value={`${m.quota?.remaining ?? 0}`}
            subtitle={`Terpakai ${m.quota?.usedToday ?? 0} dari ${m.quota?.limit ?? 999} scan`}
            icon={Radar}
            accent="indigo"
            delay={0.15}
          />
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <MetricCard
            title="Kuota Scan Website"
            value={`${user?.scan_credits ?? 0}x`}
            subtitle="Siap pakai untuk Scan URL"
            icon={Radar}
            accent="cyan"
            delay={0}
          />
          <MetricCard
            title="Kuota Audit Kodingan"
            value={`${user?.audit_credits ?? 0}x`}
            subtitle="Audit folder lokal laptop (SAST)"
            icon={FileCode2}
            accent="indigo"
            delay={0.05}
          />
          <MetricCard
            title="Penanganan Celah"
            value={user?.defense_access ? 'Aktif' : 'Terkunci'}
            subtitle={user?.active_plan ? `Paket: ${user.active_plan}` : 'Buka via Paket Komplit'}
            icon={ShieldCheck}
            accent="emerald"
            delay={0.1}
          />
          <MetricCard
            title="Skor Keamanan Saya"
            value={`${m.averageSecurityScore ?? 0}/100`}
            subtitle={`${m.totalWebsites ?? 0} website • Grade ${m.averageSecurityGrade || '-'}`}
            icon={Award}
            accent="rose"
            delay={0.15}
          />
        </div>
      )}

      {/* Analytics Row: Trend Chart + Radial Gauge & Severity Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-8 glass-panel p-6 flex flex-col justify-between">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4">
            <div>
              <h2 className="text-base font-bold text-white">Tren Skor Keamanan & Temuan</h2>
              <p className="text-xs text-slate-400">
                Perkembangan skor rata-rata serta jumlah temuan berisiko tinggi lintas waktu
              </p>
            </div>
          </div>
          <SecurityTrendChart data={data?.trend || []} />
        </div>

        <div className="lg:col-span-4 glass-panel p-6 flex flex-col justify-between space-y-5">
          <div className="text-center">
            <h2 className="text-sm font-bold text-white mb-4">Postur Keamanan Keseluruhan</h2>
            <SecurityGauge
              score={m.averageSecurityScore ?? 0}
              grade={m.averageSecurityGrade || '-'}
              size={146}
            />
          </div>

          <div className="space-y-2.5 pt-3 border-t border-slate-800/80">
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Distribusi Risiko Aktif
            </div>
            {severityBars.map((bar) => (
              <div key={bar.label} className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className={`font-semibold ${bar.text}`}>{bar.label}</span>
                  <span className="font-mono text-slate-300">{bar.count}</span>
                </div>
                <div className="h-1.5 rounded-full bg-slate-900 overflow-hidden">
                  <div
                    className={`h-full rounded-full ${bar.color}`}
                    style={{ width: `${Math.round((bar.count / totalSev) * 100)}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Daftar Scan Terbaru */}
      <div className="glass-panel overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-800/80 flex items-center justify-between">
          <div>
            <h2 className="text-base font-bold text-white">Pemindaian Terbaru</h2>
            <p className="text-xs text-slate-400">Klik Detail untuk membuka laporan AI & PDF</p>
          </div>
          <Link
            to={user?.role === 'admin' ? '/history' : '/targets'}
            className="text-xs font-semibold text-cyan-400 hover:underline"
          >
            {user?.role === 'admin' ? 'Lihat Semua Riwayat →' : 'Kelola & Scan Website →'}
          </Link>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-950/60 text-xs uppercase text-slate-400 border-b border-slate-800/80">
              <tr>
                <th className="px-6 py-3">Target Website</th>
                <th className="px-4 py-3">Mode</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Skor & Grade</th>
                <th className="px-4 py-3">Temuan</th>
                <th className="px-6 py-3 text-right">Laporan</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {recentScans.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-6 py-10 text-center text-slate-400">
                    Belum ada pemindaian. Klik <strong>Mulai Scan Baru</strong> untuk mengaudit
                    website pertama Anda.
                  </td>
                </tr>
              ) : (
                recentScans.map((scan) => (
                  <tr key={scan.id} className="hover:bg-cyan-500/[0.04] transition">
                    <td className="px-6 py-3.5">
                      <div className="font-semibold text-white">{scan.normalized_host}</div>
                      <div className="text-xs text-slate-400">
                        {new Date(scan.created_at).toLocaleString('id-ID')}
                      </div>
                    </td>
                    <td className="px-4 py-3.5">
                      <span className="uppercase text-[11px] font-mono px-2.5 py-1 rounded-lg bg-slate-800/90 border border-slate-700/70 text-slate-200">
                        {scan.scan_mode}
                      </span>
                    </td>
                    <td className="px-4 py-3.5">
                      <StatusBadge status={scan.status} />
                    </td>
                    <td className="px-4 py-3.5">
                      {scan.security_grade ? (
                        <GradeBadge grade={scan.security_grade} score={scan.security_score} size="sm" />
                      ) : (
                        <span className="text-xs text-slate-500">-</span>
                      )}
                    </td>
                    <td className="px-4 py-3.5 text-xs">
                      <span className="text-rose-400 font-semibold">
                        {scan.critical_findings ?? 0} Critical
                      </span>
                      <span className="text-slate-500"> / {scan.total_findings ?? 0} total</span>
                    </td>
                    <td className="px-6 py-3.5 text-right">
                      <Link
                        to={`/scans/${scan.id}`}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-cyan-400 hover:text-cyan-200 transition"
                      >
                        Detail <ArrowRight className="h-3.5 w-3.5" />
                      </Link>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
