import React, { useEffect, useRef, useState } from 'react';
import * as faceapi from '@vladmandic/face-api';
import {
  Camera,
  Loader2,
  ScanFace,
  CheckCircle2,
  AlertTriangle,
  RefreshCw,
  Sparkles,
} from 'lucide-react';

let modelsLoadedPromise = null;

function ensureModelsLoaded() {
  if (!modelsLoadedPromise) {
    modelsLoadedPromise = Promise.all([
      faceapi.nets.tinyFaceDetector.loadFromUri('/models'),
      faceapi.nets.faceLandmark68TinyNet.loadFromUri('/models'),
      faceapi.nets.faceRecognitionNet.loadFromUri('/models'),
    ]);
  }
  return modelsLoadedPromise;
}

// Segmentasi 68 titik wajah untuk menggambar mesh biometrik futuristik
const LANDMARK_PATHS = [
  { range: [0, 16], closed: false }, // Rahang
  { range: [17, 21], closed: false }, // Alis kiri
  { range: [22, 26], closed: false }, // Alis kanan
  { range: [27, 30], closed: false }, // Batang hidung
  { range: [31, 35], closed: false }, // Bawah hidung
  { range: [36, 41], closed: true }, // Mata kiri
  { range: [42, 47], closed: true }, // Mata kanan
  { range: [48, 59], closed: true }, // Bibir luar
  { range: [60, 67], closed: true }, // Bibir dalam
];

function drawFaceBiometricOverlay(canvas, video, detection, landmarks, tone = 'cyan') {
  if (!canvas || !video) return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const rect = canvas.getBoundingClientRect();
  const cw = Math.max(1, Math.round(rect.width || 480));
  const ch = Math.max(1, Math.round(rect.height || 360));
  if (canvas.width !== cw || canvas.height !== ch) {
    canvas.width = cw;
    canvas.height = ch;
  }

  ctx.clearRect(0, 0, cw, ch);
  if (!detection || !landmarks) return;

  const vw = video.videoWidth || 480;
  const vh = video.videoHeight || 360;
  const scale = Math.max(cw / vw, ch / vh);
  const offsetX = (cw - vw * scale) / 2;
  const offsetY = (ch - vh * scale) / 2;

  const mapPt = (pt) => ({
    x: pt.x * scale + offsetX,
    y: pt.y * scale + offsetY,
  });

  const palette =
    tone === 'emerald'
      ? { stroke: 'rgba(52, 211, 153, 0.85)', dot: '#6ee7b7', box: '#34d399' }
      : tone === 'rose'
      ? { stroke: 'rgba(251, 113, 133, 0.85)', dot: '#fda4af', box: '#fb7185' }
      : { stroke: 'rgba(34, 211, 238, 0.78)', dot: '#67e8f9', box: '#22d3ee' };

  // 1. Kotak sudut target (Corner Brackets) di sekitar wajah
  const box = detection.box;
  const bx = box.x * scale + offsetX;
  const by = box.y * scale + offsetY;
  const bw = box.width * scale;
  const bh = box.height * scale;
  const corner = Math.min(22, Math.max(12, bw * 0.14));

  ctx.strokeStyle = palette.box;
  ctx.lineWidth = 2.5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  // Kiri atas
  ctx.moveTo(bx, by + corner);
  ctx.lineTo(bx, by);
  ctx.lineTo(bx + corner, by);
  // Kanan atas
  ctx.moveTo(bx + bw - corner, by);
  ctx.lineTo(bx + bw, by);
  ctx.lineTo(bx + bw, by + corner);
  // Kiri bawah
  ctx.moveTo(bx, by + bh - corner);
  ctx.lineTo(bx, by + bh);
  ctx.lineTo(bx + corner, by + bh);
  // Kanan bawah
  ctx.moveTo(bx + bw - corner, by + bh);
  ctx.lineTo(bx + bw, by + bh);
  ctx.lineTo(bx + bw, by + bh - corner);
  ctx.stroke();

  // 2. Garis mesh 68 titik wajah
  const pts = landmarks.positions.map(mapPt);
  ctx.strokeStyle = palette.stroke;
  ctx.lineWidth = 1.25;

  for (const seg of LANDMARK_PATHS) {
    ctx.beginPath();
    for (let i = seg.range[0]; i <= seg.range[1]; i += 1) {
      const p = pts[i];
      if (!p) continue;
      if (i === seg.range[0]) ctx.moveTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    }
    if (seg.closed) ctx.closePath();
    ctx.stroke();
  }

  // 3. 68 Titik Biometrik menyala
  ctx.fillStyle = palette.dot;
  for (const p of pts) {
    ctx.beginPath();
    ctx.arc(p.x, p.y, 2, 0, Math.PI * 2);
    ctx.fill();
  }
}

/**
 * Komponen Biometrik Kamera Wajah v4.2 — Ringan di HP, Live 68-Titik Mesh, & Auto-Verify!
 * - mode="verify": otomatis mendeteksi 68 titik wajah & langsung memverifikasi tanpa klik tombol!
 * - mode="enroll": menampilkan 68 titik wajah secara live + merata-ratakan 3 sampel wajah saat daftar.
 */
export default function FaceScanner({
  mode = 'verify',
  autoVerify = true,
  disabled = false,
  busy = false,
  actionLabel,
  onCaptureDescriptor,
}) {
  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const streamRef = useRef(null);
  const onCaptureRef = useRef(onCaptureDescriptor);
  const verifyingRef = useRef(false);
  const stableFramesRef = useRef(0);
  const cooldownUntilRef = useRef(0);
  const matchedRef = useRef(false);

  const [status, setStatus] = useState('loading'); // loading | ready | error
  const [cameraError, setCameraError] = useState('');
  const [faceDetected, setFaceDetected] = useState(false);
  const [pointsCount, setPointsCount] = useState(0);
  const [capturing, setCapturing] = useState(false);
  const [verifyTone, setVerifyTone] = useState('cyan'); // cyan | emerald | rose
  const [cooldownSec, setCooldownSec] = useState(0);
  const [hint, setHint] = useState('Memuat model AI 68 titik wajah...');

  useEffect(() => {
    onCaptureRef.current = onCaptureDescriptor;
  }, [onCaptureDescriptor]);

  async function initCameraAndModels() {
    setStatus('loading');
    setCameraError('');
    setHint('Memuat model AI pengenal wajah...');
    matchedRef.current = false;
    verifyingRef.current = false;
    stableFramesRef.current = 0;

    try {
      await ensureModelsLoaded();
      setHint('Menyalakan kamera ringan...');

      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error('Browser Anda tidak mendukung akses kamera.');
      }

      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: 'user',
          width: { ideal: 480 },
          height: { ideal: 360 },
          frameRate: { ideal: 24, max: 30 },
        },
        audio: false,
      });

      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      setStatus('ready');
      setHint(
        mode === 'verify' && autoVerify
          ? 'Hadapkan wajah ke kamera — verifikasi otomatis aktif'
          : 'Arahkan wajah ke bingkai hingga 68 titik terkunci'
      );
    } catch (err) {
      setStatus('error');
      setCameraError(
        err?.name === 'NotAllowedError'
          ? 'Izin kamera ditolak browser. Izinkan akses kamera di address bar lalu klik Coba Lagi.'
          : err?.name === 'NotFoundError'
          ? 'Kamera tidak ditemukan pada perangkat ini.'
          : err.message || 'Gagal membuka kamera.'
      );
    }
  }

  useEffect(() => {
    initCameraAndModels();
    return () => {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }
    };
  }, []);

  // Countdown tampilan jeda setelah wajah tidak cocok
  useEffect(() => {
    if (cooldownSec <= 0) return undefined;
    const t = setTimeout(() => {
      const rem = Math.max(0, Math.ceil((cooldownUntilRef.current - Date.now()) / 1000));
      setCooldownSec(rem);
      if (rem === 0) {
        setVerifyTone('cyan');
      }
    }, 350);
    return () => clearTimeout(t);
  }, [cooldownSec]);

  // Loop Live 68-Titik Landmark Mesh + Auto-Verify Otomatis (ringan 280ms/frame!)
  useEffect(() => {
    if (status !== 'ready' || disabled) return undefined;
    let active = true;
    const fastOpts = new faceapi.TinyFaceDetectorOptions({
      inputSize: 192,
      scoreThreshold: 0.45,
    });

    const loop = async () => {
      while (active) {
        const video = videoRef.current;
        const canvas = canvasRef.current;

        if (!video || video.readyState < 2 || matchedRef.current) {
          await new Promise((r) => setTimeout(r, 250));
          continue;
        }

        try {
          const detWithLandmarks = await faceapi
            .detectSingleFace(video, fastOpts)
            .withFaceLandmarks(true);

          if (!active) break;

          if (detWithLandmarks?.detection && detWithLandmarks?.landmarks) {
            const now = Date.now();
            const inCooldown = now < cooldownUntilRef.current;
            const currentTone = matchedRef.current
              ? 'emerald'
              : inCooldown
              ? 'rose'
              : verifyingRef.current
              ? 'emerald'
              : 'cyan';

            setFaceDetected(true);
            setPointsCount(detWithLandmarks.landmarks.positions.length || 68);
            drawFaceBiometricOverlay(
              canvas,
              video,
              detWithLandmarks.detection,
              detWithLandmarks.landmarks,
              currentTone
            );

            // AUTO-VERIFY HANDS-FREE (tanpa tekan tombol!) pada mode="verify"
            if (
              mode === 'verify' &&
              autoVerify &&
              !verifyingRef.current &&
              !inCooldown &&
              !disabled
            ) {
              stableFramesRef.current += 1;
              if (stableFramesRef.current >= 2) {
                verifyingRef.current = true;
                stableFramesRef.current = 0;
                setCapturing(true);
                setVerifyTone('emerald');
                setHint('68 titik terkunci — memverifikasi otomatis...');

                try {
                  const full = await faceapi
                    .detectSingleFace(video, fastOpts)
                    .withFaceLandmarks(true)
                    .withFaceDescriptor();

                  if (full?.descriptor && active) {
                    const ok = await onCaptureRef.current(Array.from(full.descriptor));
                    if (ok) {
                      matchedRef.current = true;
                      setVerifyTone('emerald');
                      setHint('Wajah cocok! Membuka Beranda...');
                      drawFaceBiometricOverlay(
                        canvas,
                        video,
                        full.detection,
                        full.landmarks,
                        'emerald'
                      );
                      break;
                    } else {
                      // Tidak cocok -> beri jeda 3 detik agar user bisa posisikan ulang
                      setVerifyTone('rose');
                      cooldownUntilRef.current = Date.now() + 3000;
                      setCooldownSec(3);
                      drawFaceBiometricOverlay(
                        canvas,
                        video,
                        full.detection,
                        full.landmarks,
                        'rose'
                      );
                    }
                  }
                } finally {
                  verifyingRef.current = false;
                  if (active && !matchedRef.current) {
                    setCapturing(false);
                  }
                }
              }
            }
          } else {
            stableFramesRef.current = 0;
            setFaceDetected(false);
            setPointsCount(0);
            drawFaceBiometricOverlay(canvas, video, null, null, 'cyan');
          }
        } catch {
          // abaikan frame glitch sementara
        }

        await new Promise((r) => setTimeout(r, 260));
      }
    };

    loop();
    return () => {
      active = false;
    };
  }, [status, disabled, mode, autoVerify]);

  async function extractSingleDescriptor() {
    const detectorOpts = new faceapi.TinyFaceDetectorOptions({
      inputSize: 224,
      scoreThreshold: 0.45,
    });
    const result = await faceapi
      .detectSingleFace(videoRef.current, detectorOpts)
      .withFaceLandmarks(true)
      .withFaceDescriptor();

    if (!result?.descriptor) return null;
    return Array.from(result.descriptor);
  }

  async function handleManualScanClick() {
    if (status !== 'ready' || disabled || busy || capturing || verifyingRef.current) return;
    verifyingRef.current = true;
    setCapturing(true);
    setCameraError('');
    cooldownUntilRef.current = 0;
    setCooldownSec(0);

    try {
      if (mode === 'enroll') {
        setHint('Merekam 3 sampel 68-titik wajah...');
        const samples = [];
        for (let i = 0; i < 3; i += 1) {
          const desc = await extractSingleDescriptor();
          if (desc) samples.push(desc);
          if (i < 2) await new Promise((r) => setTimeout(r, 220));
        }

        if (!samples.length) {
          setCameraError(
            'Wajah tidak terdeteksi jelas. Pastikan pencahayaan cukup dan wajah menghadap kamera.'
          );
          return;
        }

        const avg = new Array(128).fill(0);
        for (const s of samples) {
          for (let j = 0; j < 128; j += 1) avg[j] += s[j] / samples.length;
        }
        await onCaptureRef.current(avg);
      } else {
        setHint('Memindai 68 titik wajah...');
        const desc = await extractSingleDescriptor();
        if (!desc) {
          setCameraError('Wajah belum terlihat di kamera. Hadapkan wajah ke tengah layar.');
          return;
        }
        const ok = await onCaptureRef.current(desc);
        if (ok) {
          matchedRef.current = true;
          setVerifyTone('emerald');
        } else {
          setVerifyTone('rose');
          cooldownUntilRef.current = Date.now() + 3000;
          setCooldownSec(3);
        }
      }
    } finally {
      verifyingRef.current = false;
      if (!matchedRef.current) {
        setCapturing(false);
        setHint('Hadapkan wajah ke kamera — verifikasi otomatis aktif');
      }
    }
  }

  const ringClass =
    verifyTone === 'rose'
      ? 'border-rose-400 shadow-[0_0_24px_rgba(251,113,133,0.45)]'
      : faceDetected
      ? 'border-emerald-400 shadow-[0_0_24px_rgba(52,211,153,0.4)]'
      : 'border-cyan-400/50 border-dashed';

  return (
    <div className="space-y-3.5">
      {/* Frame Kamera Biometrik + Canvas 68 Titik Wajah */}
      <div className="relative aspect-[4/3] w-full rounded-2xl overflow-hidden bg-slate-950 border border-slate-800 shadow-inner">
        <video
          ref={videoRef}
          muted
          playsInline
          className={`w-full h-full object-cover -scale-x-100 ${
            status === 'ready' ? 'opacity-100' : 'opacity-0'
          }`}
        />

        {/* Canvas Overlay 68 Titik & Garis Mesh Biometrik (mirrored selaras video) */}
        <canvas
          ref={canvasRef}
          className={`absolute inset-0 w-full h-full pointer-events-none -scale-x-100 ${
            status === 'ready' ? 'opacity-100' : 'opacity-0'
          }`}
        />

        {/* Overlay Status Atas & Bawah */}
        {status === 'ready' && (
          <div className="absolute inset-0 pointer-events-none flex flex-col items-center justify-between p-3">
            {/* Top Live Telemetry Pill */}
            <div className="flex items-center justify-between w-full gap-2">
              <span className="px-2.5 py-1 rounded-full text-[10px] font-mono font-bold bg-slate-950/80 border border-cyan-500/35 text-cyan-200 backdrop-blur-sm inline-flex items-center gap-1.5">
                <Sparkles className="h-3 w-3 text-cyan-400" />
                {mode === 'verify' && autoVerify ? 'AUTO-SCAN AKTIF' : 'MODE DAFTAR WAJAH'}
              </span>
              {pointsCount > 0 && (
                <span className="px-2.5 py-1 rounded-full text-[10px] font-mono font-bold bg-emerald-500/20 border border-emerald-400/50 text-emerald-200 backdrop-blur-sm">
                  {pointsCount} Titik Terkunci
                </span>
              )}
            </div>

            {/* Bingkai Oval Tipis Penuntun */}
            <div className={`w-40 h-52 sm:w-44 sm:h-56 rounded-[999px] border-2 transition-colors duration-200 ${ringClass}`} />

            {/* Bottom Status Badge */}
            <div
              className={`px-3 py-1 rounded-full text-[11px] font-semibold backdrop-blur-md border flex items-center gap-1.5 ${
                verifyTone === 'rose' && cooldownSec > 0
                  ? 'bg-rose-500/25 border-rose-400/60 text-rose-100'
                  : capturing || busy
                  ? 'bg-cyan-500/25 border-cyan-400/60 text-cyan-100'
                  : faceDetected
                  ? 'bg-emerald-500/25 border-emerald-400/60 text-emerald-100'
                  : 'bg-slate-950/80 border-slate-700 text-slate-300'
              }`}
            >
              {capturing || busy ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-cyan-300" />
                  {mode === 'enroll' ? 'Menyimpan 68 titik wajah...' : 'Mencocokkan wajah otomatis...'}
                </>
              ) : verifyTone === 'rose' && cooldownSec > 0 ? (
                <>
                  <AlertTriangle className="h-3.5 w-3.5 text-rose-300" />
                  Wajah tidak cocok — scan ulang otomatis dalam {cooldownSec} dtk
                </>
              ) : faceDetected ? (
                <>
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-300" />
                  {mode === 'verify' && autoVerify
                    ? '68 Titik Terbaca — Memverifikasi...'
                    : '68 Titik Terkunci — Siap Didaftarkan'}
                </>
              ) : (
                <>
                  <Camera className="h-3.5 w-3.5 text-cyan-400" />
                  {hint}
                </>
              )}
            </div>
          </div>
        )}

        {/* Loading Overlay */}
        {status === 'loading' && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 p-6 text-center">
            <Loader2 className="h-8 w-8 text-cyan-400 animate-spin" />
            <div className="text-xs text-slate-300">{hint}</div>
          </div>
        )}

        {/* Error Overlay */}
        {status === 'error' && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 p-6 text-center bg-slate-950/95">
            <AlertTriangle className="h-8 w-8 text-amber-400" />
            <div className="text-xs text-rose-300 max-w-xs leading-relaxed">{cameraError}</div>
            <button
              type="button"
              onClick={initCameraAndModels}
              className="btn-secondary text-xs py-1.5 px-3"
            >
              <RefreshCw className="h-3.5 w-3.5" /> Coba Nyalakan Kamera Lagi
            </button>
          </div>
        )}
      </div>

      {status === 'ready' && cameraError && (
        <div className="rounded-xl bg-amber-500/15 border border-amber-500/40 px-3.5 py-2.5 text-xs text-amber-200">
          {cameraError}
        </div>
      )}

      {/* Pada mode enroll tampilkan tombol utama; pada mode auto-verify cukup info + tombol cadangan ringan */}
      {mode === 'enroll' || !autoVerify ? (
        <button
          type="button"
          onClick={handleManualScanClick}
          disabled={status !== 'ready' || disabled || busy || capturing}
          className="btn-primary w-full py-3 text-sm"
        >
          {capturing || busy ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              Mendaftarkan Wajah...
            </>
          ) : (
            <>
              <ScanFace className="h-4 w-4" />
              {actionLabel || 'Daftarkan Wajah Admin'}
            </>
          )}
        </button>
      ) : (
        <div className="flex items-center justify-between gap-2 text-[11px] text-slate-400 px-1">
          <span>Tanpa tekan tombol — otomatis masuk jika wajah cocok</span>
          <button
            type="button"
            onClick={handleManualScanClick}
            disabled={status !== 'ready' || disabled || busy || capturing}
            className="text-cyan-400 hover:text-cyan-300 font-semibold inline-flex items-center gap-1 shrink-0 disabled:opacity-40"
          >
            <RefreshCw className="h-3 w-3" /> Pindai Manual
          </button>
        </div>
      )}
    </div>
  );
}
