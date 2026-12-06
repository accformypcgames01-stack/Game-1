import * as THREE from 'three';
import { EliminationVictimReaction, OperatorSkin, PlayerSnapshot, TeamId, WeaponId } from './types';
import { buildWeaponMeshGroup } from './weaponModels';
import { DEFAULT_OPERATOR_SKIN, WEAPONS } from './weapons';

export interface OperatorRig {
  root: THREE.Group;
  bodyPivot: THREE.Group;
  headGroup: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  leftForearm: THREE.Group;
  rightForearm: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  leftKnee: THREE.Group;
  rightKnee: THREE.Group;
  capeMesh: THREE.Mesh | null;
  shadowDisc: THREE.Mesh;
  weaponMount: THREE.Group;
  currentWeaponId: WeaponId;
  currentSkinKey: string;
  muzzleFlash: THREE.Group | null;
  scopeGlint: THREE.Sprite;
  nameSprite: THREE.Sprite;
  showTagDefault: boolean;
  lastAnimPhase: number;
  flashTimer: number;
  ragdollTimer: number;
  wasAirborne: boolean;
  landTimer: number;
  deadReaction?: EliminationVictimReaction;
  disposables: Array<{ dispose: () => void }>;
}

function getSkinKey(skin?: OperatorSkin): string {
  if (!skin) return 'default';
  return `${skin.id}:${skin.primaryColor}:${skin.trimColor}:${skin.helmetStyle}:${skin.pattern}:${skin.hasCape}`;
}

function createSkinPatternTexture(
  pattern: OperatorSkin['pattern'],
  primaryHex: string,
  secondaryHex: string,
  trimHex: string,
): THREE.CanvasTexture | null {
  if (pattern === 'solid') return null;

  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = primaryHex;
  ctx.fillRect(0, 0, 64, 64);

  if (pattern === 'camo') {
    const blobs = [
      [6, 6, 20, 14],
      [34, 4, 24, 18],
      [14, 28, 26, 16],
      [42, 34, 20, 22],
      [4, 48, 22, 14],
    ];
    ctx.fillStyle = secondaryHex;
    blobs.forEach(([x, y, w, h]) => ctx.fillRect(x, y, w, h));
    ctx.fillStyle = trimHex;
    ctx.globalAlpha = 0.55;
    ctx.fillRect(24, 14, 14, 10);
    ctx.fillRect(8, 38, 12, 10);
    ctx.fillRect(46, 20, 10, 14);
    ctx.globalAlpha = 1;
  } else if (pattern === 'carbon') {
    ctx.fillStyle = secondaryHex;
    for (let y = 0; y < 64; y += 8) {
      for (let x = 0; x < 64; x += 8) {
        if (((x + y) / 8) % 2 === 0) {
          ctx.fillRect(x, y, 4, 4);
        }
      }
    }
    ctx.strokeStyle = trimHex;
    ctx.globalAlpha = 0.25;
    ctx.lineWidth = 1;
    ctx.strokeRect(2, 2, 60, 60);
    ctx.globalAlpha = 1;
  } else if (pattern === 'neon_trim') {
    ctx.strokeStyle = trimHex;
    ctx.lineWidth = 4;
    ctx.strokeRect(4, 4, 56, 56);
    ctx.beginPath();
    ctx.moveTo(0, 32);
    ctx.lineTo(64, 32);
    ctx.moveTo(32, 0);
    ctx.lineTo(32, 64);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function createNameTagSprite(name: string, subtitle: string, team: TeamId): THREE.Sprite {
  const canvas = document.createElement('canvas');
  canvas.width = 320;
  canvas.height = 84;
  const ctx = canvas.getContext('2d')!;

  ctx.clearRect(0, 0, 320, 84);
  ctx.fillStyle = team === 'red' ? '#f8fafc' : '#bae6fd';
  ctx.font = 'bold 26px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.shadowColor = 'rgba(0,0,0,0.75)';
  ctx.shadowBlur = 4;
  ctx.fillText(name.slice(0, 16), 160, 28);

  if (subtitle) {
    ctx.fillStyle = '#e2e8f0';
    ctx.font = '18px sans-serif';
    ctx.fillText(subtitle, 160, 56);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: true });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(1.65, 0.44, 1);
  sprite.position.set(0, 2.25, 0);
  return sprite;
}

function createScopeGlintSprite(): { sprite: THREE.Sprite; tex: THREE.CanvasTexture; mat: THREE.SpriteMaterial } {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
  grad.addColorStop(0, 'rgba(255, 255, 255, 1)');
  grad.addColorStop(0.25, 'rgba(251, 146, 60, 0.95)');
  grad.addColorStop(0.6, 'rgba(239, 68, 68, 0.45)');
  grad.addColorStop(1, 'rgba(239, 68, 68, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 64);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({
    map: tex,
    transparent: true,
    depthTest: true,
    blending: THREE.AdditiveBlending,
  });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(0.75, 0.75, 1);
  sprite.position.set(0.1, 1.52, -0.35);
  sprite.visible = false;
  return { sprite, tex, mat };
}

export function disposeOperatorRig(rig: OperatorRig) {
  rig.disposables.forEach((d) => d.dispose());
  rig.root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.geometry) mesh.geometry.dispose();
    if (mesh.material) {
      if (Array.isArray(mesh.material)) {
        mesh.material.forEach((m) => m.dispose());
      } else {
        mesh.material.dispose();
      }
    }
  });
}

/**
 * Builds the Civil War armored operator rig using either a custom OperatorSkin or team colors.
 */
export function buildOperatorRig(
  name: string,
  team: TeamId,
  showTag: boolean,
  weaponId: WeaponId = 'krm_glorious_blaze',
  subtitle = '',
  skin?: OperatorSkin,
): OperatorRig {
  const root = new THREE.Group();
  const bodyPivot = new THREE.Group();
  root.add(bodyPivot);
  const disposables: Array<{ dispose: () => void }> = [];

  const activeSkin: OperatorSkin = skin || {
    ...DEFAULT_OPERATOR_SKIN,
    primaryColor: team === 'blue' ? '#1d4ed8' : '#b91c1c',
    capeColor: team === 'blue' ? '#1e40af' : '#b91c1c',
  };

  const patternTex = createSkinPatternTexture(
    activeSkin.pattern,
    activeSkin.primaryColor,
    activeSkin.secondaryColor,
    activeSkin.trimColor,
  );
  if (patternTex) disposables.push(patternTex);

  const armorMat = new THREE.MeshStandardMaterial({
    color: patternTex ? 0xffffff : activeSkin.primaryColor,
    map: patternTex || null,
    roughness: activeSkin.roughness,
    metalness: activeSkin.metalness,
    emissive: new THREE.Color(activeSkin.emissiveColor),
    emissiveIntensity: activeSkin.emissiveIntensity * 0.28,
  });
  const darkMat = new THREE.MeshStandardMaterial({
    color: activeSkin.secondaryColor,
    roughness: Math.min(0.95, activeSkin.roughness + 0.22),
    metalness: activeSkin.metalness * 0.5,
  });
  const trimMat = new THREE.MeshStandardMaterial({
    color: activeSkin.trimColor,
    roughness: Math.max(0.15, activeSkin.roughness - 0.15),
    metalness: Math.min(0.95, activeSkin.metalness + 0.35),
    emissive: new THREE.Color(activeSkin.emissiveColor),
    emissiveIntensity: activeSkin.emissiveIntensity * 0.65,
  });
  const capeMat = new THREE.MeshStandardMaterial({
    color: activeSkin.capeColor,
    roughness: 0.72,
    metalness: 0.12,
  });
  const visorMat = new THREE.MeshStandardMaterial({
    color: activeSkin.visorColor,
    roughness: 0.18,
    metalness: 0.65,
    emissive: new THREE.Color(activeSkin.emissiveColor),
    emissiveIntensity: activeSkin.emissiveIntensity > 0.1 ? activeSkin.emissiveIntensity * 0.9 : 0.12,
  });
  const skinMat = new THREE.MeshStandardMaterial({
    color: activeSkin.skinColor,
    roughness: 0.75,
    metalness: 0.05,
  });
  disposables.push(armorMat, darkMat, trimMat, capeMat, visorMat, skinMat);

  // Articulated 2-Segment Legs (Thigh -> Knee/Shin -> Tactical Boot pivoted at hip y = 0.78)
  const buildLeg = (xOffset: number): { hip: THREE.Group; knee: THREE.Group } => {
    const hip = new THREE.Group();
    hip.position.set(xOffset, 0.78, 0);

    const thigh = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.39, 0.24), darkMat);
    thigh.position.y = -0.195;
    thigh.castShadow = true;
    const thighStripe = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.34, 0.25), armorMat);
    thighStripe.position.y = -0.19;
    hip.add(thigh, thighStripe);

    const knee = new THREE.Group();
    knee.position.set(0, -0.39, 0);
    const kneePad = new THREE.Mesh(new THREE.BoxGeometry(0.23, 0.12, 0.26), trimMat);
    kneePad.position.set(0, -0.01, -0.02);
    const shin = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.33, 0.22), darkMat);
    shin.position.y = -0.175;
    shin.castShadow = true;
    const shinGuard = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.26, 0.235), armorMat);
    shinGuard.position.set(0, -0.16, -0.01);
    const boot = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.11, 0.31), darkMat);
    boot.position.set(0, -0.335, -0.045);
    boot.castShadow = true;
    knee.add(kneePad, shin, shinGuard, boot);
    hip.add(knee);
    return { hip, knee };
  };

  const { hip: leftLeg, knee: leftKnee } = buildLeg(-0.145);
  const { hip: rightLeg, knee: rightKnee } = buildLeg(0.145);
  bodyPivot.add(leftLeg, rightLeg);

  // Armored Torso with Trim & Waist Belt
  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.66, 0.34), armorMat);
  torso.position.y = 1.11;
  torso.castShadow = true;
  bodyPivot.add(torso);

  const chestPlate = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.48, 0.37), trimMat);
  chestPlate.position.y = 1.14;
  bodyPivot.add(chestPlate);

  const innerChest = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.42, 0.38), armorMat);
  innerChest.position.y = 1.14;
  bodyPivot.add(innerChest);

  const waistTrim = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.08, 0.4), trimMat);
  waistTrim.position.y = 0.78;
  bodyPivot.add(waistTrim);

  // Flowing Cape pivoted at upper shoulders (optional)
  let capeMesh: THREE.Mesh | null = null;
  if (activeSkin.hasCape) {
    const capeGeo = new THREE.BoxGeometry(0.56, 0.88, 0.05);
    capeGeo.translate(0, -0.44, 0);
    capeMesh = new THREE.Mesh(capeGeo, capeMat);
    capeMesh.position.set(0, 1.38, 0.19);
    capeMesh.rotation.x = 0.14;
    capeMesh.castShadow = true;
    bodyPivot.add(capeMesh);
  }

  // Blocky Shoulder Pauldrons (optional)
  if (activeSkin.hasPauldrons) {
    const pauldronL = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.16, 0.38), armorMat);
    pauldronL.position.set(-0.4, 1.39, 0);
    pauldronL.castShadow = true;
    const pauldronR = pauldronL.clone();
    pauldronR.position.x = 0.4;
    const paulTrimL = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.04, 0.4), trimMat);
    paulTrimL.position.set(-0.4, 1.46, 0);
    const paulTrimR = paulTrimL.clone();
    paulTrimR.position.x = 0.4;
    bodyPivot.add(pauldronL, pauldronR, paulTrimL, paulTrimR);
  }

  // Head + Style Variants
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 1.46, 0);

  if (activeSkin.helmetStyle === 'full_helmet') {
    const helmet = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.4, 0.42), armorMat);
    helmet.position.y = 0.2;
    helmet.castShadow = true;
    const visorBand = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.12, 0.08), visorMat);
    visorBand.position.set(0, 0.23, -0.19);
    const crest = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.09, 0.44), trimMat);
    crest.position.set(0, 0.42, 0);
    headGroup.add(helmet, visorBand, crest);
  } else if (activeSkin.helmetStyle === 'hood') {
    const headMesh = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.34, 0.34), skinMat);
    headMesh.position.y = 0.18;
    const cowlTop = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.12, 0.42), capeMat);
    cowlTop.position.set(0, 0.36, 0.02);
    const cowlBack = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.38, 0.14), capeMat);
    cowlBack.position.set(0, 0.2, 0.16);
    const cowlL = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.36, 0.36), capeMat);
    cowlL.position.set(-0.18, 0.19, 0.02);
    const cowlR = cowlL.clone();
    cowlR.position.x = 0.18;
    const mask = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.14, 0.06), darkMat);
    mask.position.set(0, 0.1, -0.16);
    const eyes = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.055, 0.05), visorMat);
    eyes.position.set(0, 0.23, -0.165);
    headGroup.add(headMesh, cowlTop, cowlBack, cowlL, cowlR, mask, eyes);
  } else if (activeSkin.helmetStyle === 'cyber_crown') {
    const helmet = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.38, 0.38), armorMat);
    helmet.position.y = 0.19;
    helmet.castShadow = true;
    const cyberVisor = new THREE.Mesh(new THREE.BoxGeometry(0.39, 0.1, 0.09), visorMat);
    cyberVisor.position.set(0, 0.22, -0.17);
    const crownBase = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.06, 0.44), trimMat);
    crownBase.position.set(0, 0.41, 0);
    const hornL = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.18, 0.1), visorMat);
    hornL.position.set(-0.2, 0.49, -0.08);
    hornL.rotation.z = 0.22;
    const hornR = hornL.clone();
    hornR.position.x = 0.2;
    hornR.rotation.z = -0.22;
    headGroup.add(helmet, cyberVisor, crownBase, hornL, hornR);
  } else {
    // tactical_visor (default)
    const headMesh = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.36, 0.36), skinMat);
    headMesh.position.y = 0.18;
    headMesh.castShadow = true;

    const visor = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.085, 0.08), visorMat);
    visor.position.set(0, 0.23, -0.155);

    const mouth = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.035, 0.03), darkMat);
    mouth.position.set(0, 0.11, -0.175);

    headGroup.add(headMesh, visor, mouth);
  }
  bodyPivot.add(headGroup);

  // Two-Segment Articulated Arms (Shoulder -> Elbow/Forearm -> Glove + Weapon Mount)
  const leftArm = new THREE.Group();
  leftArm.position.set(-0.38, 1.32, 0);
  const lUpperArm = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.27, 0.17), armorMat);
  lUpperArm.position.set(0, -0.13, 0);
  lUpperArm.castShadow = true;
  const leftForearm = new THREE.Group();
  leftForearm.position.set(0, -0.26, 0);
  const lForearmMesh = new THREE.Mesh(new THREE.BoxGeometry(0.155, 0.25, 0.155), darkMat);
  lForearmMesh.position.set(0, -0.125, 0);
  lForearmMesh.castShadow = true;
  const lGlove = new THREE.Mesh(new THREE.BoxGeometry(0.165, 0.1, 0.165), trimMat);
  lGlove.position.set(0, -0.23, -0.01);
  leftForearm.add(lForearmMesh, lGlove);
  leftArm.add(lUpperArm, leftForearm);
  leftArm.rotation.set(-0.78, 0, -0.18);
  leftForearm.rotation.set(-0.75, 0, -0.35);
  bodyPivot.add(leftArm);

  const rightArm = new THREE.Group();
  rightArm.position.set(0.38, 1.32, 0);
  const rUpperArm = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.27, 0.17), armorMat);
  rUpperArm.position.set(0, -0.13, 0);
  rUpperArm.castShadow = true;
  const rightForearm = new THREE.Group();
  rightForearm.position.set(0, -0.26, 0);
  const rForearmMesh = new THREE.Mesh(new THREE.BoxGeometry(0.155, 0.25, 0.155), darkMat);
  rForearmMesh.position.set(0, -0.125, 0);
  rForearmMesh.castShadow = true;
  const rGlove = new THREE.Mesh(new THREE.BoxGeometry(0.165, 0.1, 0.165), trimMat);
  rGlove.position.set(0, -0.23, -0.01);
  rightForearm.add(rForearmMesh, rGlove);
  rightArm.add(rUpperArm, rightForearm);
  rightArm.rotation.set(-0.88, 0, 0.15);
  rightForearm.rotation.set(-0.62, 0, 0.22);

  const weaponMount = new THREE.Group();
  weaponMount.position.set(-0.18, -0.22, -0.18);
  weaponMount.rotation.x = 1.48;
  weaponMount.scale.setScalar(0.82);
  rightForearm.add(weaponMount);
  bodyPivot.add(rightArm);

  // Contact shadow disc
  const shadowDisc = new THREE.Mesh(
    new THREE.CircleGeometry(0.46, 16),
    new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.35, depthWrite: false }),
  );
  shadowDisc.rotation.x = -Math.PI / 2;
  shadowDisc.position.y = 0.02;
  root.add(shadowDisc);

  const nameSprite = createNameTagSprite(name, subtitle, team);
  nameSprite.visible = showTag;
  root.add(nameSprite);

  const glint = createScopeGlintSprite();
  disposables.push(glint.tex, glint.mat);
  bodyPivot.add(glint.sprite);

  const rig: OperatorRig = {
    root,
    bodyPivot,
    headGroup,
    leftArm,
    rightArm,
    leftForearm,
    rightForearm,
    leftLeg,
    rightLeg,
    leftKnee,
    rightKnee,
    capeMesh,
    shadowDisc,
    weaponMount,
    currentWeaponId: weaponId,
    currentSkinKey: getSkinKey(skin),
    muzzleFlash: null,
    scopeGlint: glint.sprite,
    nameSprite,
    showTagDefault: showTag,
    lastAnimPhase: 0,
    flashTimer: 0,
    ragdollTimer: 0,
    wasAirborne: false,
    landTimer: 0,
    disposables,
  };

  setOperatorWeapon(rig, weaponId);
  return rig;
}

export function setOperatorWeapon(rig: OperatorRig, weaponId: WeaponId) {
  while (rig.weaponMount.children.length > 0) {
    rig.weaponMount.remove(rig.weaponMount.children[0]);
  }
  rig.currentWeaponId = weaponId;
  const built = buildWeaponMeshGroup(weaponId, null, false);
  if (weaponId === 'laser_sword') {
    built.group.rotation.x = -0.5;
  } else {
    built.group.rotation.y = 0.35;
  }
  rig.weaponMount.add(built.group);
  rig.muzzleFlash = built.muzzleFlash;
}

export function updateOperatorRig(
  rig: OperatorRig,
  snap: PlayerSnapshot,
  dt: number,
  options?: {
    isFriendly?: boolean;
    teammateMarkers?: boolean;
    enemyScopeFlash?: boolean;
    ragdoll?: boolean;
  },
) {
  if (!snap.alive) {
    rig.scopeGlint.visible = false;
    rig.nameSprite.visible = false;
    const reaction = rig.deadReaction || 'ragdoll';
    if (reaction === 'vaporize') {
      if (rig.ragdollTimer < 0.34) {
        rig.ragdollTimer += dt;
        const p = Math.min(1, rig.ragdollTimer / 0.34);
        rig.root.visible = true;
        rig.bodyPivot.scale.setScalar(Math.max(0.05, 1 - p));
        rig.bodyPivot.position.y = p * 0.55;
      } else {
        rig.root.visible = false;
      }
    } else if (reaction === 'shatter') {
      if (rig.ragdollTimer < 0.14) {
        rig.ragdollTimer += dt;
        const p = Math.min(1, rig.ragdollTimer / 0.14);
        rig.root.visible = true;
        rig.bodyPivot.scale.setScalar(Math.max(0.05, 1 - p));
      } else {
        rig.root.visible = false;
      }
    } else if (reaction === 'ascend') {
      if (rig.ragdollTimer < 0.72) {
        rig.ragdollTimer += dt;
        const p = Math.min(1, rig.ragdollTimer / 0.72);
        rig.root.visible = true;
        rig.bodyPivot.position.y = p * 1.45;
        rig.bodyPivot.rotation.x = p * -0.45;
        rig.bodyPivot.scale.setScalar(Math.max(0.05, 1 - p * 0.92));
      } else {
        rig.root.visible = false;
      }
    } else if (reaction === 'sink') {
      if (rig.ragdollTimer < 0.55) {
        rig.ragdollTimer += dt;
        const p = Math.min(1, rig.ragdollTimer / 0.55);
        rig.root.visible = true;
        rig.bodyPivot.position.y = -p * 1.65;
        rig.bodyPivot.scale.setScalar(Math.max(0.05, 1 - p * 0.88));
      } else {
        rig.root.visible = false;
      }
    } else if (options?.ragdoll && rig.ragdollTimer < 0.75) {
      rig.ragdollTimer += dt;
      rig.root.visible = true;
      rig.bodyPivot.rotation.x = THREE.MathUtils.damp(rig.bodyPivot.rotation.x, -Math.PI / 2, 12, dt);
      rig.bodyPivot.position.y = THREE.MathUtils.damp(rig.bodyPivot.position.y, 0.25, 12, dt);
    } else {
      rig.root.visible = false;
    }
    return;
  }

  rig.deadReaction = undefined;
  rig.ragdollTimer = 0;
  rig.bodyPivot.scale.set(1, rig.bodyPivot.scale.y, 1);
  rig.root.visible = true;
  rig.nameSprite.visible =
    options?.isFriendly !== undefined
      ? Boolean(options.isFriendly && (options.teammateMarkers ?? true))
      : rig.showTagDefault;

  const isEnemySniperScoped =
    options?.isFriendly === false &&
    Boolean(options?.enemyScopeFlash) &&
    snap.isAds &&
    WEAPONS[snap.weaponId]?.category === 'Sniper';
  rig.scopeGlint.visible = isEnemySniperScoped;

  if (rig.currentWeaponId !== snap.weaponId) {
    setOperatorWeapon(rig, snap.weaponId);
  }

  rig.root.position.lerp(new THREE.Vector3(snap.x, snap.y, snap.z), Math.min(1, dt * 18));
  const currentYaw = rig.root.rotation.y;
  let diff = snap.yaw - currentYaw;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  rig.root.rotation.y = currentYaw + diff * Math.min(1, dt * 18);

  const horizSpeed = Math.hypot(snap.vx, snap.vz);
  const animSpeed =
    snap.stance === 'tac_sprint'
      ? horizSpeed * 2.45
      : snap.stance === 'sprint'
        ? horizSpeed * 2.2
        : horizSpeed > 0.45
          ? horizSpeed * 2.0
          : 1.4;
  rig.lastAnimPhase += dt * animSpeed;

  const isAirborne = snap.stance === 'air' || snap.vy > 0.65 || snap.vy < -1.1;
  if (rig.wasAirborne && !isAirborne) {
    rig.landTimer = 0.22;
  }
  rig.wasAirborne = isAirborne;
  if (rig.landTimer > 0) {
    rig.landTimer = Math.max(0, rig.landTimer - dt);
  }

  let targetY = 0;
  let targetRotX = 0;
  let targetRotY = 0;
  let targetRotZ = 0;

  let lHipX = 0;
  let lHipZ = 0;
  let lKneeX = 0.1;
  let rHipX = 0;
  let rHipZ = 0;
  let rKneeX = 0.1;

  const clampedPitch = THREE.MathUtils.clamp(snap.pitch, -0.75, 0.75);
  let lArmX = -0.76 + clampedPitch * 0.45;
  let lArmZ = -0.18;
  let lForearmX = -0.78;
  let lForearmZ = -0.35;
  let rArmX = -0.88 + clampedPitch * 0.68;
  let rArmY = 0;
  let rArmZ = 0.14;
  let rForearmX = -0.62;
  let capeX = 0.14;

  if (snap.stance === 'slide') {
    // Dynamic CODM baseball / tactical slide: low pelvis, leaned-back angled torso, extended lead leg & tucked trail knee
    targetY = -0.54;
    targetRotX = 0.56;
    targetRotY = -0.38;
    targetRotZ = 0.16;

    rHipX = -1.24;
    rHipZ = -0.08;
    rKneeX = 0.24;

    lHipX = 0.54;
    lHipZ = 0.22;
    lKneeX = 1.58;

    lArmX = 0.62;
    lArmZ = -0.48;
    lForearmX = -0.38;
    lForearmZ = -0.12;

    rArmX = -1.04 + clampedPitch * 0.6;
    rForearmX = -0.52;
    capeX = 0.64;
  } else if (snap.stance === 'air' || isAirborne) {
    // Clear CODM airborne / jump pose (tuck on ascent, brace on fall)
    const ascending = snap.vy >= -0.2;
    targetRotX = ascending ? -0.11 : -0.05;
    targetY = ascending ? 0.04 : -0.03;

    lHipX = ascending ? -0.76 : -0.44;
    lKneeX = ascending ? 1.18 : 0.74;
    rHipX = ascending ? 0.34 : -0.16;
    rKneeX = ascending ? 0.76 : 0.46;

    lArmX = ascending ? -1.05 : -0.78;
    lArmZ = -0.26;
    lForearmX = -0.82;
    rArmX = -0.96 + clampedPitch * 0.65;
    rForearmX = -0.65;
    capeX = ascending ? 0.52 : 0.82;
  } else if (snap.stance === 'prone') {
    targetY = 0.22;
    targetRotX = -Math.PI / 2 + 0.08;
    const crawl = horizSpeed > 0.35 ? Math.sin(rig.lastAnimPhase * 0.9) : 0;
    lHipX = crawl * 0.26;
    rHipX = -crawl * 0.26;
    lKneeX = Math.max(0.05, crawl * 0.35);
    rKneeX = Math.max(0.05, -crawl * 0.35);
    lArmX = -1.15 + crawl * 0.35;
    rArmX = -1.15 - crawl * 0.35;
    capeX = 0.08;
  } else if (snap.stance === 'crouch') {
    // Authentic bent-knee crouch without squashing character proportions
    targetY = -0.33;
    targetRotX = -0.14;
    const walkWave = horizSpeed > 0.35 ? Math.sin(rig.lastAnimPhase * 0.85) : 0;
    lHipX = -0.86 + walkWave * 0.32;
    lKneeX = 1.48 - walkWave * 0.22;
    rHipX = -0.68 - walkWave * 0.32;
    rKneeX = 1.34 + walkWave * 0.22;
    capeX = 0.24;
  } else if (snap.stance === 'tac_sprint') {
    const s = Math.sin(rig.lastAnimPhase);
    const c = Math.cos(rig.lastAnimPhase);
    targetRotX = -0.28;
    targetRotY = c * 0.07;
    targetY = Math.abs(s) * 0.068;

    lHipX = s * 0.92 - 0.1;
    lKneeX = Math.max(0.1, -s * 1.05 + 0.52);
    rHipX = -s * 0.92 - 0.1;
    rKneeX = Math.max(0.1, s * 1.05 + 0.52);

    // High-ready CODM tactical sprint weapon carry
    rArmX = -1.36;
    rArmY = 0.34;
    rArmZ = 0.22;
    rForearmX = -1.04;
    lArmX = -0.92 + c * 0.35;
    lArmZ = -0.22;
    lForearmX = -0.95;
    capeX = 0.72 + Math.sin(rig.lastAnimPhase * 2) * 0.14;
  } else if (snap.stance === 'sprint') {
    const s = Math.sin(rig.lastAnimPhase);
    const c = Math.cos(rig.lastAnimPhase);
    targetRotX = -0.19;
    targetRotY = c * 0.06;
    targetY = Math.abs(s) * 0.048;

    lHipX = s * 0.74 - 0.06;
    lKneeX = Math.max(0.08, -s * 0.88 + 0.42);
    rHipX = -s * 0.74 - 0.06;
    rKneeX = Math.max(0.08, s * 0.88 + 0.42);

    rArmX = -1.08 + c * 0.14;
    rArmY = 0.28;
    rForearmX = -0.78;
    lArmX = -0.82 - c * 0.24;
    lForearmX = -0.84;
    capeX = 0.5 + Math.sin(rig.lastAnimPhase * 2) * 0.1;
  } else if (horizSpeed > 0.45) {
    const s = Math.sin(rig.lastAnimPhase);
    const c = Math.cos(rig.lastAnimPhase);
    targetY = Math.abs(s) * 0.028;
    targetRotY = c * 0.04;
    lHipX = s * 0.52;
    lKneeX = Math.max(0.08, -s * 0.62 + 0.26);
    rHipX = -s * 0.52;
    rKneeX = Math.max(0.08, s * 0.62 + 0.26);
    capeX = 0.24 + Math.abs(s) * 0.1;
  } else {
    // Idle breathing + combat stance
    const breath = Math.sin(rig.lastAnimPhase * 1.3);
    targetY = breath * 0.01;
    lHipX = -0.1;
    lKneeX = 0.18;
    rHipX = 0.08;
    rKneeX = 0.14;
    capeX = 0.14 + breath * 0.025;
  }

  // Landing impact squash & knee recovery
  if (rig.landTimer > 0 && !isAirborne && snap.stance !== 'prone' && snap.stance !== 'slide') {
    const landWave = Math.sin((rig.landTimer / 0.22) * Math.PI);
    targetY -= landWave * 0.24;
    lHipX -= landWave * 0.48;
    rHipX -= landWave * 0.42;
    lKneeX += landWave * 0.78;
    rKneeX += landWave * 0.72;
    targetRotX -= landWave * 0.1;
  }

  const dampRate = snap.stance === 'slide' || isAirborne ? 18 : 15;
  rig.bodyPivot.position.y = THREE.MathUtils.damp(rig.bodyPivot.position.y, targetY, dampRate, dt);
  rig.bodyPivot.rotation.x = THREE.MathUtils.damp(rig.bodyPivot.rotation.x, targetRotX, dampRate, dt);
  rig.bodyPivot.rotation.y = THREE.MathUtils.damp(rig.bodyPivot.rotation.y, targetRotY, dampRate, dt);
  rig.bodyPivot.rotation.z = THREE.MathUtils.damp(rig.bodyPivot.rotation.z, targetRotZ, dampRate, dt);
  rig.bodyPivot.scale.set(1, THREE.MathUtils.damp(rig.bodyPivot.scale.y, 1, 14, dt), 1);

  rig.leftLeg.rotation.x = THREE.MathUtils.damp(rig.leftLeg.rotation.x, lHipX, dampRate, dt);
  rig.leftLeg.rotation.z = THREE.MathUtils.damp(rig.leftLeg.rotation.z, lHipZ, dampRate, dt);
  rig.leftKnee.rotation.x = THREE.MathUtils.damp(rig.leftKnee.rotation.x, lKneeX, dampRate, dt);
  rig.rightLeg.rotation.x = THREE.MathUtils.damp(rig.rightLeg.rotation.x, rHipX, dampRate, dt);
  rig.rightLeg.rotation.z = THREE.MathUtils.damp(rig.rightLeg.rotation.z, rHipZ, dampRate, dt);
  rig.rightKnee.rotation.x = THREE.MathUtils.damp(rig.rightKnee.rotation.x, rKneeX, dampRate, dt);

  rig.headGroup.rotation.x = THREE.MathUtils.damp(
    rig.headGroup.rotation.x,
    THREE.MathUtils.clamp(snap.pitch * 0.6, -0.6, 0.6),
    16,
    dt,
  );
  rig.leftArm.rotation.x = THREE.MathUtils.damp(rig.leftArm.rotation.x, lArmX, dampRate, dt);
  rig.leftArm.rotation.z = THREE.MathUtils.damp(rig.leftArm.rotation.z, lArmZ, dampRate, dt);
  rig.leftForearm.rotation.x = THREE.MathUtils.damp(rig.leftForearm.rotation.x, lForearmX, dampRate, dt);
  rig.leftForearm.rotation.z = THREE.MathUtils.damp(rig.leftForearm.rotation.z, lForearmZ, dampRate, dt);

  rig.rightArm.rotation.x = THREE.MathUtils.damp(rig.rightArm.rotation.x, rArmX, dampRate, dt);
  rig.rightArm.rotation.y = THREE.MathUtils.damp(rig.rightArm.rotation.y, rArmY, dampRate, dt);
  rig.rightArm.rotation.z = THREE.MathUtils.damp(rig.rightArm.rotation.z, rArmZ, dampRate, dt);
  rig.rightForearm.rotation.x = THREE.MathUtils.damp(rig.rightForearm.rotation.x, rForearmX, dampRate, dt);

  if (rig.capeMesh) {
    rig.capeMesh.rotation.x = THREE.MathUtils.damp(rig.capeMesh.rotation.x, capeX, 12, dt);
  }

  const airScale = isAirborne ? 0.72 : snap.stance === 'slide' ? 1.15 : 1.0;
  rig.shadowDisc.scale.setScalar(THREE.MathUtils.damp(rig.shadowDisc.scale.x, airScale, 12, dt));
  (rig.shadowDisc.material as THREE.MeshBasicMaterial).opacity = isAirborne ? 0.2 : 0.35;

  if (rig.muzzleFlash) {
    if (rig.flashTimer > 0) {
      rig.flashTimer -= dt;
      rig.muzzleFlash.visible = rig.flashTimer > 0;
      if (rig.muzzleFlash.visible) {
        rig.muzzleFlash.rotation.z = Math.random() * Math.PI * 2;
        rig.muzzleFlash.scale.setScalar(0.85 + Math.random() * 0.45);
      }
    } else {
      rig.muzzleFlash.visible = false;
    }
  }
}

export { getSkinKey };

