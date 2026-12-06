import * as THREE from 'three';
import {
  EliminationCrestShape,
  EliminationEffectConfig,
  EliminationParticleShape,
  Vec3,
} from './types';

interface ParticleState {
  mesh: THREE.Mesh;
  basePos: THREE.Vector3;
  vel: THREE.Vector3;
  angle: number;
  radius: number;
  rotVel: THREE.Vector3;
  mat: THREE.MeshBasicMaterial;
}

interface RingItem {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  delay: number;
  maxScale: number;
}

interface SlashItem {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  rotAxis: THREE.Vector3;
}

interface ActiveEliminationInstance {
  group: THREE.Group;
  config: EliminationEffectConfig;
  elapsed: number;
  duration: number;
  beamMesh?: THREE.Mesh;
  beamMat?: THREE.MeshBasicMaterial;
  flashMesh?: THREE.Mesh;
  flashMat?: THREE.MeshBasicMaterial;
  crestGroup?: THREE.Group;
  crestMats: THREE.MeshBasicMaterial[];
  rings: RingItem[];
  slashes: SlashItem[];
  bolts: THREE.Mesh[];
  boltMats: THREE.MeshBasicMaterial[];
  coreMesh?: THREE.Mesh;
  coreMat?: THREE.MeshBasicMaterial;
  particles: ParticleState[];
  disposables: THREE.Material[];
}

function buildCrestMesh(
  shape: EliminationCrestShape,
  primaryHex: string,
  glowHex: string,
): { group: THREE.Group; mats: THREE.MeshBasicMaterial[] } {
  const group = new THREE.Group();
  const primaryMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(primaryHex),
    transparent: true,
    opacity: 0.95,
    side: THREE.DoubleSide,
  });
  const glowMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(glowHex),
    transparent: true,
    opacity: 0.92,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const darkMat = new THREE.MeshBasicMaterial({
    color: 0x090b10,
    transparent: true,
    opacity: 0.95,
  });
  const mats = [primaryMat, glowMat, darkMat];

  if (shape === 'skull') {
    const cranium = new THREE.Mesh(new THREE.OctahedronGeometry(0.24, 1), primaryMat);
    cranium.scale.set(1, 1.15, 0.92);
    const jaw = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.14, 0.18), primaryMat);
    jaw.position.set(0, -0.18, 0.04);
    const eyeL = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.06, 0.06), glowMat);
    eyeL.position.set(-0.08, 0.02, 0.2);
    const eyeR = eyeL.clone();
    eyeR.position.x = 0.08;
    const halo = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.02, 8, 24), glowMat);
    halo.rotation.x = Math.PI / 2;
    halo.position.y = 0.22;
    group.add(cranium, jaw, eyeL, eyeR, halo);
  } else if (shape === 'crown') {
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.2, 0.12, 8, 1, true), primaryMat);
    group.add(band);
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      const spike = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.2, 4), i % 2 === 0 ? glowMat : primaryMat);
      spike.position.set(Math.cos(a) * 0.21, 0.14, Math.sin(a) * 0.21);
      group.add(spike);
    }
    const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.09, 0), glowMat);
    gem.position.y = 0.06;
    group.add(gem);
  } else if (shape === 'crosshair') {
    const outer = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.024, 8, 28), glowMat);
    const inner = new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.018, 6, 20), primaryMat);
    const tickGeo = new THREE.BoxGeometry(0.14, 0.026, 0.026);
    for (let i = 0; i < 4; i++) {
      const tick = new THREE.Mesh(tickGeo, glowMat);
      const ang = (i * Math.PI) / 2;
      tick.position.set(Math.cos(ang) * 0.26, Math.sin(ang) * 0.26, 0);
      tick.rotation.z = ang;
      group.add(tick);
    }
    group.add(outer, inner);
  } else if (shape === 'blade') {
    const bladeA = new THREE.Mesh(new THREE.OctahedronGeometry(0.22, 0), glowMat);
    bladeA.scale.set(0.22, 2.2, 0.18);
    bladeA.rotation.z = Math.PI / 4;
    const bladeB = bladeA.clone();
    bladeB.rotation.z = -Math.PI / 4;
    const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.12, 0), primaryMat);
    group.add(bladeA, bladeB, core);
  } else if (shape === 'star') {
    const s1 = new THREE.Mesh(new THREE.OctahedronGeometry(0.25, 0), glowMat);
    s1.scale.set(0.32, 1.35, 0.32);
    const s2 = s1.clone();
    s2.rotation.z = Math.PI / 2;
    const s3 = s1.clone();
    s3.rotation.x = Math.PI / 2;
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.018, 8, 24), primaryMat);
    group.add(s1, s2, s3, ring);
  } else {
    // 'orb'
    const core = new THREE.Mesh(new THREE.SphereGeometry(0.18, 12, 10), primaryMat);
    const r1 = new THREE.Mesh(new THREE.TorusGeometry(0.29, 0.02, 8, 24), glowMat);
    r1.rotation.x = 0.7;
    const r2 = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.016, 8, 24), glowMat);
    r2.rotation.y = 1.0;
    group.add(core, r1, r2);
  }

  return { group, mats };
}

export class EliminationEffectManager {
  private instances: ActiveEliminationInstance[] = [];
  private particleGeos: Record<EliminationParticleShape, THREE.BufferGeometry>;
  private beamGeo: THREE.CylinderGeometry;
  private ringGeo: THREE.TorusGeometry;
  private flashGeo: THREE.SphereGeometry;
  private slashGeo: THREE.RingGeometry;
  private boltGeo: THREE.BoxGeometry;

  constructor() {
    this.particleGeos = {
      shard: new THREE.OctahedronGeometry(0.085, 0),
      orb: new THREE.SphereGeometry(0.068, 8, 6),
      cube: new THREE.BoxGeometry(0.1, 0.1, 0.1),
      spark: new THREE.ConeGeometry(0.045, 0.18, 5),
      petal: new THREE.PlaneGeometry(0.13, 0.085),
      bolt: new THREE.BoxGeometry(0.045, 0.28, 0.045),
    };
    this.beamGeo = new THREE.CylinderGeometry(0.38, 0.56, 1, 16, 1, true);
    this.beamGeo.translate(0, 0.5, 0);
    this.ringGeo = new THREE.TorusGeometry(0.65, 0.045, 8, 28);
    this.ringGeo.rotateX(Math.PI / 2);
    this.flashGeo = new THREE.SphereGeometry(0.45, 14, 12);
    this.slashGeo = new THREE.RingGeometry(0.65, 0.92, 24, 1, 0, Math.PI * 1.15);
    this.boltGeo = new THREE.BoxGeometry(0.07, 1.45, 0.07);
  }

  public spawn(scene: THREE.Scene, pos: Vec3, config: EliminationEffectConfig) {
    const group = new THREE.Group();
    group.position.set(pos.x, pos.y, pos.z);
    const scale = Math.max(0.55, Math.min(2.1, config.scale || 1));
    group.scale.setScalar(scale);

    const primaryCol = new THREE.Color(config.primaryColor || '#f59e0b');
    const secondaryCol = new THREE.Color(config.secondaryColor || '#1e293b');
    const glowCol = new THREE.Color(config.glowColor || '#fbbf24');
    const particleCol = new THREE.Color(config.particleColor || '#f97316');

    const disposables: THREE.Material[] = [];
    const rings: RingItem[] = [];
    const slashes: SlashItem[] = [];
    const bolts: THREE.Mesh[] = [];
    const boltMats: THREE.MeshBasicMaterial[] = [];
    const crestMats: THREE.MeshBasicMaterial[] = [];
    const particles: ParticleState[] = [];

    // 1) Ground shockwave rings
    if (config.hasGroundRing) {
      const r1Mat = new THREE.MeshBasicMaterial({
        color: glowCol,
        transparent: true,
        opacity: 0.9,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const r1 = new THREE.Mesh(this.ringGeo, r1Mat);
      r1.position.y = 0.08;
      group.add(r1);
      disposables.push(r1Mat);
      rings.push({ mesh: r1, mat: r1Mat, delay: 0, maxScale: 2.8 });

      const r2Mat = new THREE.MeshBasicMaterial({
        color: primaryCol,
        transparent: true,
        opacity: 0.78,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const r2 = new THREE.Mesh(this.ringGeo, r2Mat);
      r2.position.y = 0.14;
      group.add(r2);
      disposables.push(r2Mat);
      rings.push({ mesh: r2, mat: r2Mat, delay: 0.14, maxScale: 3.4 });
    }

    // 2) Vertical energy pillar / beam
    let beamMesh: THREE.Mesh | undefined;
    let beamMat: THREE.MeshBasicMaterial | undefined;
    if (config.beamHeight > 0.25) {
      beamMat = new THREE.MeshBasicMaterial({
        color: glowCol,
        transparent: true,
        opacity: Math.min(0.85, 0.42 * config.intensity),
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      beamMesh = new THREE.Mesh(this.beamGeo, beamMat);
      beamMesh.scale.set(1, config.beamHeight, 1);
      group.add(beamMesh);
      disposables.push(beamMat);
    }

    // 3) Central burst flash sphere
    let flashMesh: THREE.Mesh | undefined;
    let flashMat: THREE.MeshBasicMaterial | undefined;
    if (config.flashBurst) {
      flashMat = new THREE.MeshBasicMaterial({
        color: glowCol,
        transparent: true,
        opacity: 0.92,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      flashMesh = new THREE.Mesh(this.flashGeo, flashMat);
      flashMesh.position.y = 1.0;
      group.add(flashMesh);
      disposables.push(flashMat);
    }

    // 4) Void Singularity inner dark core
    let coreMesh: THREE.Mesh | undefined;
    let coreMat: THREE.MeshBasicMaterial | undefined;
    if (config.style === 'void_singularity') {
      coreMat = new THREE.MeshBasicMaterial({
        color: secondaryCol,
        transparent: true,
        opacity: 0.95,
      });
      coreMesh = new THREE.Mesh(this.flashGeo, coreMat);
      coreMesh.position.y = 1.1;
      coreMesh.scale.setScalar(0.85);
      group.add(coreMesh);
      disposables.push(coreMat);
    }

    // 5) Style-specific lightning bolts
    if (config.style === 'lightning_strike') {
      for (let b = 0; b < 4; b++) {
        const bMat = new THREE.MeshBasicMaterial({
          color: b % 2 === 0 ? glowCol : primaryCol,
          transparent: true,
          opacity: 0.95,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        });
        const bolt = new THREE.Mesh(this.boltGeo, bMat);
        bolt.position.set((Math.random() - 0.5) * 0.35, 0.9 + b * 1.15, (Math.random() - 0.5) * 0.35);
        bolt.rotation.set((Math.random() - 0.5) * 0.38, Math.random() * Math.PI, (Math.random() - 0.5) * 0.45);
        group.add(bolt);
        bolts.push(bolt);
        boltMats.push(bMat);
        disposables.push(bMat);
      }
    }

    // 6) Style-specific crescent slashes
    if (config.style === 'crimson_slash' || config.hasFloatingCrest === 'blade') {
      const slashConfigs = [
        { rx: 0.55, ry: 0.2, rz: 0.65, axis: new THREE.Vector3(0, 1, 0.3) },
        { rx: -0.45, ry: 1.4, rz: -0.75, axis: new THREE.Vector3(0.2, 1, -0.3) },
      ];
      slashConfigs.forEach((sc, idx) => {
        const sMat = new THREE.MeshBasicMaterial({
          color: idx === 0 ? glowCol : primaryCol,
          transparent: true,
          opacity: 0.92,
          blending: THREE.AdditiveBlending,
          side: THREE.DoubleSide,
          depthWrite: false,
        });
        const slash = new THREE.Mesh(this.slashGeo, sMat);
        slash.position.y = 1.05;
        slash.rotation.set(sc.rx, sc.ry, sc.rz);
        group.add(slash);
        slashes.push({ mesh: slash, mat: sMat, rotAxis: sc.axis.normalize() });
        disposables.push(sMat);
      });
    }

    // 7) Floating emblem crest above victim
    let crestGroup: THREE.Group | undefined;
    if (config.hasFloatingCrest && config.hasFloatingCrest !== 'none') {
      const built = buildCrestMesh(config.hasFloatingCrest, config.primaryColor, config.glowColor);
      crestGroup = built.group;
      crestGroup.position.y = 1.45;
      group.add(crestGroup);
      crestMats.push(...built.mats);
      disposables.push(...built.mats);
    }

    // 8) Dynamic 3D particle choreography
    const pCount = Math.max(10, Math.min(48, Math.round(config.particleCount || 24)));
    const pGeo = this.particleGeos[config.particleShape] || this.particleGeos.shard;
    const isPetal = config.particleShape === 'petal';

    for (let i = 0; i < pCount; i++) {
      const useGlow = i % 3 === 0;
      const pMat = new THREE.MeshBasicMaterial({
        color: useGlow ? glowCol : i % 2 === 0 ? particleCol : primaryCol,
        transparent: true,
        opacity: 0.95,
        side: isPetal ? THREE.DoubleSide : THREE.FrontSide,
        blending: config.style === 'pixel_dissolve' || config.style === 'frost_shatter' ? THREE.NormalBlending : THREE.AdditiveBlending,
        depthWrite: false,
      });

      const pMesh = new THREE.Mesh(pGeo, pMat);
      const angle = (i / pCount) * Math.PI * 2 + Math.random() * 0.5;
      const startRadius =
        config.style === 'void_singularity'
          ? 1.15 + Math.random() * 0.5
          : 0.18 + Math.random() * 0.42;
      const startY = 0.25 + (i / pCount) * 1.45;
      const startPos = new THREE.Vector3(
        Math.cos(angle) * startRadius,
        startY,
        Math.sin(angle) * startRadius,
      );
      pMesh.position.copy(startPos);
      pMesh.scale.setScalar(0.7 + Math.random() * 0.75);

      const radialSpeed =
        config.style === 'void_singularity'
          ? -(1.4 + Math.random() * 0.8)
          : (config.spreadSpeed || 3.5) * (0.45 + Math.random() * 0.75);

      const vel = new THREE.Vector3(
        Math.cos(angle) * radialSpeed,
        (config.riseSpeed || 3.0) * (0.55 + Math.random() * 0.85),
        Math.sin(angle) * radialSpeed,
      );

      group.add(pMesh);
      disposables.push(pMat);
      particles.push({
        mesh: pMesh,
        basePos: startPos,
        vel,
        angle,
        radius: startRadius,
        rotVel: new THREE.Vector3(
          (Math.random() - 0.5) * 9,
          (Math.random() - 0.5) * 9,
          (Math.random() - 0.5) * 9,
        ),
        mat: pMat,
      });
    }

    scene.add(group);
    this.instances.push({
      group,
      config,
      elapsed: 0,
      duration: Math.max(0.75, Math.min(3.5, config.durationSec || 1.6)),
      beamMesh,
      beamMat,
      flashMesh,
      flashMat,
      crestGroup,
      crestMats,
      rings,
      slashes,
      bolts,
      boltMats,
      coreMesh,
      coreMat,
      particles,
      disposables,
    });
  }

  public update(dt: number) {
    for (let i = this.instances.length - 1; i >= 0; i--) {
      const inst = this.instances[i];
      inst.elapsed += dt;
      const t = Math.min(1, inst.elapsed / inst.duration);
      const fadeOut = t < 0.65 ? 1 : Math.max(0, 1 - (t - 0.65) / 0.35);

      if (inst.elapsed >= inst.duration) {
        this.destroyInstance(inst);
        this.instances.splice(i, 1);
        continue;
      }

      // Shockwave rings
      for (const r of inst.rings) {
        const localT = Math.max(0, (inst.elapsed - r.delay) / Math.max(0.35, inst.duration * 0.65));
        if (localT <= 0) {
          r.mesh.visible = false;
        } else if (localT >= 1) {
          r.mesh.visible = false;
        } else {
          r.mesh.visible = true;
          const ease = 1 - Math.pow(1 - localT, 3);
          const sc = 0.25 + ease * r.maxScale;
          r.mesh.scale.set(sc, sc, sc);
          r.mat.opacity = (1 - localT) * 0.88;
        }
      }

      // Vertical beam
      if (inst.beamMesh && inst.beamMat) {
        const beamIn = Math.min(1, t * 5.5);
        const radiusScale = t < 0.25 ? 0.55 + (t / 0.25) * 0.65 : Math.max(0.08, 1.2 * (1 - t));
        inst.beamMesh.scale.set(
          radiusScale,
          inst.config.beamHeight * beamIn,
          radiusScale,
        );
        inst.beamMesh.rotation.y += dt * (inst.config.spinSpeed || 3);
        inst.beamMat.opacity = Math.min(0.85, 0.45 * inst.config.intensity) * fadeOut;
      }

      // Flash burst
      if (inst.flashMesh && inst.flashMat) {
        const ft = Math.min(1, inst.elapsed / 0.32);
        if (ft >= 1) {
          inst.flashMesh.visible = false;
        } else {
          const sc = 0.4 + Math.sin(ft * Math.PI * 0.5) * 2.2 * inst.config.intensity;
          inst.flashMesh.scale.setScalar(sc);
          inst.flashMat.opacity = (1 - ft) * 0.9;
        }
      }

      // Singularity core
      if (inst.coreMesh && inst.coreMat) {
        if (t < 0.48) {
          const impl = 0.9 - (t / 0.48) * 0.55;
          inst.coreMesh.scale.setScalar(impl);
        } else {
          const exp = 0.35 + ((t - 0.48) / 0.52) * 2.1;
          inst.coreMesh.scale.setScalar(exp);
          inst.coreMat.opacity = Math.max(0, 1 - (t - 0.48) / 0.52);
        }
      }

      // Lightning bolts flicker
      inst.bolts.forEach((bolt, idx) => {
        const flicker = Math.sin(inst.elapsed * 55 + idx * 2.1) > -0.2;
        bolt.visible = t < 0.48 && flicker;
        inst.boltMats[idx].opacity = Math.max(0, 1 - t / 0.48);
      });

      // Crescent slashes
      for (const s of inst.slashes) {
        const st = Math.min(1, inst.elapsed / Math.max(0.45, inst.duration * 0.55));
        s.mesh.rotateOnAxis(s.rotAxis, dt * 11);
        const sc = 0.75 + st * 1.45;
        s.mesh.scale.setScalar(sc);
        s.mat.opacity = Math.max(0, (1 - st) * 0.95);
      }

      // Floating emblem crest
      if (inst.crestGroup) {
        const crestFade = t < 0.15 ? t / 0.15 : fadeOut;
        inst.crestGroup.position.y = 1.4 + Math.sin(t * Math.PI * 0.65) * 0.75;
        inst.crestGroup.rotation.y += dt * (inst.config.spinSpeed * 0.45 || 2.2);
        const popScale = t < 0.18 ? 0.35 + (t / 0.18) * 0.85 : 1.2 - t * 0.2;
        inst.crestGroup.scale.setScalar(Math.max(0.1, popScale));
        for (const m of inst.crestMats) {
          m.opacity = crestFade * 0.95;
        }
      }

      // Particles
      const grav = inst.config.gravity ?? 0;
      const spiralSpin = inst.config.hasSpiralParticles ? (inst.config.spinSpeed || 5) : 0;
      for (const p of inst.particles) {
        if (inst.config.style === 'void_singularity' && t > 0.48 && p.vel.lengthSq() < 25) {
          // Detonate outward after singularity collapse
          p.vel.set(
            p.mesh.position.x * 8,
            2.5 + Math.random() * 3,
            p.mesh.position.z * 8,
          );
        }

        if (spiralSpin !== 0) {
          p.angle += spiralSpin * dt;
          const radial = Math.hypot(p.mesh.position.x, p.mesh.position.z);
          const nextR = Math.max(
            0.05,
            radial + (inst.config.style === 'void_singularity' && t < 0.48 ? -1.1 : 1.1) * dt,
          );
          p.mesh.position.x = Math.cos(p.angle) * nextR;
          p.mesh.position.z = Math.sin(p.angle) * nextR;
          p.mesh.position.y += p.vel.y * dt;
          p.vel.y -= grav * dt;
        } else {
          p.vel.y -= grav * dt;
          p.mesh.position.addScaledVector(p.vel, dt);
        }

        if (p.mesh.position.y < 0.04) {
          p.mesh.position.y = 0.04;
          p.vel.y = Math.abs(p.vel.y) * 0.35;
        }

        p.mesh.rotation.x += p.rotVel.x * dt;
        p.mesh.rotation.y += p.rotVel.y * dt;
        p.mesh.rotation.z += p.rotVel.z * dt;
        p.mat.opacity = fadeOut * 0.95;
      }
    }
  }

  private destroyInstance(inst: ActiveEliminationInstance) {
    inst.group.parent?.remove(inst.group);
    if (inst.crestGroup) {
      inst.crestGroup.traverse((obj) => {
        const m = obj as THREE.Mesh;
        if (m.geometry) m.geometry.dispose();
      });
    }
    for (const mat of inst.disposables) {
      mat.dispose();
    }
  }

  public clearAll() {
    for (const inst of this.instances) {
      this.destroyInstance(inst);
    }
    this.instances = [];
  }

  public dispose() {
    this.clearAll();
    Object.values(this.particleGeos).forEach((g) => g.dispose());
    this.beamGeo.dispose();
    this.ringGeo.dispose();
    this.flashGeo.dispose();
    this.slashGeo.dispose();
    this.boltGeo.dispose();
  }
}
