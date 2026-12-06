import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { buildOperatorRig, disposeOperatorRig } from '../game/characterModels';
import { OperatorSkin, WeaponId } from '../game/types';

interface CharacterPreviewCanvasProps {
  skin: OperatorSkin;
  weaponId: WeaponId;
  interactive?: boolean;
  className?: string;
}

export function CharacterPreviewCanvas({
  skin,
  weaponId,
  interactive = true,
  className = '',
}: CharacterPreviewCanvasProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const rotYRef = useRef(Math.PI + 0.35);
  const draggingRef = useRef(false);
  const lastXRef = useRef(0);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    const width = host.clientWidth || 380;
    const height = host.clientHeight || 280;

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(width, height);
    host.innerHTML = '';
    host.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    pmrem.dispose();

    const hemi = new THREE.HemisphereLight(0xf1f5f9, 0x334155, 1.1);
    const key = new THREE.DirectionalLight(0xffffff, 1.9);
    key.position.set(2.8, 3.8, 2.8);
    const fill = new THREE.DirectionalLight(0x38bdf8, 0.75);
    fill.position.set(-2.5, 1.6, -2.2);
    scene.add(hemi, key, fill);

    const camera = new THREE.PerspectiveCamera(36, width / height, 0.05, 25);
    camera.position.set(0, 1.15, 3.35);
    camera.lookAt(0, 0.96, 0);

    // Pedestal disc
    const padGeo = new THREE.CylinderGeometry(0.82, 0.92, 0.08, 32);
    const padMat = new THREE.MeshStandardMaterial({
      color: 0x1e2530,
      roughness: 0.45,
      metalness: 0.65,
    });
    const padMesh = new THREE.Mesh(padGeo, padMat);
    padMesh.position.y = -0.04;
    scene.add(padMesh);

    const rig = buildOperatorRig(skin.name, 'red', false, weaponId, '', skin);
    rig.root.rotation.y = rotYRef.current;
    scene.add(rig.root);

    let animId = 0;
    const clock = new THREE.Clock();
    const renderFrame = () => {
      const elapsed = clock.getElapsedTime();
      if (interactive && !draggingRef.current) {
        rotYRef.current += 0.0055;
      }
      rig.root.rotation.y = rotYRef.current;
      rig.bodyPivot.position.y = Math.sin(elapsed * 2.2) * 0.014;
      renderer.render(scene, camera);
      animId = requestAnimationFrame(renderFrame);
    };
    animId = requestAnimationFrame(renderFrame);

    const handleResize = () => {
      if (!host) return;
      const w = host.clientWidth || width;
      const h = host.clientHeight || height;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', handleResize);

    return () => {
      cancelAnimationFrame(animId);
      window.removeEventListener('resize', handleResize);
      disposeOperatorRig(rig);
      padGeo.dispose();
      padMat.dispose();
      envTex.dispose();
      renderer.dispose();
    };
  }, [skin, weaponId, interactive]);

  return (
    <div
      ref={hostRef}
      onPointerDown={(e) => {
        if (!interactive) return;
        draggingRef.current = true;
        lastXRef.current = e.clientX;
      }}
      onPointerMove={(e) => {
        if (!interactive || !draggingRef.current) return;
        const dx = e.clientX - lastXRef.current;
        lastXRef.current = e.clientX;
        rotYRef.current += dx * 0.012;
      }}
      onPointerUp={() => {
        draggingRef.current = false;
      }}
      onPointerLeave={() => {
        draggingRef.current = false;
      }}
      className={`w-full h-full ${interactive ? 'cursor-grab active:cursor-grabbing' : ''} ${className}`}
    />
  );
}
