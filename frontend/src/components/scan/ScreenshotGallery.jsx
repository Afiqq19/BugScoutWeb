import React, { useState } from 'react';
import {
  Camera,
  AlertTriangle,
  CheckCircle2,
  Maximize2,
  X,
  ExternalLink,
  Bug,
  Gauge,
  ImageOff,
  Layers,
  ShieldAlert,
  Download,
  Smartphone,
  Monitor,
  Flame,
} from 'lucide-react';

function loadTimeBadgeClass(ms) {
  if (!ms) return 'bg-slate-800/90 text-slate-200';
  if (ms <= 1500) return 'bg-emerald-500/85 text-slate-950';
  if (ms <= 3500) return 'bg-amber-400/90 text-slate-950';
  return 'bg-rose-500/90 text-white';
}

function shotHasAnyBug(shot) {
  const m = shot.page_metrics || {};
  return Boolean(
    m.hasBug ||
      Number(shot.console_errors_count || 0) > 0 ||
      Number(shot.http_status || 200) >= 400 ||
      Number(m.brokenImagesCount || 0) > 0 ||
      Number(m.mixedContentCount || 0) > 0 ||
      Number(m.formsWithoutCsrf || 0) > 0 ||
      Number(m.uiBugCount || 0) > 0 ||
      Number(m.horizontalOverflowPx || 0) > 14 ||
      m.isBlankScreen
  );
}

export default function ScreenshotGallery({ screenshots = [] }) {
  const [selectedShot, setSelectedShot] = useState(null);
  const [filterMode, setFilterMode] = useState('all'); // 'all' | 'bugs' | 'clean'

  if (!screenshots.length) {
    return (
      <div className="glass-panel p-8 text-center space-y-2">
        <Camera className="h-9 w-9 text-slate-600 mx-auto" />
        <div className="text-sm font-semibold text-slate-300">Belum ada screenshot bot</div>
        <p className="text-xs text-slate-400 max-w-md mx-auto">
          Jalankan <strong>Deep Scan + Bot Bug Hunter v4</strong> atau <strong>Bot & Uji Login</strong>{' '}
          untuk mengaudit semua fitur, menandai bug visual kotak merah, dan merekam screenshot otomatis.
        </p>
      </div>
    );
  }

  const timedShots = screenshots.filter((s) => Number(s.load_time_ms) > 0);
  const avgLoadMs = timedShots.length
    ? Math.round(timedShots.reduce((sum, s) => sum + Number(s.load_time_ms), 0) / timedShots.length)
    : null;
  const totalConsoleErrors = screenshots.reduce(
    (sum, s) => sum + Number(s.console_errors_count || 0),
    0
  );
  const bugShotsCount = screenshots.filter(shotHasAnyBug).length;
  const cleanShotsCount = screenshots.length - bugShotsCount;

  const displayedShots = screenshots.filter((shot) => {
    if (filterMode === 'bugs') return shotHasAnyBug(shot);
    if (filterMode === 'clean') return !shotHasAnyBug(shot);
    return true;
  });

  return (
    <div className="space-y-5">
      {/* Bot v4 Telemetry Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="glass-panel p-4 flex items-center gap-3">
          <div className="p-2.5 rounded-xl bg-cyan-500/15 text-cyan-300">
            <Layers className="h-4 w-4" />
          </div>
          <div>
            <div className="text-[11px] text-slate-400">Fitur / Layar Dipotret</div>
            <div className="text-lg font-extrabold text-white">{screenshots.length}</div>
          </div>
        </div>

        <div className="glass-panel p-4 flex items-center gap-3 border-rose-500/30">
          <div className="p-2.5 rounded-xl bg-rose-500/15 text-rose-300">
            <Flame className="h-4 w-4" />
          </div>
          <div>
            <div className="text-[11px] text-slate-400">Screenshot Berisi Bug</div>
            <div className="text-lg font-extrabold text-rose-300">{bugShotsCount}</div>
          </div>
        </div>

        <div className="glass-panel p-4 flex items-center gap-3">
          <div className="p-2.5 rounded-xl bg-amber-500/15 text-amber-300">
            <Bug className="h-4 w-4" />
          </div>
          <div>
            <div className="text-[11px] text-slate-400">Console / API Error</div>
            <div className="text-lg font-extrabold text-white">{totalConsoleErrors}</div>
          </div>
        </div>

        <div className="glass-panel p-4 flex items-center gap-3">
          <div className="p-2.5 rounded-xl bg-emerald-500/15 text-emerald-300">
            <Gauge className="h-4 w-4" />
          </div>
          <div>
            <div className="text-[11px] text-slate-400">Rata-rata Muat</div>
            <div className="text-lg font-extrabold text-white">
              {avgLoadMs !== null ? `${avgLoadMs} ms` : '-'}
            </div>
          </div>
        </div>
      </div>

      {/* Filter Cepat Screenshot Bug vs Bersih */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setFilterMode('all')}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-bold border transition ${
              filterMode === 'all'
                ? 'bg-cyan-500/20 border-cyan-400/60 text-cyan-200'
                : 'bg-slate-900/70 border-slate-800 text-slate-400 hover:text-white'
            }`}
          >
            Semua Screenshot ({screenshots.length})
          </button>
          <button
            type="button"
            onClick={() => setFilterMode('bugs')}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-bold border transition inline-flex items-center gap-1.5 ${
              filterMode === 'bugs'
                ? 'bg-rose-500/20 border-rose-400/70 text-rose-200'
                : 'bg-slate-900/70 border-slate-800 text-slate-400 hover:text-rose-200'
            }`}
          >
            <AlertTriangle className="h-3.5 w-3.5 text-rose-400" />
            Hanya Yang Ada Bug ({bugShotsCount})
          </button>
          <button
            type="button"
            onClick={() => setFilterMode('clean')}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-bold border transition inline-flex items-center gap-1.5 ${
              filterMode === 'clean'
                ? 'bg-emerald-500/20 border-emerald-400/60 text-emerald-200'
                : 'bg-slate-900/70 border-slate-800 text-slate-400 hover:text-emerald-200'
            }`}
          >
            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
            Fitur Bersih ({cleanShotsCount})
          </button>
        </div>
        <span className="text-[11px] text-slate-400">
          Klik foto untuk zoom, inspeksi detail error, atau download bukti PNG.
        </span>
      </div>

      {/* Screenshot Cards Grid */}
      {displayedShots.length === 0 ? (
        <div className="glass-panel p-8 text-center text-xs text-slate-400">
          Tidak ada screenshot pada filter ini.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {displayedShots.map((shot) => {
            const errors = Array.isArray(shot.console_errors) ? shot.console_errors : [];
            const metrics = shot.page_metrics || {};
            const isBug = shotHasAnyBug(shot);
            const isMobile = String(metrics.viewportLabel || '').toLowerCase().includes('mobile');

            return (
              <div
                key={shot.id}
                onClick={() => setSelectedShot(shot)}
                className={`glass-panel-hover overflow-hidden flex flex-col justify-between cursor-pointer group ${
                  isBug ? 'border-rose-500/45 shadow-lg shadow-rose-950/30' : ''
                }`}
              >
                <div className="aspect-video bg-slate-950 border-b border-slate-800/80 flex items-center justify-center relative overflow-hidden">
                  {shot.image_url ? (
                    <img
                      src={shot.image_url}
                      alt={shot.page_title || shot.page_url}
                      className="w-full h-full object-cover group-hover:scale-105 transition duration-500"
                    />
                  ) : (
                    <div className="text-center p-4 space-y-2">
                      <Camera className="h-8 w-8 text-cyan-400/70 mx-auto" />
                      <div className="text-xs font-medium text-slate-300">Playwright Snapshot</div>
                    </div>
                  )}

                  <div className="absolute inset-0 bg-slate-950/0 group-hover:bg-slate-950/45 transition flex items-center justify-center">
                    <span className="opacity-0 group-hover:opacity-100 transition inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-slate-900/90 border border-cyan-400/40 text-xs font-semibold text-cyan-200">
                      <Maximize2 className="h-3.5 w-3.5" /> Inspeksi Bug & Foto
                    </span>
                  </div>

                  {/* Top-left Bug / Viewport badge */}
                  <div className="absolute top-2.5 left-2.5 flex items-center gap-1.5">
                    {isBug && (
                      <span className="px-2 py-0.5 rounded-md text-[10px] font-extrabold bg-rose-600/95 text-white shadow">
                        BUG TERDETEKSI
                      </span>
                    )}
                    {isMobile && (
                      <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-indigo-500/90 text-white shadow inline-flex items-center gap-1">
                        <Smartphone className="h-3 w-3" /> Mobile
                      </span>
                    )}
                  </div>

                  {/* Top-right badges: Load time + HTTP status */}
                  <div className="absolute top-2.5 right-2.5 flex items-center gap-1.5">
                    {Number(shot.load_time_ms) > 0 && (
                      <span
                        className={`px-2 py-0.5 rounded-md text-[10px] font-mono font-bold shadow ${loadTimeBadgeClass(
                          shot.load_time_ms
                        )}`}
                      >
                        {shot.load_time_ms} ms
                      </span>
                    )}
                    <span
                      className={`px-2 py-0.5 rounded-md text-[10px] font-mono font-bold shadow ${
                        shot.http_status >= 400
                          ? 'bg-rose-500/90 text-white'
                          : 'bg-emerald-500/90 text-slate-950'
                      }`}
                    >
                      HTTP {shot.http_status || 200}
                    </span>
                  </div>
                </div>

                <div className="p-3.5 space-y-2.5">
                  <div>
                    <div className="text-xs font-bold text-white truncate">
                      {shot.page_title || 'Halaman Internal'}
                    </div>
                    <div className="text-[11px] font-mono text-slate-400 truncate">
                      {shot.page_url}
                    </div>
                  </div>

                  {errors.length > 0 && (
                    <div className="rounded-lg bg-rose-500/10 border border-rose-500/30 p-2 text-[10px] font-mono text-rose-200 line-clamp-2">
                      {errors[0]}
                    </div>
                  )}

                  {/* Bug Chips v4 */}
                  {(metrics.brokenImagesCount > 0 ||
                    metrics.mixedContentCount > 0 ||
                    metrics.formsWithoutCsrf > 0 ||
                    metrics.uiBugCount > 0 ||
                    metrics.horizontalOverflowPx > 14 ||
                    metrics.isBlankScreen) && (
                    <div className="flex flex-wrap gap-1.5">
                      {metrics.uiBugCount > 0 && (
                        <span className="px-2 py-0.5 rounded text-[10px] bg-rose-500/20 text-rose-200 border border-rose-500/40 font-semibold">
                          Bug Teks UI
                        </span>
                      )}
                      {metrics.isBlankScreen && (
                        <span className="px-2 py-0.5 rounded text-[10px] bg-rose-500/20 text-rose-200 border border-rose-500/40 font-semibold">
                          Layar Kosong
                        </span>
                      )}
                      {metrics.horizontalOverflowPx > 14 && (
                        <span className="px-2 py-0.5 rounded text-[10px] bg-orange-500/15 text-orange-300 border border-orange-500/35">
                          Overflow +{metrics.horizontalOverflowPx}px
                        </span>
                      )}
                      {metrics.brokenImagesCount > 0 && (
                        <span className="px-2 py-0.5 rounded text-[10px] bg-amber-500/15 text-amber-300 border border-amber-500/30">
                          {metrics.brokenImagesCount} Img Rusak
                        </span>
                      )}
                      {metrics.mixedContentCount > 0 && (
                        <span className="px-2 py-0.5 rounded text-[10px] bg-rose-500/15 text-rose-300 border border-rose-500/30">
                          {metrics.mixedContentCount} Mixed Content
                        </span>
                      )}
                      {metrics.formsWithoutCsrf > 0 && (
                        <span className="px-2 py-0.5 rounded text-[10px] bg-orange-500/15 text-orange-300 border border-orange-500/30">
                          {metrics.formsWithoutCsrf} Form Tanpa CSRF
                        </span>
                      )}
                    </div>
                  )}

                  <div className="flex items-center justify-between pt-1 text-[11px] border-t border-slate-800/60">
                    {isBug ? (
                      <span className="text-rose-300 flex items-center gap-1 font-semibold">
                        <AlertTriangle className="h-3.5 w-3.5" />
                        {shot.console_errors_count > 0
                          ? `${shot.console_errors_count} Error Console/API`
                          : 'Bug Visual / DOM'}
                      </span>
                    ) : (
                      <span className="text-emerald-400 flex items-center gap-1">
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Fitur & Console Bersih
                      </span>
                    )}
                    <span className="text-slate-500">
                      {new Date(shot.captured_at).toLocaleTimeString('id-ID')}
                    </span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Pro Lightbox Modal v4 dengan Telemetri DOM, Sorotan Visual & Download Bukti PNG */}
      {selectedShot && (
        <div
          onClick={() => setSelectedShot(null)}
          className="fixed inset-0 z-50 bg-slate-950/90 backdrop-blur-md flex items-center justify-center p-4 sm:p-8"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="glass-panel w-full max-w-5xl max-h-[90vh] overflow-y-auto shadow-2xl"
          >
            <div className="px-5 py-3.5 border-b border-slate-800 flex items-center justify-between gap-3 sticky top-0 bg-slate-900/95 z-10">
              <div className="min-w-0">
                <div className="text-sm font-bold text-white truncate flex items-center gap-2">
                  <span>{selectedShot.page_title || 'Screenshot Halaman Internal'}</span>
                  {selectedShot.page_metrics?.viewportLabel && (
                    <span className="px-2 py-0.5 rounded-md text-[10px] font-mono bg-slate-800 text-cyan-300 border border-slate-700 inline-flex items-center gap-1">
                      {String(selectedShot.page_metrics.viewportLabel).includes('Mobile') ? (
                        <Smartphone className="h-3 w-3" />
                      ) : (
                        <Monitor className="h-3 w-3" />
                      )}
                      {selectedShot.page_metrics.viewportLabel}
                    </span>
                  )}
                </div>
                <a
                  href={selectedShot.page_url}
                  target="_blank"
                  rel="noreferrer"
                  className="text-xs font-mono text-cyan-400 hover:underline inline-flex items-center gap-1 truncate"
                >
                  {selectedShot.page_url} <ExternalLink className="h-3 w-3" />
                </a>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {selectedShot.image_url && (
                  <a
                    href={selectedShot.image_url}
                    download={`bugscout-shot-${selectedShot.id}.png`}
                    className="btn-secondary text-xs py-1.5 px-3"
                  >
                    <Download className="h-3.5 w-3.5 text-cyan-400" />
                    Simpan PNG
                  </a>
                )}
                <button
                  type="button"
                  onClick={() => setSelectedShot(null)}
                  className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div className="bg-slate-950 flex items-center justify-center p-3">
              {selectedShot.image_url ? (
                <img
                  src={selectedShot.image_url}
                  alt={selectedShot.page_title || selectedShot.page_url}
                  className="max-w-full rounded-lg border border-slate-800"
                />
              ) : (
                <div className="p-12 text-xs text-slate-400">Preview gambar tidak tersedia.</div>
              )}
            </div>

            {/* Telemetri DOM & Performa Halaman */}
            {selectedShot.page_metrics && (
              <div className="px-5 pt-4 grid grid-cols-2 sm:grid-cols-6 gap-2.5 text-center">
                <div className="rounded-xl bg-slate-950 border border-slate-800 p-2.5">
                  <div className="text-[10px] text-slate-400">Waktu Muat</div>
                  <div className="text-sm font-mono font-bold text-cyan-300">
                    {selectedShot.load_time_ms || 0} ms
                  </div>
                </div>
                <div className="rounded-xl bg-slate-950 border border-slate-800 p-2.5">
                  <div className="text-[10px] text-slate-400">DOM Nodes</div>
                  <div className="text-sm font-mono font-bold text-white">
                    {selectedShot.page_metrics.domNodes || 0}
                  </div>
                </div>
                <div className="rounded-xl bg-slate-950 border border-slate-800 p-2.5">
                  <div className="text-[10px] text-slate-400">Overflow</div>
                  <div className="text-sm font-mono font-bold text-orange-300">
                    +{selectedShot.page_metrics.horizontalOverflowPx || 0}px
                  </div>
                </div>
                <div className="rounded-xl bg-slate-950 border border-slate-800 p-2.5">
                  <div className="text-[10px] text-slate-400">Gambar Rusak</div>
                  <div className="text-sm font-mono font-bold text-amber-300">
                    {selectedShot.page_metrics.brokenImagesCount || 0}
                  </div>
                </div>
                <div className="rounded-xl bg-slate-950 border border-slate-800 p-2.5">
                  <div className="text-[10px] text-slate-400">Mixed Content</div>
                  <div className="text-sm font-mono font-bold text-rose-300">
                    {selectedShot.page_metrics.mixedContentCount || 0}
                  </div>
                </div>
                <div className="rounded-xl bg-slate-950 border border-slate-800 p-2.5">
                  <div className="text-[10px] text-slate-400">CDN Tanpa SRI</div>
                  <div className="text-sm font-mono font-bold text-indigo-300">
                    {selectedShot.page_metrics.externalScriptsNoSri || 0}
                  </div>
                </div>
              </div>
            )}

            {/* Daftar Lengkap Bug Visual, Console Error & API Error */}
            <div className="p-5 border-t border-slate-800 mt-4 space-y-3">
              {Array.isArray(selectedShot.page_metrics?.bugTags) &&
                selectedShot.page_metrics.bugTags.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="text-xs font-bold text-rose-300 flex items-center gap-2">
                      <Flame className="h-4 w-4 text-rose-400" />
                      Bug Visual / Layout / UI Terdeteksi
                    </div>
                    <div className="space-y-1.5">
                      {selectedShot.page_metrics.bugTags.map((tag, i) => (
                        <div
                          key={i}
                          className="rounded-xl bg-orange-500/10 border border-orange-500/30 px-3.5 py-2 text-xs font-mono text-orange-200"
                        >
                          {tag}
                        </div>
                      ))}
                    </div>
                  </div>
                )}

              <div className="text-xs font-bold text-white flex items-center gap-2">
                <ShieldAlert className="h-4 w-4 text-amber-400" />
                Detail Error Console & Resource Halaman Ini ({selectedShot.console_errors_count || 0})
              </div>
              {Array.isArray(selectedShot.console_errors) && selectedShot.console_errors.length > 0 ? (
                <div className="space-y-2">
                  {selectedShot.console_errors.map((errText, idx) => (
                    <div
                      key={idx}
                      className="rounded-xl bg-rose-500/10 border border-rose-500/30 px-3.5 py-2.5 text-xs font-mono text-rose-200 break-all"
                    >
                      {idx + 1}. {errText}
                    </div>
                  ))}
                </div>
              ) : selectedShot.console_errors_count > 0 ? (
                <div className="text-xs text-slate-400">
                  Error tercatat pada tab <strong>Temuan Keamanan</strong> (jalankan Scan Ulang
                  untuk menampilkan teks detail error langsung di panel ini).
                </div>
              ) : (
                <div className="text-xs text-emerald-300">
                  Tidak ada error JavaScript maupun resource 4xx/5xx pada halaman ini.
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
