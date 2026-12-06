import * as THREE from 'three';
import { WeaponId, WeaponSkin, WeaponSkinKeyframe, WeaponSpec } from './types';
import { DEFAULT_INSPECT_KEYFRAMES, WEAPONS } from './weapons';

export interface WeaponViewModel {
  group: THREE.Group;
  muzzleFlash: THREE.Group;
  opticCenterY: number;
  hipPosition: THREE.Vector3;
  adsPosition: THREE.Vector3;
}

function parseHexColor(hex: string | undefined, fallback: number): number {
  if (!hex || typeof hex !== 'string') return fallback;
  const clean = hex.trim().replace('#', '');
  const n = Number.parseInt(clean, 16);
  return Number.isFinite(n) ? n : fallback;
}

function makeSkinMat(
  colorHex: string,
  emissiveHex: string,
  emissiveIntensity: number,
  metalness: number,
  roughness: number,
  finish: WeaponSkin['finish'],
): THREE.MeshStandardMaterial {
  let m = metalness;
  let r = roughness;
  let em = emissiveIntensity;

  if (finish === 'metallic' || finish === 'damascus') {
    m = Math.max(m, 0.8);
    r = Math.min(r, 0.28);
  } else if (finish === 'carbon') {
    m = Math.min(m, 0.35);
    r = Math.max(r, 0.55);
  } else if (finish === 'bone') {
    m = Math.min(m, 0.16);
    r = Math.max(r, 0.62);
  } else if (finish === 'lava' || finish === 'cyber_glow') {
    em = Math.max(em, 0.45);
  }

  return new THREE.MeshStandardMaterial({
    color: parseHexColor(colorHex, 0x334155),
    emissive: parseHexColor(emissiveHex, 0x000000),
    emissiveIntensity: Math.max(0, Math.min(2, em)),
    metalness: Math.max(0.05, Math.min(0.95, m)),
    roughness: Math.max(0.08, Math.min(0.95, r)),
  });
}

function addSkinShapeMods(targetGroup: THREE.Group, weaponId: WeaponId, skin: WeaponSkin) {
  const mod = skin.shapeMod;
  const spec = WEAPONS[weaponId];
  const isMelee = Boolean(spec?.isMelee);
  const isShotgun = spec?.category === 'Shotgun';

  const accentMat = makeSkinMat(
    skin.accentColor,
    skin.emissiveColor,
    Math.max(0.35, skin.emissiveIntensity),
    skin.metalness,
    skin.roughness,
    skin.finish,
  );
  const glowMat = new THREE.MeshStandardMaterial({
    color: parseHexColor(skin.emissiveColor, 0x38bdf8),
    emissive: parseHexColor(skin.emissiveColor, 0x38bdf8),
    emissiveIntensity: Math.max(0.75, skin.emissiveIntensity + 0.35),
    roughness: 0.15,
    metalness: 0.25,
  });

  if (mod.extraBarrelShroud && !isMelee) {
    const shroud = new THREE.Mesh(
      new THREE.BoxGeometry(0.078, 0.068, isShotgun ? 0.34 : 0.44),
      makeSkinMat(skin.secondaryColor, skin.emissiveColor, skin.emissiveIntensity * 0.25, skin.metalness, skin.roughness, skin.finish),
    );
    shroud.position.set(0, 0.025, isShotgun ? -0.28 : -0.42);
    targetGroup.add(shroud);
  }

  if (mod.glowingTrim) {
    const len = isMelee ? 0.44 : isShotgun ? 0.36 : 0.48;
    const zPos = isMelee ? -0.28 : -0.1;
    for (const side of [-1, 1]) {
      const strip = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.014, len), glowMat);
      strip.position.set(side * (isMelee ? 0.02 : 0.036), 0.015, zPos);
      targetGroup.add(strip);
    }
  }

  if (mod.style === 'mythic_wings') {
    for (const side of [-1, 1]) {
      const wing = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.085, 0.24), accentMat);
      wing.position.set(side * 0.056, 0.048, isMelee ? -0.08 : -0.14);
      wing.rotation.z = side * -0.48;
      wing.rotation.x = 0.22;
      targetGroup.add(wing);

      const wingEdge = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.022, 0.22), glowMat);
      wingEdge.position.set(side * 0.072, 0.075, isMelee ? -0.08 : -0.14);
      wingEdge.rotation.z = side * -0.48;
      wingEdge.rotation.x = 0.22;
      targetGroup.add(wingEdge);
    }
  } else if (mod.style === 'bone_spines') {
    const spineCount = isMelee ? 4 : 5;
    for (let i = 0; i < spineCount; i++) {
      for (const side of [-1, 1]) {
        const spine = new THREE.Mesh(new THREE.ConeGeometry(0.01, 0.048, 5), accentMat);
        spine.position.set(side * (isMelee ? 0.022 : 0.032), isMelee ? 0.028 : 0.048, (isMelee ? -0.1 : -0.02) - i * 0.075);
        spine.rotation.x = -0.35;
        spine.rotation.z = side * -0.45;
        targetGroup.add(spine);
      }
    }
  } else if (mod.style === 'cyber_rails') {
    for (const side of [-1, 1]) {
      const conduit = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, isMelee ? 0.24 : 0.42, 8), glowMat);
      conduit.rotation.x = Math.PI / 2;
      conduit.position.set(side * 0.042, 0.02, isMelee ? -0.06 : -0.2);
      targetGroup.add(conduit);
    }
    if (!isMelee) {
      // Open-top U-arc rear sight channel so top center sky/target stays completely unobstructed
      const holoArc = new THREE.Mesh(new THREE.TorusGeometry(0.03, 0.0042, 6, 16, Math.PI), glowMat);
      holoArc.rotation.z = Math.PI;
      holoArc.position.set(0, 0.068, -0.22);
      targetGroup.add(holoArc);
    }
  } else if (mod.style === 'crystal_shards') {
    for (let i = 0; i < 4; i++) {
      const shard = new THREE.Mesh(new THREE.OctahedronGeometry(0.022, 0), glowMat);
      shard.scale.set(0.6, 1.5, 0.6);
      shard.position.set((i % 2 === 0 ? -1 : 1) * 0.042, 0.026 + (i % 2) * 0.016, -0.06 - i * 0.09);
      shard.rotation.z = (i % 2 === 0 ? 1 : -1) * 0.5;
      shard.rotation.x = -0.3;
      targetGroup.add(shard);
    }
  } else if (mod.style === 'sleek_blade') {
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.052, isMelee ? 0.56 : 0.28), accentMat);
    fin.position.set(0, isMelee ? 0.01 : -0.045, isMelee ? -0.35 : -0.38);
    targetGroup.add(fin);
  }

  if (mod.floatingCore) {
    const corePivot = new THREE.Group();
    corePivot.position.set(isMelee ? 0 : 0.052, isMelee ? 0.065 : 0.088, isMelee ? -0.04 : 0.02);
    corePivot.userData.isFloatingCore = true;
    corePivot.userData.hideOnAds = !isMelee;

    const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.02, 0), glowMat);
    const orbit = new THREE.Mesh(new THREE.TorusGeometry(0.03, 0.004, 6, 16), accentMat);
    orbit.rotation.x = Math.PI / 3;
    corePivot.add(gem, orbit);
    targetGroup.add(corePivot);
  }
}

let cachedMuzzleStarTex: THREE.CanvasTexture | null = null;
let cachedMuzzleJetTex: THREE.CanvasTexture | null = null;

function getMuzzleStarTexture(): THREE.CanvasTexture {
  if (cachedMuzzleStarTex) return cachedMuzzleStarTex;
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  const cx = 64;
  const cy = 64;

  // Soft tiny warm core halo (strictly tight to center, no large opaque ball)
  const coreGrad = ctx.createRadialGradient(cx, cy, 1, cx, cy, 26);
  coreGrad.addColorStop(0, 'rgba(255, 255, 255, 1)');
  coreGrad.addColorStop(0.28, 'rgba(255, 236, 179, 0.85)');
  coreGrad.addColorStop(0.65, 'rgba(251, 146, 60, 0.22)');
  coreGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = coreGrad;
  ctx.fillRect(0, 0, 128, 128);

  // Crisp 4 main + 4 diagonal razor-sharp muzzle flash spikes
  const drawSpike = (angle: number, len: number, width: number, alpha: number) => {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(angle);
    const g = ctx.createLinearGradient(0, 0, len, 0);
    g.addColorStop(0, `rgba(255, 255, 255, ${alpha})`);
    g.addColorStop(0.35, `rgba(254, 215, 130, ${alpha * 0.85})`);
    g.addColorStop(0.75, `rgba(249, 115, 22, ${alpha * 0.45})`);
    g.addColorStop(1, 'rgba(249, 115, 22, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(0, -width);
    ctx.lineTo(len, 0);
    ctx.lineTo(0, width);
    ctx.lineTo(-width * 0.6, 0);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  };

  for (let i = 0; i < 4; i++) {
    drawSpike((i * Math.PI) / 2, 58, 6.5, 0.96);
    drawSpike((i * Math.PI) / 2 + Math.PI / 4, 38, 4.2, 0.72);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  cachedMuzzleStarTex = tex;
  return tex;
}

function getMuzzleJetTexture(): THREE.CanvasTexture {
  if (cachedMuzzleJetTex) return cachedMuzzleJetTex;
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 64;
  const ctx = c.getContext('2d')!;

  const drawJetTongue = (yOffset: number, len: number, halfH: number, alpha: number) => {
    const g = ctx.createLinearGradient(4, 32, 4 + len, 32 + yOffset);
    g.addColorStop(0, `rgba(255, 255, 255, ${alpha})`);
    g.addColorStop(0.25, `rgba(254, 240, 138, ${alpha * 0.9})`);
    g.addColorStop(0.65, `rgba(249, 115, 22, ${alpha * 0.55})`);
    g.addColorStop(1, 'rgba(234, 88, 12, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(4, 32 - halfH * 0.45);
    ctx.quadraticCurveTo(4 + len * 0.45, 32 + yOffset * 0.35 - halfH, 4 + len, 32 + yOffset);
    ctx.quadraticCurveTo(4 + len * 0.45, 32 + yOffset * 0.35 + halfH, 4, 32 + halfH * 0.45);
    ctx.closePath();
    ctx.fill();
  };

  drawJetTongue(0, 118, 11, 0.95);
  drawJetTongue(-14, 84, 6, 0.7);
  drawJetTongue(14, 84, 6, 0.7);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  cachedMuzzleJetTex = tex;
  return tex;
}

function buildRealisticFireMuzzleCluster(
  weaponId: WeaponId,
  skin?: WeaponSkin | null,
  includeLight = true,
): THREE.Group {
  const cluster = new THREE.Group();
  const isShotgun = WEAPONS[weaponId]?.category === 'Shotgun';
  const skinColor = skin ? parseHexColor(skin.tracerColor, 0xffb347) : 0xffc86b;
  const flashTint = new THREE.Color(0xfff1d0).lerp(new THREE.Color(skinColor), skin ? 0.38 : 0.16);

  const scaleMult = includeLight ? 0.56 : 0.78;
  const starSize = (isShotgun ? 0.16 : 0.13) * scaleMult;
  const jetLen = (isShotgun ? 0.15 : 0.12) * scaleMult;
  const jetWidth = (isShotgun ? 0.075 : 0.06) * scaleMult;

  const starMat = new THREE.MeshBasicMaterial({
    map: getMuzzleStarTexture(),
    color: flashTint,
    transparent: true,
    opacity: 0.9,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
  const starPlane = new THREE.Mesh(new THREE.PlaneGeometry(starSize, starSize), starMat);
  starPlane.position.z = -0.015;
  cluster.add(starPlane);

  const jetMat = new THREE.MeshBasicMaterial({
    map: getMuzzleJetTexture(),
    color: flashTint,
    transparent: true,
    opacity: 0.85,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
  const jetGeo = new THREE.PlaneGeometry(jetLen, jetWidth);
  jetGeo.translate(jetLen * 0.5, 0, 0);
  jetGeo.rotateY(Math.PI / 2);

  const jetHoriz = new THREE.Mesh(jetGeo, jetMat);
  const jetVert = new THREE.Mesh(jetGeo, jetMat);
  jetVert.rotation.z = Math.PI / 2;
  cluster.add(jetHoriz, jetVert);

  cluster.visible = false;
  return cluster;
}

/**
 * Builds composite multi-part 3D meshes for all Civil War weapons:
 * - Melee: LASER SWORD
 * - Shotguns: KRM - Glorious Blaze, KRM-262, BY15, Argus, HS2126
 * - Snipers: DL Q33, DL Q33 - Zealot, 3-Line Rifle, LW3-Tundra, Locus, HDR, Koshka, Outlaw, Rytec AMR
 * Supports optional replicated WeaponSkin (custom palette, finish, 3D shape mods & tracers).
 */
export function buildWeaponMeshGroup(
  weaponId: WeaponId,
  skin?: WeaponSkin | null,
  includeLight = false,
): {
  group: THREE.Group;
  muzzleFlash: THREE.Group;
} {
  const rootGroup = new THREE.Group();
  const group = new THREE.Group();
  rootGroup.add(group);

  const matteDark = skin
    ? makeSkinMat(skin.secondaryColor, skin.emissiveColor, skin.emissiveIntensity * 0.15, skin.metalness * 0.85, skin.roughness, skin.finish)
    : new THREE.MeshStandardMaterial({ color: 0x1b2029, roughness: 0.78, metalness: 0.18 });
  const gunmetal = skin
    ? makeSkinMat(skin.primaryColor, skin.emissiveColor, skin.emissiveIntensity * 0.28, skin.metalness, skin.roughness, skin.finish)
    : new THREE.MeshStandardMaterial({ color: 0x333b48, roughness: 0.3, metalness: 0.85 });
  const chromeMat = skin
    ? makeSkinMat(skin.accentColor, skin.emissiveColor, skin.emissiveIntensity * 0.35, Math.max(0.6, skin.metalness), Math.min(0.35, skin.roughness), skin.finish)
    : new THREE.MeshStandardMaterial({ color: 0xb9c2cf, roughness: 0.2, metalness: 0.92 });
  const goldMat = skin
    ? makeSkinMat(skin.accentColor, skin.emissiveColor, skin.emissiveIntensity * 0.5, skin.metalness, skin.roughness, skin.finish)
    : new THREE.MeshStandardMaterial({ color: 0xd4af17, roughness: 0.24, metalness: 0.82 });
  const crimsonMat = skin
    ? makeSkinMat(skin.accentColor, skin.emissiveColor, skin.emissiveIntensity * 0.65, skin.metalness, skin.roughness, skin.finish)
    : new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.35, metalness: 0.55 });
  const boneMat = skin
    ? makeSkinMat(skin.accentColor, skin.emissiveColor, skin.emissiveIntensity * 0.4, skin.metalness * 0.5, skin.roughness, skin.finish)
    : new THREE.MeshStandardMaterial({ color: 0xd6cfc2, roughness: 0.65, metalness: 0.1 });
  const walnutMat = skin
    ? makeSkinMat(skin.secondaryColor, skin.emissiveColor, skin.emissiveIntensity * 0.2, skin.metalness * 0.6, skin.roughness, skin.finish)
    : new THREE.MeshStandardMaterial({ color: 0x5c3620, roughness: 0.62, metalness: 0.08 });
  const oliveMat = skin
    ? makeSkinMat(skin.primaryColor, skin.emissiveColor, skin.emissiveIntensity * 0.3, skin.metalness, skin.roughness, skin.finish)
    : new THREE.MeshStandardMaterial({ color: 0x3c4b37, roughness: 0.68, metalness: 0.22 });
  const desertTanMat = skin
    ? makeSkinMat(skin.primaryColor, skin.emissiveColor, skin.emissiveIntensity * 0.3, skin.metalness, skin.roughness, skin.finish)
    : new THREE.MeshStandardMaterial({ color: 0x9b8868, roughness: 0.62, metalness: 0.25 });
  const slateSteelMat = skin
    ? makeSkinMat(skin.primaryColor, skin.emissiveColor, skin.emissiveIntensity * 0.32, skin.metalness, skin.roughness, skin.finish)
    : new THREE.MeshStandardMaterial({ color: 0x4b5563, roughness: 0.4, metalness: 0.72 });
  const brassMat = skin
    ? makeSkinMat(skin.accentColor, skin.emissiveColor, skin.emissiveIntensity * 0.45, skin.metalness, skin.roughness, skin.finish)
    : new THREE.MeshStandardMaterial({ color: 0xb88933, roughness: 0.28, metalness: 0.8 });
  const thermiteMat = skin
    ? makeSkinMat(skin.emissiveColor, skin.emissiveColor, Math.max(0.65, skin.emissiveIntensity), 0.35, 0.25, skin.finish)
    : new THREE.MeshStandardMaterial({
        color: 0xf97316,
        emissive: 0xea580c,
        emissiveIntensity: 0.65,
        roughness: 0.3,
        metalness: 0.4,
      });

  const muzzleFlash = buildRealisticFireMuzzleCluster(weaponId, skin, includeLight);

  const finalize = () => {
    if (skin) {
      addSkinShapeMods(group, weaponId, skin);
      const sx = Math.max(0.78, Math.min(1.35, skin.shapeMod?.scaleX ?? 1));
      const sy = Math.max(0.78, Math.min(1.35, skin.shapeMod?.scaleY ?? 1));
      const sz = Math.max(0.78, Math.min(1.35, skin.shapeMod?.scaleZ ?? 1));
      group.scale.set(sx, sy, sz);
    }
    return { group: rootGroup, muzzleFlash };
  };

  if (weaponId === 'laser_sword') {
    const hiltBase = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.024, 0.18, 12), matteDark);
    hiltBase.rotation.x = Math.PI / 2;
    hiltBase.position.z = 0.06;
    group.add(hiltBase);

    const silverRing = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.045, 12), gunmetal);
    silverRing.rotation.x = Math.PI / 2;
    silverRing.position.z = 0.03;
    group.add(silverRing);

    const goldEmitter = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.02, 0.05, 12), goldMat);
    goldEmitter.rotation.x = Math.PI / 2;
    goldEmitter.position.z = -0.05;
    group.add(goldEmitter);

    const bladeColor = skin ? parseHexColor(skin.accentColor, 0xffffff) : 0xffffff;
    const bladeEmissive = skin ? parseHexColor(skin.emissiveColor, 0xe2e8f0) : 0xe2e8f0;
    const blade = new THREE.Mesh(
      new THREE.CylinderGeometry(0.013, 0.015, 0.72, 12),
      new THREE.MeshStandardMaterial({
        color: bladeColor,
        emissive: bladeEmissive,
        emissiveIntensity: skin ? Math.max(0.95, skin.emissiveIntensity + 0.4) : 1.1,
        roughness: 0.1,
        metalness: 0.1,
      }),
    );
    blade.rotation.x = Math.PI / 2;
    blade.position.z = -0.43;
    group.add(blade);

    muzzleFlash.position.set(0, 0, -0.5);
    group.add(muzzleFlash);
    return finalize();
  }

  // SHOTGUNS (Open-top U-notch rear ears + low front pin so center dot stays 100% unobstructed)
  if (weaponId === 'krm_glorious_blaze') {
    const coreBody = new THREE.Mesh(new THREE.BoxGeometry(0.064, 0.092, 0.48), gunmetal);
    group.add(coreBody);

    const goldShroud = new THREE.Mesh(new THREE.BoxGeometry(0.074, 0.052, 0.46), goldMat);
    goldShroud.position.set(0, 0.038, -0.06);
    group.add(goldShroud);

    // Twin open-channel side wings flanking an open center sightline
    for (const side of [-1, 1]) {
      const sideFin = new THREE.Mesh(new THREE.BoxGeometry(0.01, 0.044, 0.14), goldMat);
      sideFin.position.set(side * 0.034, 0.068, -0.14);
      sideFin.rotation.x = 0.28;
      sideFin.rotation.z = side * -0.16;
      group.add(sideFin);
    }

    const frontPin = new THREE.Mesh(new THREE.BoxGeometry(0.006, 0.014, 0.014), crimsonMat);
    frontPin.position.set(0, 0.066, -0.37);
    group.add(frontPin);

    const underPump = new THREE.Mesh(new THREE.BoxGeometry(0.052, 0.042, 0.34), matteDark);
    underPump.position.set(0, -0.045, -0.14);
    underPump.userData.isPumpGrip = true;
    underPump.userData.baseZ = -0.14;
    group.add(underPump);

    const barrel = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.062, 0.18), goldMat);
    barrel.position.set(0, 0.015, -0.34);
    group.add(barrel);

    const stock = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.09, 0.24), gunmetal);
    stock.position.set(0, -0.025, 0.32);
    stock.rotation.x = 0.12;
    group.add(stock);

    const redStockWing = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.052, 0.14), crimsonMat);
    redStockWing.position.set(0, 0.034, 0.37);
    redStockWing.rotation.x = -0.35;
    group.add(redStockWing);

    const grip = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.13, 0.05), matteDark);
    grip.position.set(0, -0.085, 0.16);
    grip.rotation.x = 0.32;
    group.add(grip);

    const redGuard = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.025, 0.16), crimsonMat);
    redGuard.position.set(0, -0.145, 0.11);
    redGuard.rotation.x = -0.18;
    group.add(redGuard);

    muzzleFlash.position.set(0, 0.015, -0.45);
    group.add(muzzleFlash);
    return finalize();
  }

  if (weaponId === 'krm_262') {
    const receiver = new THREE.Mesh(new THREE.BoxGeometry(0.062, 0.088, 0.44), gunmetal);
    group.add(receiver);

    const heatShield = new THREE.Mesh(new THREE.BoxGeometry(0.054, 0.046, 0.42), oliveMat);
    heatShield.position.set(0, 0.034, -0.22);
    group.add(heatShield);

    for (const side of [-1, 1]) {
      const rearEar = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.022, 0.028), matteDark);
      rearEar.position.set(side * 0.02, 0.058, 0.05);
      group.add(rearEar);
    }

    const frontPost = new THREE.Mesh(new THREE.BoxGeometry(0.006, 0.014, 0.014), brassMat);
    frontPost.position.set(0, 0.056, -0.51);
    group.add(frontPost);

    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.017, 0.019, 0.5, 12), matteDark);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.028, -0.32);
    group.add(barrel);

    const magTube = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.42, 12), gunmetal);
    magTube.rotation.x = Math.PI / 2;
    magTube.position.set(0, -0.018, -0.27);
    group.add(magTube);

    const pump = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.19, 10), matteDark);
    pump.rotation.x = Math.PI / 2;
    pump.position.set(0, -0.02, -0.26);
    pump.userData.isPumpGrip = true;
    pump.userData.baseZ = -0.26;
    group.add(pump);

    const grip = new THREE.Mesh(new THREE.BoxGeometry(0.038, 0.12, 0.05), matteDark);
    grip.position.set(0, -0.08, 0.16);
    grip.rotation.x = 0.28;
    group.add(grip);

    const stock = new THREE.Mesh(new THREE.BoxGeometry(0.046, 0.085, 0.26), oliveMat);
    stock.position.set(0, -0.018, 0.31);
    stock.rotation.x = 0.1;
    group.add(stock);

    muzzleFlash.position.set(0, 0.028, -0.6);
    group.add(muzzleFlash);
    return finalize();
  }

  if (weaponId === 'by15') {
    const receiver = new THREE.Mesh(new THREE.BoxGeometry(0.056, 0.082, 0.4), gunmetal);
    group.add(receiver);

    const longBarrel = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.017, 0.62, 12), slateSteelMat);
    longBarrel.rotation.x = Math.PI / 2;
    longBarrel.position.set(0, 0.025, -0.44);
    group.add(longBarrel);

    const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.013, 0.52, 12), matteDark);
    tube.rotation.x = Math.PI / 2;
    tube.position.set(0, -0.014, -0.39);
    group.add(tube);

    const pump = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.2, 10), walnutMat);
    pump.rotation.x = Math.PI / 2;
    pump.position.set(0, -0.016, -0.28);
    pump.userData.isPumpGrip = true;
    pump.userData.baseZ = -0.28;
    group.add(pump);

    const classicStock = new THREE.Mesh(new THREE.BoxGeometry(0.044, 0.095, 0.34), walnutMat);
    classicStock.position.set(0, -0.032, 0.32);
    classicStock.rotation.x = 0.18;
    group.add(classicStock);

    for (const side of [-1, 1]) {
      const rearNotch = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.016, 0.02), matteDark);
      rearNotch.position.set(side * 0.018, 0.049, 0.06);
      group.add(rearNotch);
    }

    const frontBead = new THREE.Mesh(new THREE.BoxGeometry(0.006, 0.012, 0.012), brassMat);
    frontBead.position.set(0, 0.046, -0.73);
    group.add(frontBead);

    muzzleFlash.position.set(0, 0.025, -0.78);
    group.add(muzzleFlash);
    return finalize();
  }

  if (weaponId === 'argus') {
    const receiver = new THREE.Mesh(new THREE.BoxGeometry(0.054, 0.085, 0.38), chromeMat);
    group.add(receiver);

    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.018, 0.56, 12), matteDark);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.024, -0.42);
    group.add(barrel);

    const underTube = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.013, 0.48, 10), gunmetal);
    underTube.rotation.x = Math.PI / 2;
    underTube.position.set(0, -0.015, -0.38);
    group.add(underTube);

    const woodForend = new THREE.Mesh(new THREE.BoxGeometry(0.044, 0.046, 0.24), walnutMat);
    woodForend.position.set(0, -0.018, -0.26);
    group.add(woodForend);

    const woodStock = new THREE.Mesh(new THREE.BoxGeometry(0.046, 0.096, 0.34), walnutMat);
    woodStock.position.set(0, -0.035, 0.32);
    woodStock.rotation.x = 0.18;
    group.add(woodStock);

    const leverLoop = new THREE.Mesh(new THREE.TorusGeometry(0.042, 0.007, 6, 12), chromeMat);
    leverLoop.rotation.y = Math.PI / 2;
    leverLoop.position.set(0, -0.068, 0.12);
    leverLoop.userData.isLeverLoop = true;
    group.add(leverLoop);

    for (const side of [-1, 1]) {
      const rearEar = new THREE.Mesh(new THREE.BoxGeometry(0.007, 0.018, 0.035), matteDark);
      rearEar.position.set(side * 0.017, 0.052, 0.04);
      group.add(rearEar);
    }

    const frontPin = new THREE.Mesh(new THREE.BoxGeometry(0.006, 0.014, 0.012), chromeMat);
    frontPin.position.set(0, 0.047, -0.68);
    group.add(frontPin);

    muzzleFlash.position.set(0, 0.024, -0.73);
    group.add(muzzleFlash);
    return finalize();
  }

  if (weaponId === 'hs2126') {
    const upperFrame = new THREE.Mesh(new THREE.BoxGeometry(0.066, 0.078, 0.56), matteDark);
    upperFrame.position.set(0, 0.02, 0.02);
    group.add(upperFrame);

    const topRail = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.018, 0.42), slateSteelMat);
    topRail.position.set(0, 0.064, -0.02);
    group.add(topRail);

    for (const side of [-1, 1]) {
      const rearPost = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.018, 0.026), gunmetal);
      rearPost.position.set(side * 0.019, 0.078, 0.06);
      group.add(rearPost);
    }

    const frontSight = new THREE.Mesh(new THREE.BoxGeometry(0.006, 0.014, 0.014), brassMat);
    frontSight.position.set(0, 0.076, -0.21);
    group.add(frontSight);

    const shortBarrel = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.24, 12), gunmetal);
    shortBarrel.rotation.x = Math.PI / 2;
    shortBarrel.position.set(0, 0.026, -0.34);
    group.add(shortBarrel);

    const offsets: Array<[number, number]> = [
      [-0.022, -0.038],
      [0.022, -0.038],
      [-0.022, -0.075],
      [0.022, -0.075],
    ];
    for (const [ox, oy] of offsets) {
      const magCyl = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.26, 10), brassMat);
      magCyl.rotation.x = Math.PI / 2;
      magCyl.position.set(ox, oy, -0.2);
      group.add(magCyl);
    }

    const grip = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.125, 0.055), matteDark);
    grip.position.set(0, -0.075, 0.04);
    grip.rotation.x = 0.24;
    group.add(grip);

    const buttpad = new THREE.Mesh(new THREE.BoxGeometry(0.056, 0.12, 0.08), slateSteelMat);
    buttpad.position.set(0, -0.01, 0.31);
    group.add(buttpad);

    muzzleFlash.position.set(0, 0.026, -0.49);
    group.add(muzzleFlash);
    return finalize();
  }

  // SNIPERS
  if (weaponId === 'three_line_rifle') {
    const woodStock = new THREE.Mesh(new THREE.BoxGeometry(0.052, 0.086, 0.78), walnutMat);
    woodStock.position.set(0, -0.01, -0.02);
    group.add(woodStock);

    const buttStock = new THREE.Mesh(new THREE.BoxGeometry(0.046, 0.098, 0.3), walnutMat);
    buttStock.position.set(0, -0.032, 0.39);
    buttStock.rotation.x = 0.15;
    group.add(buttStock);

    const receiver = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.32, 12), matteDark);
    receiver.rotation.x = Math.PI / 2;
    receiver.position.set(0, 0.032, 0.02);
    group.add(receiver);

    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.016, 0.68, 12), slateSteelMat);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.032, -0.48);
    group.add(barrel);

    for (const zPos of [-0.22, -0.44]) {
      const band = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.02, 10), brassMat);
      band.rotation.x = Math.PI / 2;
      band.position.set(0, 0.005, zPos);
      group.add(band);
    }

    const boltKnob = new THREE.Mesh(new THREE.SphereGeometry(0.015, 8, 8), chromeMat);
    boltKnob.position.set(0.045, 0.025, 0.08);
    group.add(boltKnob);

    const scopeTube = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.24, 14), gunmetal);
    scopeTube.rotation.x = Math.PI / 2;
    scopeTube.position.set(0, 0.088, 0.0);
    group.add(scopeTube);

    const scopeBell = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.022, 0.06, 14), matteDark);
    scopeBell.rotation.x = Math.PI / 2;
    scopeBell.position.set(0, 0.088, -0.14);
    group.add(scopeBell);

    muzzleFlash.position.set(0, 0.032, -0.84);
    group.add(muzzleFlash);
    return finalize();
  }

  if (weaponId === 'lw3_tundra') {
    const chassis = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.095, 0.62), oliveMat);
    group.add(chassis);

    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.018, 0.56, 12), matteDark);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.025, -0.56);
    group.add(barrel);

    const brake = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.036, 0.08), slateSteelMat);
    brake.position.set(0, 0.025, -0.85);
    group.add(brake);

    const thumbStock = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.1, 0.29), oliveMat);
    thumbStock.position.set(0, -0.01, 0.42);
    group.add(thumbStock);

    const cheekRest = new THREE.Mesh(new THREE.BoxGeometry(0.052, 0.035, 0.16), matteDark);
    cheekRest.position.set(0, 0.048, 0.36);
    group.add(cheekRest);

    const mag = new THREE.Mesh(new THREE.BoxGeometry(0.038, 0.1, 0.1), gunmetal);
    mag.position.set(0, -0.075, -0.02);
    group.add(mag);

    const scopeTube = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.28, 14), matteDark);
    scopeTube.rotation.x = Math.PI / 2;
    scopeTube.position.set(0, 0.092, -0.03);
    group.add(scopeTube);

    const scopeBell = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.025, 0.07, 14), oliveMat);
    scopeBell.rotation.x = Math.PI / 2;
    scopeBell.position.set(0, 0.092, -0.18);
    group.add(scopeBell);

    muzzleFlash.position.set(0, 0.025, -0.92);
    group.add(muzzleFlash);
    return finalize();
  }

  if (weaponId === 'locus') {
    const receiver = new THREE.Mesh(new THREE.BoxGeometry(0.058, 0.09, 0.56), matteDark);
    group.add(receiver);

    const crimsonStripe = new THREE.Mesh(new THREE.BoxGeometry(0.064, 0.026, 0.44), crimsonMat);
    crimsonStripe.position.set(0, 0.028, -0.04);
    group.add(crimsonStripe);

    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.016, 0.54, 12), gunmetal);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.02, -0.52);
    group.add(barrel);

    const slottedBrake = new THREE.Mesh(new THREE.BoxGeometry(0.038, 0.038, 0.09), crimsonMat);
    slottedBrake.position.set(0, 0.02, -0.8);
    group.add(slottedBrake);

    const mag = new THREE.Mesh(new THREE.BoxGeometry(0.038, 0.115, 0.095), gunmetal);
    mag.position.set(0, -0.075, -0.04);
    mag.rotation.x = -0.1;
    group.add(mag);

    const skeletonStock = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.088, 0.28), matteDark);
    skeletonStock.position.set(0, -0.008, 0.39);
    group.add(skeletonStock);

    const scopeTube = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.26, 14), gunmetal);
    scopeTube.rotation.x = Math.PI / 2;
    scopeTube.position.set(0, 0.092, -0.02);
    group.add(scopeTube);

    const scopeRing = new THREE.Mesh(new THREE.CylinderGeometry(0.033, 0.024, 0.065, 14), crimsonMat);
    scopeRing.rotation.x = Math.PI / 2;
    scopeRing.position.set(0, 0.092, -0.16);
    group.add(scopeRing);

    muzzleFlash.position.set(0, 0.02, -0.87);
    group.add(muzzleFlash);
    return finalize();
  }

  if (weaponId === 'hdr') {
    const receiver = new THREE.Mesh(new THREE.BoxGeometry(0.074, 0.105, 0.62), desertTanMat);
    group.add(receiver);

    const upperShroud = new THREE.Mesh(new THREE.BoxGeometry(0.064, 0.048, 0.42), matteDark);
    upperShroud.position.set(0, 0.038, -0.34);
    group.add(upperShroud);

    const thickBarrel = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.024, 0.64, 12), gunmetal);
    thickBarrel.rotation.x = Math.PI / 2;
    thickBarrel.position.set(0, 0.025, -0.62);
    group.add(thickBarrel);

    const heavyBrake = new THREE.Mesh(new THREE.BoxGeometry(0.054, 0.048, 0.11), matteDark);
    heavyBrake.position.set(0, 0.025, -0.95);
    group.add(heavyBrake);

    const mag = new THREE.Mesh(new THREE.BoxGeometry(0.046, 0.12, 0.125), desertTanMat);
    mag.position.set(0, -0.085, -0.05);
    group.add(mag);

    const heavyStock = new THREE.Mesh(new THREE.BoxGeometry(0.056, 0.105, 0.3), desertTanMat);
    heavyStock.position.set(0, -0.01, 0.42);
    group.add(heavyStock);

    const scopeTube = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.32, 14), matteDark);
    scopeTube.rotation.x = Math.PI / 2;
    scopeTube.position.set(0, 0.1, -0.04);
    group.add(scopeTube);

    const scopeBell = new THREE.Mesh(new THREE.CylinderGeometry(0.039, 0.028, 0.08, 14), desertTanMat);
    scopeBell.rotation.x = Math.PI / 2;
    scopeBell.position.set(0, 0.1, -0.21);
    group.add(scopeBell);

    muzzleFlash.position.set(0, 0.025, -1.03);
    group.add(muzzleFlash);
    return finalize();
  }

  if (weaponId === 'koshka') {
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.058, 0.095, 0.62), slateSteelMat);
    body.position.set(0, 0.0, 0.06);
    group.add(body);

    const carryRail = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.03, 0.36), matteDark);
    carryRail.position.set(0, 0.062, -0.06);
    group.add(carryRail);

    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.017, 0.48, 12), gunmetal);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.022, -0.46);
    group.add(barrel);

    const rearMag = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.11, 0.095), brassMat);
    rearMag.position.set(0, -0.075, 0.24);
    rearMag.rotation.x = 0.14;
    group.add(rearMag);

    const grip = new THREE.Mesh(new THREE.BoxGeometry(0.038, 0.115, 0.05), matteDark);
    grip.position.set(0, -0.075, 0.02);
    grip.rotation.x = 0.26;
    group.add(grip);

    const scopeTube = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.26, 14), matteDark);
    scopeTube.rotation.x = Math.PI / 2;
    scopeTube.position.set(0, 0.096, -0.06);
    group.add(scopeTube);

    const scopeBell = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.024, 0.065, 14), slateSteelMat);
    scopeBell.rotation.x = Math.PI / 2;
    scopeBell.position.set(0, 0.096, -0.2);
    group.add(scopeBell);

    muzzleFlash.position.set(0, 0.022, -0.73);
    group.add(muzzleFlash);
    return finalize();
  }

  if (weaponId === 'outlaw') {
    const frame = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.08, 0.44), gunmetal);
    group.add(frame);

    const cylinder = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.038, 0.09, 12), brassMat);
    cylinder.rotation.x = Math.PI / 2;
    cylinder.position.set(0, 0.008, -0.04);
    group.add(cylinder);

    const flutedBarrel = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.015, 0.52, 12), slateSteelMat);
    flutedBarrel.rotation.x = Math.PI / 2;
    flutedBarrel.position.set(0, 0.02, -0.46);
    group.add(flutedBarrel);

    const woodGrip = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.115, 0.048), walnutMat);
    woodGrip.position.set(0, -0.078, 0.15);
    woodGrip.rotation.x = 0.34;
    group.add(woodGrip);

    const slimStock = new THREE.Mesh(new THREE.BoxGeometry(0.038, 0.078, 0.28), walnutMat);
    slimStock.position.set(0, -0.015, 0.34);
    group.add(slimStock);

    const compactScope = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.22, 14), matteDark);
    compactScope.rotation.x = Math.PI / 2;
    compactScope.position.set(0, 0.088, -0.03);
    group.add(compactScope);

    const scopeBell = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.022, 0.055, 14), brassMat);
    scopeBell.rotation.x = Math.PI / 2;
    scopeBell.position.set(0, 0.088, -0.15);
    group.add(scopeBell);

    muzzleFlash.position.set(0, 0.02, -0.75);
    group.add(muzzleFlash);
    return finalize();
  }

  if (weaponId === 'rytec_amr') {
    const upper = new THREE.Mesh(new THREE.BoxGeometry(0.076, 0.11, 0.68), matteDark);
    group.add(upper);

    const barrelShroud = new THREE.Mesh(new THREE.BoxGeometry(0.056, 0.056, 0.42), slateSteelMat);
    barrelShroud.position.set(0, 0.028, -0.45);
    group.add(barrelShroud);

    const heavyBarrel = new THREE.Mesh(new THREE.CylinderGeometry(0.019, 0.022, 0.45, 12), gunmetal);
    heavyBarrel.rotation.x = Math.PI / 2;
    heavyBarrel.position.set(0, 0.028, -0.74);
    group.add(heavyBarrel);

    const arrowBrake = new THREE.Mesh(new THREE.BoxGeometry(0.068, 0.05, 0.12), slateSteelMat);
    arrowBrake.position.set(0, 0.028, -0.98);
    group.add(arrowBrake);

    const mag = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.13, 0.145), matteDark);
    mag.position.set(0, -0.095, -0.06);
    group.add(mag);

    const thermiteStrip = new THREE.Mesh(new THREE.BoxGeometry(0.052, 0.024, 0.135), thermiteMat);
    thermiteStrip.position.set(0, -0.115, -0.06);
    group.add(thermiteStrip);

    const monopodStock = new THREE.Mesh(new THREE.BoxGeometry(0.058, 0.115, 0.3), matteDark);
    monopodStock.position.set(0, -0.01, 0.44);
    group.add(monopodStock);

    const scopeTube = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.3, 14), slateSteelMat);
    scopeTube.rotation.x = Math.PI / 2;
    scopeTube.position.set(0, 0.102, -0.02);
    group.add(scopeTube);

    const scopeBell = new THREE.Mesh(new THREE.CylinderGeometry(0.039, 0.028, 0.075, 14), thermiteMat);
    scopeBell.rotation.x = Math.PI / 2;
    scopeBell.position.set(0, 0.102, -0.18);
    group.add(scopeBell);

    muzzleFlash.position.set(0, 0.028, -1.07);
    group.add(muzzleFlash);
    return finalize();
  }

  // DL Q33 & DL Q33 - Zealot Snipers
  const isZealot = weaponId === 'dl_q33_zealot';
  const mainMat = isZealot ? matteDark : gunmetal;
  const trimMat = isZealot ? boneMat : matteDark;

  const receiver = new THREE.Mesh(new THREE.BoxGeometry(0.062, 0.095, 0.56), mainMat);
  group.add(receiver);

  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.018, 0.56, 12), mainMat);
  barrel.rotation.x = Math.PI / 2;
  barrel.position.set(0, 0.02, -0.54);
  group.add(barrel);

  const muzzleBrake = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.044, 0.09), trimMat);
  muzzleBrake.position.set(0, 0.02, -0.82);
  group.add(muzzleBrake);

  const mag = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.11, 0.11), trimMat);
  mag.position.set(0, -0.075, -0.04);
  group.add(mag);

  const grip = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.125, 0.05), matteDark);
  grip.position.set(0, -0.08, 0.15);
  grip.rotation.x = 0.25;
  group.add(grip);

  const stock = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.095, 0.28), mainMat);
  stock.position.set(0, -0.01, 0.38);
  group.add(stock);

  const bipodL = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.18, 8), trimMat);
  bipodL.position.set(-0.045, -0.09, -0.32);
  bipodL.rotation.z = 0.22;
  const bipodR = bipodL.clone();
  bipodR.position.x = 0.045;
  bipodR.rotation.z = -0.22;
  group.add(bipodL, bipodR);

  const scopeTube = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, 0.28, 14), mainMat);
  scopeTube.rotation.x = Math.PI / 2;
  scopeTube.position.set(0, 0.092, -0.02);
  group.add(scopeTube);

  const scopeBell = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.026, 0.07, 14), trimMat);
  scopeBell.rotation.x = Math.PI / 2;
  scopeBell.position.set(0, 0.092, -0.17);
  group.add(scopeBell);

  if (isZealot) {
    for (let i = 0; i < 6; i++) {
      const rib = new THREE.Mesh(new THREE.TorusGeometry(0.045, 0.008, 6, 10), boneMat);
      rib.position.set(0, 0.015, -0.34 + i * 0.055);
      group.add(rib);
    }
    const skullOrb = new THREE.Mesh(new THREE.SphereGeometry(0.034, 10, 10), boneMat);
    skullOrb.position.set(0.035, 0.01, 0.02);
    group.add(skullOrb);
    const skullEye = new THREE.Mesh(
      new THREE.SphereGeometry(0.012, 8, 8),
      new THREE.MeshBasicMaterial({ color: skin ? parseHexColor(skin.emissiveColor, 0xef4444) : 0xef4444 }),
    );
    skullEye.position.set(0.062, 0.015, 0.015);
    group.add(skullEye);
  }

  muzzleFlash.position.set(0, 0.02, -0.88);
  group.add(muzzleFlash);
  return finalize();
}

export function buildWeaponViewModel(weaponId: WeaponId, skin?: WeaponSkin | null): WeaponViewModel {
  const { group, muzzleFlash } = buildWeaponMeshGroup(weaponId, skin, true);
  const spec = WEAPONS[weaponId];
  const sy = skin ? Math.max(0.78, Math.min(1.35, skin.shapeMod?.scaleY ?? 1)) : 1;

  if (weaponId === 'laser_sword') {
    group.rotation.x = -0.35;
    group.rotation.y = 0.2;
    return {
      group,
      muzzleFlash,
      opticCenterY: 0.06,
      hipPosition: new THREE.Vector3(0.28, -0.24, -0.38),
      adsPosition: new THREE.Vector3(0.12, -0.18, -0.32),
    };
  }

  if (spec?.category === 'Shotgun') {
    const sightTopMap: Partial<Record<WeaponId, number>> = {
      krm_glorious_blaze: 0.073,
      krm_262: 0.063,
      by15: 0.053,
      argus: 0.055,
      hs2126: 0.083,
    };
    const topSightY = (sightTopMap[weaponId] ?? 0.072) + (skin?.shapeMod?.style === 'cyber_rails' ? 0.008 : 0);
    // Position the shotgun front pin cleanly below center y=0 so the crosshair dot always rests over open target
    const adsY = -(topSightY * sy + 0.022);
    return {
      group,
      muzzleFlash,
      opticCenterY: topSightY * sy,
      hipPosition: new THREE.Vector3(0.24, -0.22, -0.45),
      adsPosition: new THREE.Vector3(0, adsY, -0.34),
    };
  }

  const sniperTopMap: Partial<Record<WeaponId, number>> = {
    three_line_rifle: 0.116,
    lw3_tundra: 0.127,
    locus: 0.125,
    hdr: 0.139,
    koshka: 0.13,
    outlaw: 0.118,
    rytec_amr: 0.141,
    dl_q33: 0.128,
    dl_q33_zealot: 0.128,
  };
  const scopeTopY = sniperTopMap[weaponId] ?? 0.13;
  // Keep sniper scope housing below center aiming line until full scope overlay engages
  const sniperAdsY = -(scopeTopY * sy + 0.024);

  return {
    group,
    muzzleFlash,
    opticCenterY: scopeTopY * sy,
    hipPosition: new THREE.Vector3(0.25, -0.23, -0.42),
    adsPosition: new THREE.Vector3(0, sniperAdsY, -0.3),
  };
}

export function evaluateInspectAnimation(
  skin: WeaponSkin | null | undefined,
  spec: WeaponSpec,
  progress01: number,
): { posX: number; posY: number; posZ: number; rotX: number; rotY: number; rotZ: number } {
  const p = Math.max(0, Math.min(1, progress01));
  const fallbackStyle = spec.isMelee
    ? 'blade_flourish'
    : spec.category === 'Sniper'
      ? 'tactical_check'
      : 'codm_tilt';
  const styleKey = skin?.inspectAnim?.style;
  const frames: WeaponSkinKeyframe[] =
    skin?.inspectAnim?.keyframes && skin.inspectAnim.keyframes.length >= 2
      ? skin.inspectAnim.keyframes
      : DEFAULT_INSPECT_KEYFRAMES[
          styleKey && styleKey !== 'custom_keyframes' && styleKey in DEFAULT_INSPECT_KEYFRAMES
            ? styleKey
            : fallbackStyle
        ];

  let prev = frames[0];
  let next = frames[frames.length - 1];
  for (let i = 0; i < frames.length - 1; i++) {
    if (p >= frames[i].t && p <= frames[i + 1].t) {
      prev = frames[i];
      next = frames[i + 1];
      break;
    }
  }

  const span = Math.max(0.0001, next.t - prev.t);
  const rawAlpha = Math.max(0, Math.min(1, (p - prev.t) / span));
  const alpha = rawAlpha * rawAlpha * (3 - 2 * rawAlpha);

  return {
    posX: THREE.MathUtils.lerp(prev.posX, next.posX, alpha),
    posY: THREE.MathUtils.lerp(prev.posY, next.posY, alpha),
    posZ: THREE.MathUtils.lerp(prev.posZ, next.posZ, alpha),
    rotX: THREE.MathUtils.lerp(prev.rotX, next.rotX, alpha),
    rotY: THREE.MathUtils.lerp(prev.rotY, next.rotY, alpha),
    rotZ: THREE.MathUtils.lerp(prev.rotZ, next.rotZ, alpha),
  };
}
