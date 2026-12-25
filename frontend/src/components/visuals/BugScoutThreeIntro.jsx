import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';

/**
 * BugScoutWeb — 3D Three.js Cyber Intro Splash (~2.7 detik)
 * Memutar & menampilkan emblem resmi /assets/branding/bugscout-icon.svg dalam ruang 3D
 * lengkap dengan 3 cincin orbital neon, wireframe shield, dan partikel cyber,
 * lalu langsung melepas WebGL & masuk mulus ke halaman Login / Face ID!
 */
export default function BugScoutThreeIntro({ onFinish, durationMs = 2600 }) {
  const mountRef = useRef(null);
  const finishedRef = useRef(false);
  const [fadingOut, setFadingOut] = useState(false);
  const [progress, setProgress] = useState(0);

  function triggerFinish() {
    if (finishedRef.current) return;
    finishedRef.current = true;
    setFadingOut(true);
    setTimeout(() => {
      try {
        sessionStorage.setItem('bugscout_intro_seen', '1');
      } catch {
        // ignore storage error
      }
      onFinish?.();
    }, 360);
  }

  useEffect(() => {
    const startTs = performance.now();
    const progTimer = setInterval(() => {
      const pct = Math.min(100, Math.round(((performance.now() - startTs) / durationMs) * 100));
      setProgress(pct);
    }, 45);

    const endTimer = setTimeout(() => {
      triggerFinish();
    }, durationMs);

    const container = mountRef.current;
    if (!container) {
      return () => {
        clearInterval(progTimer);
        clearTimeout(endTimer);
      };
    }

    let renderer;
    let rafId = 0;
    const disposables = [];

    try {
      const width = container.clientWidth || window.innerWidth;
      const height = container.clientHeight || window.innerHeight;

      const scene = new THREE.Scene();
      const camera = new THREE.PerspectiveCamera(48, width / height, 0.1, 100);
      camera.position.set(0, 0, 7.6);

      renderer = new THREE.WebGLRenderer({
        alpha: true,
        antialias: true,
        powerPreference: 'high-performance',
      });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      renderer.setSize(width, height);
      container.replaceChildren();
      container.appendChild(renderer.domElement);

      const group = new THREE.Group();
      scene.add(group);

      // 1. Emblem 3D resmi /assets/branding/bugscout-icon.svg (background transparan)
      // Diraster tajam ke Canvas 512x512 agar menyatu alami di ruang 3D tanpa bingkai kotak & bebas warning WebGL!
      const emblemGeo = new THREE.PlaneGeometry(2.85, 2.85);
      const emblemCanvas = document.createElement('canvas');
      emblemCanvas.width = 512;
      emblemCanvas.height = 512;
      const emblemCtx = emblemCanvas.getContext('2d');
      const emblemTex = new THREE.CanvasTexture(emblemCanvas);
      emblemTex.colorSpace = THREE.SRGBColorSpace;
      emblemTex.anisotropy = 4;

      const svgImg = new Image();
      svgImg.crossOrigin = 'anonymous';
      svgImg.onload = () => {
        if (!emblemCtx) return;
        emblemCtx.clearRect(0, 0, 512, 512);
        // Tambahkan sedikit aura neon cyan halus di belakang perisai agar makin menyatu dengan cincin 3D
        emblemCtx.save();
        emblemCtx.shadowColor = 'rgba(34, 230, 255, 0.55)';
        emblemCtx.shadowBlur = 24;
        emblemCtx.drawImage(svgImg, 24, 24, 464, 464);
        emblemCtx.restore();
        emblemTex.needsUpdate = true;
      };
      svgImg.src = '/assets/branding/bugscout-icon.svg?v=transparent';

      const emblemMat = new THREE.MeshBasicMaterial({
        map: emblemTex,
        transparent: true,
        alphaTest: 0.01,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const emblemMesh = new THREE.Mesh(emblemGeo, emblemMat);
      emblemMesh.renderOrder = 10;
      emblemMesh.scale.set(0.25, 0.25, 0.25);
      group.add(emblemMesh);
      disposables.push(emblemGeo, emblemMat, emblemTex);

      // 2. Wireframe Cyber Shield (Icosahedron berputar di belakang emblem)
      const shieldGeo = new THREE.IcosahedronGeometry(2.15, 1);
      const shieldMat = new THREE.MeshBasicMaterial({
        color: 0x22e6ff,
        wireframe: true,
        transparent: true,
        opacity: 0.18,
      });
      const shieldMesh = new THREE.Mesh(shieldGeo, shieldMat);
      group.add(shieldMesh);
      disposables.push(shieldGeo, shieldMat);

      // 3. Tiga Cincin Orbital Neon (Cyan, Electric Blue, Bug Coral)
      const ringSpecs = [
        { radius: 2.35, tube: 0.022, color: 0x22e6ff, rot: [Math.PI * 0.36, 0.25, 0] },
        { radius: 2.75, tube: 0.018, color: 0x4f6bff, rot: [-Math.PI * 0.32, -0.4, 0.2] },
        { radius: 3.15, tube: 0.015, color: 0xff3d5e, rot: [Math.PI * 0.14, 0.6, -0.3] },
      ];
      const rings = ringSpecs.map((spec) => {
        const geo = new THREE.TorusGeometry(spec.radius, spec.tube, 12, 96);
        const mat = new THREE.MeshBasicMaterial({
          color: spec.color,
          transparent: true,
          opacity: 0.78,
        });
        const mesh = new THREE.Mesh(geo, mat);
        mesh.rotation.set(...spec.rot);
        group.add(mesh);
        disposables.push(geo, mat);
        return mesh;
      });

      // 4. Partikel Bintang / Node Keamanan 3D (240 titik warna cyan/biru/coral)
      const particleCount = 240;
      const positions = new Float32Array(particleCount * 3);
      const colors = new Float32Array(particleCount * 3);
      const cPalette = [
        new THREE.Color(0x22e6ff),
        new THREE.Color(0x4f6bff),
        new THREE.Color(0x34d399),
        new THREE.Color(0xff5a6e),
      ];

      for (let i = 0; i < particleCount; i += 1) {
        const r = 2.8 + Math.random() * 5.2;
        const theta = Math.random() * Math.PI * 2;
        const phi = Math.acos(2 * Math.random() - 1);
        positions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
        positions[i * 3 + 1] = r * Math.sin(phi) * Math.sin(theta);
        positions[i * 3 + 2] = r * Math.cos(phi);

        const col = cPalette[i % cPalette.length];
        colors[i * 3] = col.r;
        colors[i * 3 + 1] = col.g;
        colors[i * 3 + 2] = col.b;
      }

      const partGeo = new THREE.BufferGeometry();
      partGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      partGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
      const partMat = new THREE.PointsMaterial({
        size: 0.065,
        vertexColors: true,
        transparent: true,
        opacity: 0.85,
      });
      const particles = new THREE.Points(partGeo, partMat);
      scene.add(particles);
      disposables.push(partGeo, partMat);

      const handleResize = () => {
        if (!container || !renderer) return;
        const w = container.clientWidth || window.innerWidth;
        const h = container.clientHeight || window.innerHeight;
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h);
      };
      window.addEventListener('resize', handleResize);

      const animate = () => {
        rafId = requestAnimationFrame(animate);
        const elapsed = (performance.now() - startTs) / 1000;
        const t = Math.min(1, elapsed / 0.85);
        // Smooth easeOutBack untuk emblem 3D masuk & berputar 360 derajat
        const easeOut = 1 - Math.pow(1 - t, 3);
        const s = 0.25 + easeOut * 0.78;
        emblemMesh.scale.set(s, s, s);
        emblemMesh.rotation.y = (1 - easeOut) * Math.PI * 2 + Math.sin(elapsed * 2.4) * 0.16;
        emblemMesh.rotation.x = Math.cos(elapsed * 2.0) * 0.08;

        // Kamera zoom-in halus
        camera.position.z = 7.6 - Math.min(1, elapsed / 2.2) * 1.45;

        // Rotasi orbital rings & shield
        shieldMesh.rotation.y += 0.012;
        shieldMesh.rotation.x += 0.007;
        rings[0].rotation.z += 0.028;
        rings[1].rotation.z -= 0.022;
        rings[1].rotation.x += 0.012;
        rings[2].rotation.y += 0.024;
        particles.rotation.y -= 0.008;
        particles.rotation.x += 0.003;

        renderer.render(scene, camera);
      };
      animate();

      return () => {
        clearInterval(progTimer);
        clearTimeout(endTimer);
        window.removeEventListener('resize', handleResize);
        cancelAnimationFrame(rafId);
        disposables.forEach((d) => d?.dispose?.());
        if (renderer) {
          renderer.dispose();
          renderer.forceContextLoss?.();
        }
      };
    } catch {
      return () => {
        clearInterval(progTimer);
        clearTimeout(endTimer);
      };
    }
  }, [durationMs]);

  return (
    <div
      className={`fixed inset-0 z-50 bg-[#050a16] flex flex-col items-center justify-center overflow-hidden transition-all duration-300 ${
        fadingOut ? 'opacity-0 scale-105 pointer-events-none' : 'opacity-100 scale-100'
      }`}
    >
      {/* Ambient Radial Glow */}
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          background:
            'radial-gradient(circle at 50% 45%, rgba(34,230,255,0.16), transparent 52%), radial-gradient(circle at 50% 55%, rgba(79,107,255,0.14), transparent 62%)',
        }}
      />

      {/* Three.js 3D Fullscreen Canvas */}
      <div ref={mountRef} className="absolute inset-0 w-full h-full" />

      {/* Skip Button (Pojok Kanan Atas) */}
      <button
        type="button"
        onClick={triggerFinish}
        className="absolute top-5 right-5 z-20 px-3.5 py-1.5 rounded-full text-xs font-semibold text-slate-300 hover:text-white bg-slate-900/75 border border-slate-700/80 hover:border-cyan-400/60 backdrop-blur-md transition"
      >
        Lewati →
      </button>

      {/* Bottom Brand Telemetry & Progress Bar */}
      <div className="relative z-10 mt-auto mb-10 sm:mb-14 flex flex-col items-center gap-3 px-6 text-center pointer-events-none">
        <div className="text-xl sm:text-2xl font-black tracking-wider bg-gradient-to-r from-cyan-300 via-sky-200 to-emerald-300 bg-clip-text text-transparent">
          BUGSCOUTWEB
        </div>
        <div className="text-[11px] font-mono uppercase tracking-[0.22em] text-cyan-300/80">
          Web Vulnerability Scanner &amp; AI Security Console
        </div>
        <div className="w-56 sm:w-64 h-1.5 rounded-full bg-slate-900/90 border border-cyan-500/30 overflow-hidden mt-1">
          <div
            className="h-full rounded-full bg-gradient-to-r from-cyan-400 via-indigo-400 to-emerald-400 transition-all duration-100"
            style={{ width: `${progress}%` }}
          />
        </div>
      </div>
    </div>
  );
}
