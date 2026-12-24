import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';

/**
 * Interactive Three.js 3D Cyber Security Globe & Particle Shield
 * Ringan, responsif terhadap ukuran container & gerakan mouse, serta aman dari memory leak.
 */
export default function CyberGlobeCanvas({ className = '', variant = 'hero' }) {
  const mountRef = useRef(null);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    let renderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
    } catch {
      return; // WebGL fallback aman jika perangkat tidak mendukung WebGL
    }

    const width = container.clientWidth || 420;
    const height = container.clientHeight || 320;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(45, width / height, 0.1, 100);
    camera.position.z = variant === 'banner' ? 4.6 : 5.4;

    const group = new THREE.Group();
    scene.add(group);

    // 1. Geodesic Wireframe Core (Cyber Shield Sphere)
    const sphereGeo = new THREE.IcosahedronGeometry(1.65, 2);
    const wireGeo = new THREE.WireframeGeometry(sphereGeo);
    const wireMat = new THREE.LineBasicMaterial({
      color: 0x22d3ee,
      transparent: true,
      opacity: variant === 'banner' ? 0.28 : 0.42,
    });
    const wireSphere = new THREE.LineSegments(wireGeo, wireMat);
    group.add(wireSphere);

    // 2. Inner glowing core
    const innerGeo = new THREE.IcosahedronGeometry(1.05, 1);
    const innerMat = new THREE.MeshBasicMaterial({
      color: 0x10b981,
      wireframe: true,
      transparent: true,
      opacity: 0.25,
    });
    const innerSphere = new THREE.Mesh(innerGeo, innerMat);
    group.add(innerSphere);

    // 3. Orbiting Security Rings
    const ringGeo1 = new THREE.TorusGeometry(2.25, 0.012, 16, 100);
    const ringMat1 = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.45,
    });
    const ring1 = new THREE.Mesh(ringGeo1, ringMat1);
    ring1.rotation.x = Math.PI / 2.6;
    ring1.rotation.y = 0.35;
    group.add(ring1);

    const ringGeo2 = new THREE.TorusGeometry(2.6, 0.01, 16, 100);
    const ringMat2 = new THREE.MeshBasicMaterial({
      color: 0x34d399,
      transparent: true,
      opacity: 0.3,
    });
    const ring2 = new THREE.Mesh(ringGeo2, ringMat2);
    ring2.rotation.x = -Math.PI / 3;
    ring2.rotation.z = 0.5;
    group.add(ring2);

    // 4. Floating Cyber Nodes (Particles)
    const particleCount = variant === 'banner' ? 140 : 220;
    const positions = new Float32Array(particleCount * 3);
    const colors = new Float32Array(particleCount * 3);
    const cyan = new THREE.Color(0x22d3ee);
    const emerald = new THREE.Color(0x34d399);

    for (let i = 0; i < particleCount; i += 1) {
      const r = 1.9 + Math.random() * 2.2;
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      positions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      positions[i * 3 + 1] = r * Math.sin(phi) * Math.sin(theta);
      positions[i * 3 + 2] = r * Math.cos(phi);

      const c = Math.random() > 0.45 ? cyan : emerald;
      colors[i * 3] = c.r;
      colors[i * 3 + 1] = c.g;
      colors[i * 3 + 2] = c.b;
    }

    const particlesGeo = new THREE.BufferGeometry();
    particlesGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    particlesGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

    const particlesMat = new THREE.PointsMaterial({
      size: 0.055,
      vertexColors: true,
      transparent: true,
      opacity: 0.85,
    });
    const particles = new THREE.Points(particlesGeo, particlesMat);
    group.add(particles);

    // Mouse parallax
    let targetRotX = 0;
    let targetRotY = 0;
    function onPointerMove(e) {
      const rect = container.getBoundingClientRect();
      const nx = ((e.clientX - rect.left) / Math.max(1, rect.width) - 0.5) * 2;
      const ny = ((e.clientY - rect.top) / Math.max(1, rect.height) - 0.5) * 2;
      targetRotY = nx * 0.45;
      targetRotX = ny * 0.3;
    }
    window.addEventListener('pointermove', onPointerMove, { passive: true });

    // ResizeObserver
    const resizeObserver = new ResizeObserver(() => {
      const w = container.clientWidth || 300;
      const h = container.clientHeight || 220;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    });
    resizeObserver.observe(container);

    let frameId = 0;
    const clock = new THREE.Clock();

    function animate() {
      frameId = requestAnimationFrame(animate);
      const t = clock.getElapsedTime();

      wireSphere.rotation.y = t * 0.16;
      wireSphere.rotation.x = t * 0.07;
      innerSphere.rotation.y = -t * 0.24;
      innerSphere.rotation.z = t * 0.11;
      ring1.rotation.z = t * 0.22;
      ring2.rotation.z = -t * 0.18;
      particles.rotation.y = t * 0.06;

      group.rotation.y += (targetRotY - group.rotation.y) * 0.04;
      group.rotation.x += (targetRotX - group.rotation.x) * 0.04;

      renderer.render(scene, camera);
    }

    animate();

    return () => {
      cancelAnimationFrame(frameId);
      window.removeEventListener('pointermove', onPointerMove);
      resizeObserver.disconnect();
      sphereGeo.dispose();
      wireGeo.dispose();
      wireMat.dispose();
      innerGeo.dispose();
      innerMat.dispose();
      ringGeo1.dispose();
      ringMat1.dispose();
      ringGeo2.dispose();
      ringMat2.dispose();
      particlesGeo.dispose();
      particlesMat.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [variant]);

  return <div ref={mountRef} className={`w-full h-full ${className}`} aria-hidden="true" />;
}
