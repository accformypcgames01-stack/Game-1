import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { audioEngine } from '../game/audio';
import { EliminationEffectManager } from '../game/eliminationEffects';
import { EliminationEffectConfig, WeaponId, WeaponSkin } from '../game/types';
import { buildWeaponMeshGroup, evaluateInspectAnimation } from '../game/weaponModels';
import { WEAPONS } from '../game/weapons';

interface WeaponPreviewCanvasProps {
  weaponId: WeaponId;
  skin?: WeaponSkin | null;
  inspectSeq?: number;
  elimSeq?: number;
  elimEffect?: EliminationEffectConfig | null;
  interactive?: boolean;
  className?: string;
}

export function WeaponPreviewCanvas({
  weaponId,
  skin = null,
  inspectSeq = 0,
  elimSeq = 0,
  elimEffect = null,
  interactive = true,
  className = '',
}: WeaponPreviewCanvasProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const rotYRef = useRef(-Math.PI / 2.2);
  const draggingRef = useRef(false);
  const lastXRef = useRef(0);

  const skinRef = useRef<WeaponSkin | null>(skin);
  skinRef.current = skin;

  const elimEffectRef = useRef<EliminationEffectConfig | null>(elimEffect);
  elimEffectRef.current = elimEffect;

  const sceneRef = useRef<THREE.Scene | null>(null);
  const elimMgrRef = useRef<EliminationEffectManager | null>(null);

  const inspectStateRef = useRef<{ remaining: number; duration: number }>({
    remaining: 0,
    duration: 2.0,
  });

  useEffect(() => {
    if (inspectSeq <= 0) return;
    const spec = WEAPONS[weaponId];
    const activeSkin = skinRef.current;
    const dur = activeSkin?.inspectAnim?.durationSec ?? (spec?.isMelee ? 1.85 : 2.15);
    inspectStateRef.current = { remaining: dur, duration: dur };
    audioEngine.playWeaponInspect(weaponId, activeSkin);
  }, [inspectSeq, weaponId]);

  useEffect(() => {
    if (elimSeq <= 0) return;
    const eff = elimEffectRef.current;
    const sc = sceneRef.current;
    const mgr = elimMgrRef.current;
    if (!eff || !sc || !mgr) return;
    mgr.clearAll();
    mgr.spawn(sc, { x: 0, y: -0.42, z: -0.15 }, { ...eff, scale: Math.min(1.05, eff.scale * 0.42) });
    audioEngine.playEliminationEffect(eff, 0);
  }, [elimSeq]);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    const width = host.clientWidth || 360;
    const height = host.clientHeight || 220;

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(width, height);
    host.innerHTML = '';
    host.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    sceneRef.current = scene;
    const elimMgr = new EliminationEffectManager();
    elimMgrRef.current = elimMgr;

    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    pmrem.dispose();

    const hemi = new THREE.HemisphereLight(0xf1f5f9, 0x334155, 1.1);
    const key = new THREE.DirectionalLight(0xffffff, 1.8);
    key.position.set(2.5, 3, 2.5);
    const fill = new THREE.DirectionalLight(0x93c5fd, 0.7);
    fill.position.set(-2, 1, -2);
    scene.add(hemi, key, fill);

    const camera = new THREE.PerspectiveCamera(36, width / height, 0.05, 20);
    const spec = WEAPONS[weaponId];
    const cat = spec?.category;
    camera.position.set(0, 0.14, weaponId === 'laser_sword' ? 1.45 : cat === 'Shotgun' ? 1.38 : 1.82);
    camera.lookAt(0, 0, 0);

    const { group } = buildWeaponMeshGroup(weaponId, skin);
    const box = new THREE.Box3().setFromObject(group);
    const center = box.getCenter(new THREE.Vector3());
    group.position.sub(center);

    const pivot = new THREE.Group();
    pivot.add(group);
    pivot.rotation.y = rotYRef.current;
    const baseRotZ = weaponId === 'laser_sword' ? -0.18 : -0.08;
    pivot.rotation.z = baseRotZ;
    scene.add(pivot);

    let animId = 0;
    let lastTime = performance.now();

    const renderFrame = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;

      group.traverse((child) => {
        if (child.userData?.isFloatingCore) {
          child.rotation.y += dt * 1.9;
          child.rotation.x += dt * 0.75;
        }
      });

      const insp = inspectStateRef.current;
      if (insp.remaining > 0) {
        insp.remaining = Math.max(0, insp.remaining - dt);
        const progress = 1 - insp.remaining / Math.max(0.4, insp.duration);
        const pose = evaluateInspectAnimation(skinRef.current, spec, progress);
        pivot.position.set(pose.posX * 1.1, pose.posY * 1.1, pose.posZ * 1.1);
        pivot.rotation.x = pose.rotX;
        pivot.rotation.y = rotYRef.current + pose.rotY;
        pivot.rotation.z = baseRotZ + pose.rotZ;
      } else {
        if (interactive && !draggingRef.current) {
          rotYRef.current += 0.004;
        }
        pivot.position.lerp(new THREE.Vector3(0, 0, 0), Math.min(1, dt * 14));
        pivot.rotation.x = THREE.MathUtils.damp(pivot.rotation.x, 0, 14, dt);
        pivot.rotation.y = rotYRef.current;
        pivot.rotation.z = THREE.MathUtils.damp(pivot.rotation.z, baseRotZ, 14, dt);
      }

      elimMgr.update(dt);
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
      elimMgr.dispose();
      elimMgrRef.current = null;
      sceneRef.current = null;
      envTex.dispose();
      renderer.dispose();
    };
  }, [weaponId, skin, interactive]);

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
