import React, { useEffect, useRef, useState } from 'react';
import * as faceapi from '@vladmandic/face-api';
import { Camera, Loader2, ScanFace, CheckCircle2, AlertTriangle, RefreshCw } from 'lucide-react';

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

/**
 * Komponen Biometrik Kamera Wajah (Real 128-dimensi face descriptor)
 * - mode="verify": menangkap 1 frame wajah untuk verifikasi login di server
 * - mode="enroll": menangkap & merata-ratakan 3 sample wajah agar akurasi lebih tinggi
 */
export default function FaceScanner({
  mode = 'verify',
  disabled = false,
  busy = false,
  actionLabel,
  onCaptureDescriptor,
}) {
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const [status, setStatus] = useState('loading'); // loading | ready | error
  const [cameraError, setCameraError] = useState('');
  const [faceDetected, setFaceDetected] = useState(false);
  const [capturing, setCapturing] = useState(false);
  const [hint, setHint] = useState('Memuat model AI pengenal wajah...');

  async function initCameraAndModels() {
    setStatus('loading');
    setCameraError('');
    setHint('Memuat model AI pengenal wajah...');

    try {
      await ensureModelsLoaded();
      setHint('Menyalakan kamera...');

      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error('Browser Anda tidak mendukung akses kamera webcam.');
      }

      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } },
        audio: false,
      });

      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      setStatus('ready');
      setHint('Arahkan wajah Anda tepat di dalam bingkai oval');
    } catch (err) {
      setStatus('error');
      setCameraError(
        err?.name === 'NotAllowedError'
          ? 'Izin kamera ditolak browser. Izinkan akses kamera di address bar browser lalu klik Coba Lagi.'
          : err?.name === 'NotFoundError'
          ? 'Kamera webcam tidak ditemukan pada perangkat ini.'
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

  // Deteksi wajah ringan tiap 500ms agar user tahu wajahnya sudah terbaca jelas
  useEffect(() => {
    if (status !== 'ready' || disabled) return;
    let active = true;
    const detectorOpts = new faceapi.TinyFaceDetectorOptions({
      inputSize: 224,
      scoreThreshold: 0.45,
    });

    const interval = setInterval(async () => {
      if (!active || !videoRef.current || videoRef.current.readyState < 2 || capturing) return;
      try {
        const det = await faceapi.detectSingleFace(videoRef.current, detectorOpts);
        if (active) setFaceDetected(Boolean(det));
      } catch {
        // ignore transient frame error
      }
    }, 550);

    return () => {
      active = false;
      clearInterval(interval);
    };
  }, [status, disabled, capturing]);

  async function extractSingleDescriptor() {
    const detectorOpts = new faceapi.TinyFaceDetectorOptions({
      inputSize: 320,
      scoreThreshold: 0.45,
    });
    const result = await faceapi
      .detectSingleFace(videoRef.current, detectorOpts)
      .withFaceLandmarks(true)
      .withFaceDescriptor();

    if (!result?.descriptor) return null;
    return Array.from(result.descriptor);
  }

  async function handleScanClick() {
    if (status !== 'ready' || disabled || busy || capturing) return;
    setCapturing(true);
    setCameraError('');

    try {
      if (mode === 'enroll') {
        setHint('Mengambil 3 sampel wajah untuk akurasi optimal...');
        const samples = [];
        for (let i = 0; i < 3; i += 1) {
          const desc = await extractSingleDescriptor();
          if (desc) samples.push(desc);
          if (i < 2) await new Promise((r) => setTimeout(r, 250));
        }

        if (!samples.length) {
          setCameraError(
            'Wajah tidak terdeteksi dengan jelas. Pastikan pencahayaan cukup dan wajah menghadap kamera.'
          );
          setHint('Arahkan wajah Anda tepat di dalam bingkai oval');
          return;
        }

        // Rata-ratakan vektor 128-dimensi
        const avg = new Array(128).fill(0);
        for (const s of samples) {
          for (let j = 0; j < 128; j += 1) avg[j] += s[j] / samples.length;
        }
        await onCaptureDescriptor(avg);
      } else {
        setHint('Memindai biometrik wajah...');
        const desc = await extractSingleDescriptor();
        if (!desc) {
          setCameraError(
            'Wajah tidak terdeteksi di kamera. Pastikan wajah terlihat jelas tanpa terpotong.'
          );
          setHint('Arahkan wajah Anda tepat di dalam bingkai oval');
          return;
        }
        await onCaptureDescriptor(desc);
      }
    } finally {
      setCapturing(false);
      setHint('Arahkan wajah Anda tepat di dalam bingkai oval');
    }
  }

  return (
    <div className="space-y-4">
      {/* Frame Kamera Biometrik */}
      <div className="relative aspect-[4/3] w-full rounded-2xl overflow-hidden bg-slate-950 border border-slate-800 shadow-inner">
        <video
          ref={videoRef}
          muted
          playsInline
          className={`w-full h-full object-cover -scale-x-100 ${
            status === 'ready' ? 'opacity-100' : 'opacity-0'
          }`}
        />

        {/* Overlay Oval Biometrik + Status */}
        {status === 'ready' && (
          <div className="absolute inset-0 pointer-events-none flex flex-col items-center justify-center">
            <div
              className={`w-44 h-56 sm:w-48 sm:h-60 rounded-[999px] border-2 transition-all duration-300 ${
                faceDetected
                  ? 'border-emerald-400 shadow-[0_0_30px_rgba(52,211,153,0.45)]'
                  : 'border-cyan-400/60 border-dashed'
              }`}
            />
            <div
              className={`absolute bottom-3 px-3 py-1 rounded-full text-[11px] font-semibold backdrop-blur-md border flex items-center gap-1.5 ${
                faceDetected
                  ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-200'
                  : 'bg-slate-950/75 border-slate-700 text-slate-300'
              }`}
            >
              {faceDetected ? (
                <>
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                  Wajah Terdeteksi — Siap Dipindai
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

      <button
        type="button"
        onClick={handleScanClick}
        disabled={status !== 'ready' || disabled || busy || capturing}
        className="btn-primary w-full py-3 text-sm"
      >
        {capturing || busy ? (
          <>
            <Loader2 className="h-4 w-4 animate-spin" />
            {mode === 'enroll' ? 'Mendaftarkan Wajah...' : 'Memverifikasi Wajah...'}
          </>
        ) : (
          <>
            <ScanFace className="h-4 w-4" />
            {actionLabel ||
              (mode === 'enroll' ? 'Daftarkan Wajah Admin' : 'Scan & Verifikasi Wajah')}
          </>
        )}
      </button>
    </div>
  );
}
