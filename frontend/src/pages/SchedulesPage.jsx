import React, { useEffect, useState } from 'react';
import {
  CalendarClock,
  BellRing,
  Trash2,
  Power,
  Mail,
  Send,
} from 'lucide-react';
import { api } from '../services/api.js';

export default function SchedulesPage() {
  const [targets, setTargets] = useState([]);
  const [schedules, setSchedules] = useState([]);
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState(null);

  const [targetId, setTargetId] = useState('');
  const [scanMode, setScanMode] = useState('quick');
  const [frequency, setFrequency] = useState('weekly');
  const [notifyChannel, setNotifyChannel] = useState('email');
  const [saving, setSaving] = useState(false);

  async function loadAll() {
    setLoading(true);
    try {
      const [tRes, sRes] = await Promise.all([api.listTargets(), api.listSchedules()]);
      const tList = tRes.targets || [];
      setTargets(tList);
      setSchedules(sRes.schedules || []);
      if (tList.length && !targetId) {
        setTargetId(String(tList[0].id));
      }
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadAll();
  }, []);

  async function handleCreate(e) {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    try {
      await api.createSchedule({
        targetId: Number(targetId),
        scanMode,
        frequency,
        notifyChannel,
      });
      setFeedback({ type: 'success', text: 'Jadwal scan otomatis berhasil ditambahkan.' });
      await loadAll();
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    } finally {
      setSaving(false);
    }
  }

  async function handleToggle(schedule) {
    await api.toggleSchedule(schedule.id, !schedule.is_active);
    await loadAll();
  }

  async function handleDelete(id) {
    await api.deleteSchedule(id);
    await loadAll();
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl sm:text-3xl font-extrabold text-white flex items-center gap-2.5">
          <CalendarClock className="h-7 w-7 text-amber-400" />
          Jadwal Scan & Notifikasi Alert
        </h1>
        <p className="text-sm text-slate-400 mt-1">
          Atur audit berkala harian atau mingguan. Sistem otomatis mengirim peringatan Email atau
          Telegram saat ditemukan celah Critical atau sertifikat SSL akan kedaluwarsa.
        </p>
      </div>

      {feedback && (
        <div
          className={`rounded-xl px-4 py-3 text-xs border ${
            feedback.type === 'success'
              ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
              : 'bg-rose-500/15 border-rose-500/40 text-rose-300'
          }`}
        >
          {feedback.text}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Form Tambah Jadwal */}
        <form onSubmit={handleCreate} className="glass-panel p-6 space-y-4">
          <h2 className="text-base font-bold text-white flex items-center gap-2">
            <BellRing className="h-4 w-4 text-cyan-400" />
            Buat Jadwal Baru
          </h2>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">
              Website Target
            </label>
            <select
              required
              value={targetId}
              onChange={(e) => setTargetId(e.target.value)}
              className="input-field"
            >
              <option value="">-- Pilih Website --</option>
              {targets.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.normalized_host}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">
              Frekuensi Scan
            </label>
            <select
              value={frequency}
              onChange={(e) => setFrequency(e.target.value)}
              className="input-field"
            >
              <option value="daily">Harian (Setiap 02:00 UTC)</option>
              <option value="weekly">Mingguan (Setiap Senin 03:00 UTC)</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">Mode Scan</label>
            <select
              value={scanMode}
              onChange={(e) => setScanMode(e.target.value)}
              className="input-field"
            >
              <option value="quick">Quick Scan (7 Modul Pasif)</option>
              <option value="deep">Deep Scan + Bot Playwright</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">
              Kanal Peringatan
            </label>
            <select
              value={notifyChannel}
              onChange={(e) => setNotifyChannel(e.target.value)}
              className="input-field"
            >
              <option value="email">Email (SMTP)</option>
              <option value="telegram">Telegram Bot</option>
            </select>
          </div>

          <button type="submit" disabled={saving || !targetId} className="btn-primary w-full">
            {saving ? 'Menyimpan...' : 'Aktifkan Jadwal'}
          </button>
        </form>

        {/* Daftar Jadwal Aktif */}
        <div className="lg:col-span-2 glass-panel p-6 space-y-4">
          <h2 className="text-base font-bold text-white">
            Daftar Jadwal Terdaftar ({schedules.length})
          </h2>

          {loading ? (
            <div className="text-xs text-slate-400">Memuat jadwal...</div>
          ) : schedules.length === 0 ? (
            <div className="rounded-xl bg-slate-950/60 border border-slate-800 p-8 text-center text-xs text-slate-400">
              Belum ada jadwal otomatis. Tambahkan jadwal di sebelah kiri agar website Anda terus
              terpantau.
            </div>
          ) : (
            <div className="space-y-3">
              {schedules.map((s) => (
                <div
                  key={s.id}
                  className="rounded-xl bg-slate-950/75 border border-slate-800 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-bold text-sm text-white">{s.domain_url}</span>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                          s.is_active
                            ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40'
                            : 'bg-slate-800 text-slate-400 border-slate-700'
                        }`}
                      >
                        {s.is_active ? 'Aktif' : 'Nonaktif'}
                      </span>
                    </div>
                    <div className="text-xs text-slate-400 flex items-center gap-3 flex-wrap">
                      <span>{s.frequency === 'daily' ? 'Harian' : 'Mingguan'}</span>
                      <span>•</span>
                      <span className="uppercase font-mono">{s.scan_mode}</span>
                      <span>•</span>
                      <span className="inline-flex items-center gap-1">
                        {s.notify_channel === 'telegram' ? (
                          <Send className="h-3 w-3 text-sky-400" />
                        ) : (
                          <Mail className="h-3 w-3 text-amber-400" />
                        )}
                        {s.notify_channel}
                      </span>
                    </div>
                    {s.last_run_at && (
                      <div className="text-[11px] text-slate-500">
                        Terakhir dijalankan: {new Date(s.last_run_at).toLocaleString('id-ID')}
                      </div>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleToggle(s)}
                      className="btn-secondary text-xs py-1.5 px-3"
                    >
                      <Power className="h-3.5 w-3.5" />
                      {s.is_active ? 'Matikan' : 'Aktifkan'}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(s.id)}
                      className="p-2 rounded-lg text-slate-500 hover:text-rose-300 hover:bg-rose-500/10"
                      title="Hapus jadwal"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
