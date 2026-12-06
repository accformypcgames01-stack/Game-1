import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EliminationEffectManager } from './eliminationEffects';
import { ColliderMaterial, getMapDefinition } from './mapData';
import { createProceduralTextures, ProceduralTextureSet } from './textures';
import { EliminationEffectConfig, MapId, Vec3 } from './types';

interface TracerItem {
  mesh: THREE.Mesh;
  life: number;
  maxLife: number;
}

interface MuzzleFireItem {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
  startScale: number;
  endScale: number;
  startOpacity: number;
  gravity: number;
}

interface SparkItem {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
  gravity: number;
  fadeRate: number;
}

export class ArenaWorld {
  public scene: THREE.Scene;
  public textures: ProceduralTextureSet;
  public sunLight: THREE.DirectionalLight;
  public lobbyGroup: THREE.Group;
  public vsGroup: THREE.Group;
  public currentMapId: MapId = 'killhouse';

  private mapGroup: THREE.Group;
  private mapDisposables: Array<{ dispose: () => void }> = [];
  private tracers: TracerItem[] = [];
  private muzzleFires: MuzzleFireItem[] = [];
  private sparks: SparkItem[] = [];
  private tracerGeo: THREE.CylinderGeometry;
  private vaporGeo: THREE.CylinderGeometry;
  private shockwaveGeo: THREE.PlaneGeometry;
  private shockwaveTex: THREE.CanvasTexture;
  private fireballGeo: THREE.SphereGeometry;
  private sparkGeo: THREE.BoxGeometry;
  private dustGeo: THREE.DodecahedronGeometry;
  private sharedMaterials: Record<ColliderMaterial, THREE.MeshStandardMaterial>;
  private elimEffects = new EliminationEffectManager();
  private disposables: Array<{ dispose: () => void }> = [];
  private ammoBoxGroup: THREE.Group | null = null;
  private ammoBoxCrate: THREE.Group | null = null;
  private ammoBoxRing: THREE.Mesh | null = null;
  private ammoBoxBeam: THREE.Mesh | null = null;
  private ammoBoxDisposables: Array<{ dispose: () => void }> = [];
  private ammoBoxAnimTime = 0;

  constructor(renderer: THREE.WebGLRenderer, isSoftwareGl: boolean) {
    this.scene = new THREE.Scene();

    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const envTex = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environment = envTex;
    this.disposables.push(envTex);
    pmremGenerator.dispose();

    this.textures = createProceduralTextures(renderer);

    const hemi = new THREE.HemisphereLight(0xdbeafe, 0x5c636e, 0.85);
    hemi.position.set(0, 50, 0);
    this.scene.add(hemi);

    this.sunLight = new THREE.DirectionalLight(0xfff7e6, 1.75);
    this.sunLight.position.set(28, 48, 22);
    this.sunLight.castShadow = !isSoftwareGl;
    this.sunLight.shadow.mapSize.set(2048, 2048);
    this.sunLight.shadow.camera.near = 5;
    this.sunLight.shadow.camera.far = 130;
    const d = 44;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.0005;
    this.sunLight.shadow.normalBias = 0.02;
    this.scene.add(this.sunLight);

    const rimLight = new THREE.DirectionalLight(0x93c5fd, 0.5);
    rimLight.position.set(-32, 22, -28);
    this.scene.add(rimLight);

    this.tracerGeo = new THREE.CylinderGeometry(0.0045, 0.0045, 1, 5);
    this.tracerGeo.rotateX(Math.PI / 2);
    this.vaporGeo = new THREE.CylinderGeometry(0.009, 0.012, 1, 5, 1, true);
    this.vaporGeo.rotateX(Math.PI / 2);
    this.shockwaveGeo = new THREE.PlaneGeometry(0.24, 0.24);

    const ringCanvas = document.createElement('canvas');
    ringCanvas.width = 128;
    ringCanvas.height = 128;
    const rCtx = ringCanvas.getContext('2d')!;
    const rGrad = rCtx.createRadialGradient(64, 64, 24, 64, 64, 60);
    rGrad.addColorStop(0, 'rgba(255, 255, 255, 0)');
    rGrad.addColorStop(0.58, 'rgba(255, 255, 255, 0.06)');
    rGrad.addColorStop(0.76, 'rgba(255, 245, 225, 0.72)');
    rGrad.addColorStop(0.88, 'rgba(255, 230, 195, 0.35)');
    rGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
    rCtx.fillStyle = rGrad;
    rCtx.fillRect(0, 0, 128, 128);
    this.shockwaveTex = new THREE.CanvasTexture(ringCanvas);
    this.shockwaveTex.colorSpace = THREE.SRGBColorSpace;

    this.fireballGeo = new THREE.SphereGeometry(0.06, 7, 7);
    this.sparkGeo = new THREE.BoxGeometry(0.024, 0.024, 0.14);
    this.dustGeo = new THREE.DodecahedronGeometry(0.085, 0);
    this.disposables.push(
      this.tracerGeo,
      this.vaporGeo,
      this.shockwaveGeo,
      this.shockwaveTex,
      this.fireballGeo,
      this.sparkGeo,
      this.dustGeo,
    );

    this.sharedMaterials = {
      concrete: new THREE.MeshStandardMaterial({ map: this.textures.concrete, roughness: 0.85, metalness: 0.06 }),
      container_orange: new THREE.MeshStandardMaterial({ map: this.textures.containerOrange, roughness: 0.46, metalness: 0.55 }),
      container_teal: new THREE.MeshStandardMaterial({ map: this.textures.containerTeal, roughness: 0.46, metalness: 0.55 }),
      container_slate: new THREE.MeshStandardMaterial({ map: this.textures.containerSlate, roughness: 0.46, metalness: 0.55 }),
      container_red: new THREE.MeshStandardMaterial({ map: this.textures.containerRed, roughness: 0.46, metalness: 0.55 }),
      container_green: new THREE.MeshStandardMaterial({ map: this.textures.containerGreen, roughness: 0.46, metalness: 0.55 }),
      container_blue: new THREE.MeshStandardMaterial({ map: this.textures.containerBlue, roughness: 0.46, metalness: 0.55 }),
      container_yellow: new THREE.MeshStandardMaterial({ map: this.textures.containerYellow, roughness: 0.46, metalness: 0.55 }),
      wood: new THREE.MeshStandardMaterial({ map: this.textures.woodCrate, roughness: 0.82, metalness: 0.05 }),
      sandbag: new THREE.MeshStandardMaterial({ map: this.textures.sandbag, roughness: 0.94, metalness: 0.02 }),
      metal: new THREE.MeshStandardMaterial({ map: this.textures.steelGrate, roughness: 0.34, metalness: 0.78 }),
      saloon_wood: new THREE.MeshStandardMaterial({ map: this.textures.saloonWood, roughness: 0.86, metalness: 0.04 }),
      nuketown_blue: new THREE.MeshStandardMaterial({ map: this.textures.nuketownBlue, roughness: 0.7, metalness: 0.05 }),
      nuketown_yellow: new THREE.MeshStandardMaterial({ map: this.textures.nuketownYellow, roughness: 0.7, metalness: 0.05 }),
      bus_yellow: new THREE.MeshStandardMaterial({ map: this.textures.busYellow, roughness: 0.42, metalness: 0.35 }),
      rust_metal: new THREE.MeshStandardMaterial({ map: this.textures.rustMetal, roughness: 0.65, metalness: 0.6 }),
      brick: new THREE.MeshStandardMaterial({ map: this.textures.brickWall, roughness: 0.88, metalness: 0.04 }),
      hedge: new THREE.MeshStandardMaterial({ map: this.textures.hedgeGrass, roughness: 0.92, metalness: 0.02 }),
    };
    Object.values(this.sharedMaterials).forEach((m) => this.disposables.push(m));

    this.mapGroup = new THREE.Group();
    this.lobbyGroup = new THREE.Group();
    this.vsGroup = new THREE.Group();
    this.scene.add(this.mapGroup, this.lobbyGroup, this.vsGroup);

    this.buildLobbyAndVsStage();
    this.loadMap('killhouse');
  }

  private clearCurrentMap() {
    this.clearAmmoBox();
    while (this.mapGroup.children.length > 0) {
      this.mapGroup.remove(this.mapGroup.children[0]);
    }
    for (const d of this.mapDisposables) {
      d.dispose();
    }
    this.mapDisposables = [];
  }

  public loadMap(mapId: MapId) {
    this.clearCurrentMap();
    this.currentMapId = mapId;
    const map = getMapDefinition(mapId);

    this.scene.background = new THREE.Color(map.skyColor);
    this.scene.fog = new THREE.FogExp2(map.fogColor, map.fogDensity);
    this.sunLight.color.setHex(map.sunColor);

    // Outer Ground Apron
    const outerTex =
      map.groundStyle === 'desert_dust' || map.groundStyle === 'oil_sand'
        ? this.textures.oilSand
        : map.groundStyle === 'suburb_street'
          ? this.textures.hedgeGrass
          : this.textures.desertGround;
    const outerGeo = new THREE.PlaneGeometry(240, 240);
    outerGeo.rotateX(-Math.PI / 2);
    const outerMat = new THREE.MeshStandardMaterial({ map: outerTex, roughness: 0.92, metalness: 0.04 });
    const outerFloor = new THREE.Mesh(outerGeo, outerMat);
    outerFloor.position.y = -0.04;
    outerFloor.receiveShadow = true;
    this.mapGroup.add(outerFloor);
    this.mapDisposables.push(outerGeo, outerMat);

    // Playable Arena Ground
    const arenaW = map.halfWidth * 2 + 2;
    const arenaL = map.halfLength * 2 + 2;
    const floorGeo = new THREE.PlaneGeometry(arenaW, arenaL);
    floorGeo.rotateX(-Math.PI / 2);
    const mainFloorTex =
      map.groundStyle === 'desert_dust' || map.groundStyle === 'oil_sand'
        ? this.textures.oilSand
        : this.textures.asphalt;
    const floorMat = new THREE.MeshStandardMaterial({ map: mainFloorTex, roughness: 0.86, metalness: 0.05 });
    const arenaFloor = new THREE.Mesh(floorGeo, floorMat);
    arenaFloor.receiveShadow = true;
    this.mapGroup.add(arenaFloor);
    this.mapDisposables.push(floorGeo, floorMat);

    // Colliders -> 3D Meshes
    for (const box of map.boxes) {
      if (box.invisible) continue;
      const w = box.maxX - box.minX;
      const h = box.maxY - box.minY;
      const d = box.maxZ - box.minZ;
      const geo = new THREE.BoxGeometry(w, h, d);
      const mesh = new THREE.Mesh(geo, this.sharedMaterials[box.material] || this.sharedMaterials.concrete);
      mesh.position.set(
        (box.minX + box.maxX) / 2,
        (box.minY + box.maxY) / 2,
        (box.minZ + box.maxZ) / 2,
      );
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      this.mapGroup.add(mesh);
      this.mapDisposables.push(geo);
    }

    // Ramps -> 3D Meshes
    for (const ramp of map.ramps) {
      const width = ramp.maxX - ramp.minX;
      const run = ramp.maxZ - ramp.minZ;
      const rise = ramp.endY - ramp.startY;
      const length = Math.hypot(run, rise);
      const angle = Math.atan2(rise, run);
      const rampGeo = new THREE.BoxGeometry(width, 0.16, length);
      const mat =
        ramp.material === 'wood'
          ? this.sharedMaterials.saloon_wood
          : ramp.material === 'rust_metal'
            ? this.sharedMaterials.rust_metal
            : this.sharedMaterials.metal;
      const rampMesh = new THREE.Mesh(rampGeo, mat);
      rampMesh.position.set(
        (ramp.minX + ramp.maxX) / 2,
        (ramp.startY + ramp.endY) / 2 - 0.07,
        (ramp.minZ + ramp.maxZ) / 2,
      );
      rampMesh.rotation.x = -angle;
      rampMesh.castShadow = true;
      rampMesh.receiveShadow = true;
      this.mapGroup.add(rampMesh);
      this.mapDisposables.push(rampGeo);
    }

    this.addMapLandmarks(mapId, arenaL);
  }

  private addMapLandmarks(mapId: MapId, arenaL: number) {
    if (mapId === 'killhouse') {
      // Yellow center lane line & 4 floodlight poles
      const stripeGeo = new THREE.PlaneGeometry(0.28, arenaL - 4);
      stripeGeo.rotateX(-Math.PI / 2);
      const stripeMat = new THREE.MeshBasicMaterial({ color: 0xeab308 });
      const stripe = new THREE.Mesh(stripeGeo, stripeMat);
      stripe.position.y = 0.015;
      this.mapGroup.add(stripe);
      this.mapDisposables.push(stripeGeo, stripeMat);

      const poleMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.4, metalness: 0.7 });
      const bulbMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, emissive: 0xe2e8f0, emissiveIntensity: 0.9 });
      const poleGeo = new THREE.CylinderGeometry(0.08, 0.1, 6.2, 8);
      const headGeo = new THREE.BoxGeometry(0.7, 0.14, 0.28);
      for (const [px, pz] of [
        [-14, -22],
        [14, -22],
        [-14, 22],
        [14, 22],
      ]) {
        const p = new THREE.Mesh(poleGeo, poleMat);
        p.position.set(px, 3.1, pz);
        p.castShadow = true;
        const h = new THREE.Mesh(headGeo, bulbMat);
        h.position.set(px, 6.2, pz);
        this.mapGroup.add(p, h);
      }
      this.mapDisposables.push(poleMat, bulbMat, poleGeo, headGeo);
    } else if (mapId === 'shipment') {
      // Dockyard safety lane lines + overhead container gantry cranes outside wall
      const lineMat = new THREE.MeshBasicMaterial({ color: 0xfacc15 });
      const lineGeo = new THREE.PlaneGeometry(0.22, 36);
      lineGeo.rotateX(-Math.PI / 2);
      const l1 = new THREE.Mesh(lineGeo, lineMat);
      l1.position.y = 0.015;
      const l2 = new THREE.Mesh(lineGeo, lineMat);
      l2.rotation.y = Math.PI / 2;
      l2.position.y = 0.015;
      this.mapGroup.add(l1, l2);

      const craneGeo = new THREE.BoxGeometry(1.4, 14, 1.4);
      const craneMat = new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.5, metalness: 0.6 });
      for (const [cx, cz] of [
        [-23, -18],
        [23, 18],
      ]) {
        const m = new THREE.Mesh(craneGeo, craneMat);
        m.position.set(cx, 7, cz);
        this.mapGroup.add(m);
      }
      this.mapDisposables.push(lineMat, lineGeo, craneGeo, craneMat);
    } else if (mapId === 'saloon') {
      // Iconic "SALOON" rooftop sign & stagecoach wagon wheels
      const signCanvas = document.createElement('canvas');
      signCanvas.width = 512;
      signCanvas.height = 128;
      const ctx = signCanvas.getContext('2d')!;
      ctx.fillStyle = '#4e2c16';
      ctx.fillRect(0, 0, 512, 128);
      ctx.strokeStyle = '#d97706';
      ctx.lineWidth = 8;
      ctx.strokeRect(8, 8, 496, 112);
      ctx.fillStyle = '#fde68a';
      ctx.font = 'bold 76px serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('SALOON', 256, 66);

      const signTex = new THREE.CanvasTexture(signCanvas);
      signTex.colorSpace = THREE.SRGBColorSpace;
      const signGeo = new THREE.BoxGeometry(0.35, 1.8, 7.6);
      const signMat = new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.7 });
      const signMesh = new THREE.Mesh(signGeo, signMat);
      signMesh.position.set(-14.9, 6.9, 0);
      this.mapGroup.add(signMesh);

      // Wagon wheels
      const wheelGeo = new THREE.CylinderGeometry(0.55, 0.55, 0.16, 12);
      wheelGeo.rotateX(Math.PI / 2);
      const wheelMat = new THREE.MeshStandardMaterial({ color: 0x3b2314, roughness: 0.9 });
      for (const [wx, wz] of [
        [-2.0, -1.6],
        [2.0, -1.6],
        [-2.0, 1.6],
        [2.0, 1.6],
      ]) {
        const w = new THREE.Mesh(wheelGeo, wheelMat);
        w.position.set(wx, 0.55, wz);
        this.mapGroup.add(w);
      }
      this.mapDisposables.push(signTex, signGeo, signMat, wheelGeo, wheelMat);
    } else if (mapId === 'nuketown') {
      // Green lawns on flanks + dashed yellow road stripes + school bus wheels + Nuketown Sign
      const lawnGeo = new THREE.PlaneGeometry(14, 58);
      lawnGeo.rotateX(-Math.PI / 2);
      const lawnMat = new THREE.MeshStandardMaterial({ map: this.textures.hedgeGrass, roughness: 0.92 });
      const lawnW = new THREE.Mesh(lawnGeo, lawnMat);
      lawnW.position.set(-16.5, 0.01, 0);
      lawnW.receiveShadow = true;
      const lawnE = new THREE.Mesh(lawnGeo, lawnMat);
      lawnE.position.set(16.5, 0.01, 0);
      lawnE.receiveShadow = true;
      this.mapGroup.add(lawnW, lawnE);

      const dashGeo = new THREE.PlaneGeometry(0.25, 2.2);
      dashGeo.rotateX(-Math.PI / 2);
      const dashMat = new THREE.MeshBasicMaterial({ color: 0xfacc15 });
      for (let z = -14; z <= 14; z += 5) {
        const dash = new THREE.Mesh(dashGeo, dashMat);
        dash.position.set(0, 0.015, z);
        this.mapGroup.add(dash);
      }

      // School bus front hood + wheels
      const wheelGeo = new THREE.CylinderGeometry(0.45, 0.45, 0.3, 12);
      wheelGeo.rotateX(Math.PI / 2);
      const wheelMat = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.85 });
      for (const [wx, wz] of [
        [-8.0, -2.1],
        [-3.0, -2.1],
        [-8.0, 1.6],
        [-3.0, 1.6],
      ]) {
        const w = new THREE.Mesh(wheelGeo, wheelMat);
        w.position.set(wx, 0.45, wz);
        this.mapGroup.add(w);
      }

      const signCanvas = document.createElement('canvas');
      signCanvas.width = 256;
      signCanvas.height = 128;
      const ctx = signCanvas.getContext('2d')!;
      ctx.fillStyle = '#0f766e';
      ctx.fillRect(0, 0, 256, 128);
      ctx.strokeStyle = '#fde047';
      ctx.lineWidth = 6;
      ctx.strokeRect(6, 6, 244, 116);
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 34px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('NUKETOWN', 128, 72);
      const signTex = new THREE.CanvasTexture(signCanvas);
      signTex.colorSpace = THREE.SRGBColorSpace;
      const signGeo = new THREE.PlaneGeometry(1.9, 0.95);
      const signMat = new THREE.MeshBasicMaterial({ map: signTex, side: THREE.DoubleSide });
      const signMesh = new THREE.Mesh(signGeo, signMat);
      signMesh.position.set(0, 0.9, 4.65);
      this.mapGroup.add(signMesh);

      this.mapDisposables.push(lawnGeo, lawnMat, dashGeo, dashMat, wheelGeo, wheelMat, signTex, signGeo, signMat);
    } else if (mapId === 'rust') {
      // Towering Derrick Cross-Beams & Top Oil Flare
      const beamGeo = new THREE.BoxGeometry(0.22, 6.4, 0.22);
      const beamMat = this.sharedMaterials.rust_metal;
      for (let i = 0; i < 4; i++) {
        const b = new THREE.Mesh(beamGeo, beamMat);
        const angle = (i * Math.PI) / 2;
        b.position.set(Math.cos(angle) * 2.1, 7.1, Math.sin(angle) * 2.1);
        b.rotation.z = Math.cos(angle) * 0.35;
        b.rotation.x = -Math.sin(angle) * 0.35;
        this.mapGroup.add(b);
      }
      const flameGeo = new THREE.ConeGeometry(0.65, 1.5, 8);
      const flameMat = new THREE.MeshBasicMaterial({ color: 0xf97316 });
      const flame = new THREE.Mesh(flameGeo, flameMat);
      flame.position.set(0, 11.2, 0);
      this.mapGroup.add(flame);
      this.mapDisposables.push(beamGeo, flameGeo, flameMat);
    }
  }

  private buildLobbyAndVsStage() {
    const padGeo = new THREE.BoxGeometry(2.5, 0.18, 2.5);
    const padMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.65, metalness: 0.25 });
    const leftPad = new THREE.Mesh(padGeo, padMat);
    leftPad.position.set(-2.3, 0.09, 28.5);
    leftPad.receiveShadow = true;
    leftPad.castShadow = true;

    const rightPad = new THREE.Mesh(padGeo, padMat);
    rightPad.position.set(2.3, 0.09, 28.5);
    rightPad.receiveShadow = true;
    rightPad.castShadow = true;

    const vsCanvas = document.createElement('canvas');
    vsCanvas.width = 256;
    vsCanvas.height = 128;
    const ctx = vsCanvas.getContext('2d')!;
    ctx.font = 'bold 88px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#2563eb';
    ctx.fillText('V', 92, 66);
    ctx.fillStyle = '#ef4444';
    ctx.fillText('S', 164, 66);
    const vsTex = new THREE.CanvasTexture(vsCanvas);
    vsTex.colorSpace = THREE.SRGBColorSpace;
    const vsSprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: vsTex, transparent: true }));
    vsSprite.scale.set(2.2, 1.1, 1);
    vsSprite.position.set(0, 1.65, 28.5);

    this.vsGroup.add(leftPad, rightPad, vsSprite);
    this.vsGroup.visible = false;
    this.disposables.push(padGeo, padMat, vsTex);
  }

  public spawnTracer(
    origin: Vec3,
    hitPoint: Vec3,
    colorHex: number,
    impactNormal?: Vec3,
    isShotgun = false,
  ) {
    const start = new THREE.Vector3(origin.x, origin.y, origin.z);
    const end = new THREE.Vector3(hitPoint.x, hitPoint.y, hitPoint.z);
    const dirVec = end.clone().sub(start);
    const dist = dirVec.length();
    if (dist < 0.25) return;
    dirVec.normalize();

    const mat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.62,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(this.tracerGeo, mat);
    mesh.scale.set(1, 1, dist);
    mesh.position.copy(start).lerp(end, 0.5);
    mesh.lookAt(end);
    this.scene.add(mesh);
    this.tracers.push({ mesh, life: 0.085, maxLife: 0.085 });

    if (isShotgun) {
      const pelletSpread = 0.045;
      const pelletReach = Math.min(dist, 18);
      for (let i = 0; i < 4; i++) {
        const pDir = dirVec
          .clone()
          .add(
            new THREE.Vector3(
              (Math.random() - 0.5) * pelletSpread,
              (Math.random() - 0.5) * pelletSpread,
              (Math.random() - 0.5) * pelletSpread,
            ),
          )
          .normalize();
        const pEnd = start.clone().addScaledVector(pDir, pelletReach);
        const pMat = new THREE.MeshBasicMaterial({
          color: new THREE.Color(0xfff1c4).lerp(new THREE.Color(colorHex), 0.45),
          transparent: true,
          opacity: 0.48,
          depthWrite: false,
        });
        const pMesh = new THREE.Mesh(this.tracerGeo, pMat);
        pMesh.scale.set(0.55, 0.55, pelletReach);
        pMesh.position.copy(start).lerp(pEnd, 0.5);
        pMesh.lookAt(pEnd);
        this.scene.add(pMesh);
        this.tracers.push({ mesh: pMesh, life: 0.065, maxLife: 0.065 });
      }
    }

    if (impactNormal) {
      this.spawnImpactSparks(hitPoint, impactNormal);
    }
  }

  public spawnLocalMuzzleBurst(_origin: Vec3, _dir: Vec3, _colorHex: number, _isShotgun = false, _isAds = false) {
    // Disabled near-camera local muzzle bursts so no flash/sparks obstruct the center screen
    return;
  }

  public spawnMuzzleFire(origin: Vec3, dir: Vec3, colorHex: number, isShotgun = false) {
    const dirVec = new THREE.Vector3(dir.x, dir.y, dir.z);
    if (dirVec.lengthSq() < 0.001) dirVec.set(0, 0, -1);
    dirVec.normalize();

    const basePos = new THREE.Vector3(origin.x, origin.y, origin.z);
    const emberCount = isShotgun ? 3 : 2;
    for (let i = 0; i < emberCount; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: i === 0 ? 0xfef08a : colorHex,
        transparent: true,
        opacity: 0.78,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      const mesh = new THREE.Mesh(this.sparkGeo, mat);
      mesh.position.copy(basePos);
      const vel = dirVec
        .clone()
        .multiplyScalar(2.4 + Math.random() * 1.4)
        .add(new THREE.Vector3((Math.random() - 0.5) * 0.8, (Math.random() - 0.5) * 0.8, (Math.random() - 0.5) * 0.8));
      mesh.lookAt(basePos.clone().add(vel));
      mesh.scale.set(0.45, 0.45, 0.45);
      const life = 0.055;
      this.scene.add(mesh);
      this.sparks.push({ mesh, vel, life, maxLife: life, gravity: 2.0, fadeRate: 0.78 });
    }
  }

  public spawnDustPuff(point: Vec3, count = 3, spread = 1.6) {
    for (let i = 0; i < count; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: i % 2 === 0 ? 0xd6d3d1 : 0xa8a29e,
        transparent: true,
        opacity: 0.44,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(this.dustGeo, mat);
      mesh.position.set(
        point.x + (Math.random() - 0.5) * 0.35,
        point.y + 0.08 + Math.random() * 0.12,
        point.z + (Math.random() - 0.5) * 0.35,
      );
      mesh.scale.setScalar(0.85 + Math.random() * 0.65);
      const vel = new THREE.Vector3(
        (Math.random() - 0.5) * spread,
        0.55 + Math.random() * 0.85,
        (Math.random() - 0.5) * spread,
      );
      this.scene.add(mesh);
      this.sparks.push({ mesh, vel, life: 0.34, maxLife: 0.34, gravity: -0.6, fadeRate: 0.44 });
    }
  }

  public spawnImpactSparks(point: Vec3, normal?: Vec3) {
    const baseVel = normal
      ? new THREE.Vector3(normal.x, normal.y, normal.z).multiplyScalar(3.2)
      : new THREE.Vector3(0, 2.2, 0);

    for (let i = 0; i < 4; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: i % 2 === 0 ? 0xfbbf24 : 0xf8fafc,
        transparent: true,
        opacity: 0.9,
      });
      const mesh = new THREE.Mesh(this.sparkGeo, mat);
      mesh.position.set(point.x, point.y, point.z);
      const vel = baseVel
        .clone()
        .add(new THREE.Vector3((Math.random() - 0.5) * 4, Math.random() * 3, (Math.random() - 0.5) * 4));
      this.scene.add(mesh);
      this.sparks.push({ mesh, vel, life: 0.24, maxLife: 0.24, gravity: 12, fadeRate: 0.9 });
    }
  }

  public spawnEliminationEffect(pos: Vec3, effect: EliminationEffectConfig) {
    this.elimEffects.spawn(this.scene, pos, effect);
  }

  public clearAmmoBox() {
    if (this.ammoBoxGroup) {
      this.scene.remove(this.ammoBoxGroup);
      this.ammoBoxGroup = null;
    }
    this.ammoBoxCrate = null;
    this.ammoBoxRing = null;
    this.ammoBoxBeam = null;
    for (const d of this.ammoBoxDisposables) {
      d.dispose();
    }
    this.ammoBoxDisposables = [];
  }

  public setAmmoBox(pos: Vec3 | null) {
    this.clearAmmoBox();
    if (!pos) return;

    this.ammoBoxAnimTime = 0;
    const root = new THREE.Group();
    root.position.set(pos.x, pos.y, pos.z);

    // Pulsing emerald/amber ground ring
    const ringGeo = new THREE.RingGeometry(0.68, 0.94, 32);
    ringGeo.rotateX(-Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0x34d399,
      transparent: true,
      opacity: 0.72,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.position.y = 0.03;
    root.add(ring);

    // Subtle vertical tactical beacon beam
    const beamGeo = new THREE.CylinderGeometry(0.18, 0.45, 3.6, 16, 1, true);
    const beamMat = new THREE.MeshBasicMaterial({
      color: 0x10b981,
      transparent: true,
      opacity: 0.18,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const beam = new THREE.Mesh(beamGeo, beamMat);
    beam.position.y = 1.8;
    root.add(beam);

    // Detailed military tactical ammo crate
    const crate = new THREE.Group();
    crate.position.y = 0.24;

    const bodyGeo = new THREE.BoxGeometry(0.76, 0.38, 0.48);
    const bodyMat = new THREE.MeshStandardMaterial({
      color: 0x2f3e2e,
      roughness: 0.55,
      metalness: 0.35,
    });
    const body = new THREE.Mesh(bodyGeo, bodyMat);
    body.castShadow = true;
    body.receiveShadow = true;
    crate.add(body);

    const lidGeo = new THREE.BoxGeometry(0.8, 0.09, 0.52);
    const lidMat = new THREE.MeshStandardMaterial({
      color: 0x3d513b,
      roughness: 0.48,
      metalness: 0.42,
    });
    const lid = new THREE.Mesh(lidGeo, lidMat);
    lid.position.y = 0.21;
    lid.castShadow = true;
    crate.add(lid);

    // Brass / Amber ammo stripe & latches
    const bandGeo = new THREE.BoxGeometry(0.78, 0.07, 0.5);
    const bandMat = new THREE.MeshStandardMaterial({
      color: 0xf59e0b,
      emissive: 0xd97706,
      emissiveIntensity: 0.45,
      roughness: 0.3,
      metalness: 0.65,
    });
    const band = new THREE.Mesh(bandGeo, bandMat);
    band.position.y = 0.04;
    crate.add(band);

    // Glowing '+' Cross emblem on top
    const crossHGeo = new THREE.BoxGeometry(0.26, 0.03, 0.08);
    const crossVGeo = new THREE.BoxGeometry(0.08, 0.03, 0.26);
    const crossMat = new THREE.MeshBasicMaterial({ color: 0x6ee7b7 });
    const crossH = new THREE.Mesh(crossHGeo, crossMat);
    crossH.position.y = 0.265;
    const crossV = new THREE.Mesh(crossVGeo, crossMat);
    crossV.position.y = 0.265;
    crate.add(crossH, crossV);

    root.add(crate);
    this.scene.add(root);

    this.ammoBoxGroup = root;
    this.ammoBoxCrate = crate;
    this.ammoBoxRing = ring;
    this.ammoBoxBeam = beam;
    this.ammoBoxDisposables.push(
      ringGeo,
      ringMat,
      beamGeo,
      beamMat,
      bodyGeo,
      bodyMat,
      lidGeo,
      lidMat,
      bandGeo,
      bandMat,
      crossHGeo,
      crossVGeo,
      crossMat,
    );
  }

  public clearEffects() {
    this.clearAmmoBox();
    this.elimEffects.clearAll();
    for (const t of this.tracers) {
      this.scene.remove(t.mesh);
      (t.mesh.material as THREE.Material).dispose();
    }
    this.tracers = [];
    for (const f of this.muzzleFires) {
      this.scene.remove(f.mesh);
      (f.mesh.material as THREE.Material).dispose();
    }
    this.muzzleFires = [];
    for (const s of this.sparks) {
      this.scene.remove(s.mesh);
      (s.mesh.material as THREE.Material).dispose();
    }
    this.sparks = [];
  }

  public updateEffects(dt: number) {
    for (let i = this.tracers.length - 1; i >= 0; i--) {
      const t = this.tracers[i];
      t.life -= dt;
      if (t.life <= 0) {
        this.scene.remove(t.mesh);
        (t.mesh.material as THREE.Material).dispose();
        this.tracers.splice(i, 1);
      } else {
        (t.mesh.material as THREE.MeshBasicMaterial).opacity = (t.life / t.maxLife) * 0.88;
      }
    }

    for (let i = this.muzzleFires.length - 1; i >= 0; i--) {
      const f = this.muzzleFires[i];
      f.life -= dt;
      if (f.life <= 0) {
        this.scene.remove(f.mesh);
        (f.mesh.material as THREE.Material).dispose();
        this.muzzleFires.splice(i, 1);
      } else {
        const p = 1 - f.life / f.maxLife;
        f.vel.y -= f.gravity * dt;
        f.mesh.position.addScaledVector(f.vel, dt);
        const sc = THREE.MathUtils.lerp(f.startScale, f.endScale, p);
        f.mesh.scale.setScalar(sc);
        (f.mesh.material as THREE.MeshBasicMaterial).opacity = (1 - p) * f.startOpacity;
      }
    }

    for (let i = this.sparks.length - 1; i >= 0; i--) {
      const s = this.sparks[i];
      s.life -= dt;
      if (s.life <= 0) {
        this.scene.remove(s.mesh);
        (s.mesh.material as THREE.Material).dispose();
        this.sparks.splice(i, 1);
      } else {
        s.vel.y -= s.gravity * dt;
        s.mesh.position.addScaledVector(s.vel, dt);
        (s.mesh.material as THREE.MeshBasicMaterial).opacity = (s.life / s.maxLife) * s.fadeRate;
      }
    }

    if (this.ammoBoxGroup && this.ammoBoxCrate && this.ammoBoxRing && this.ammoBoxBeam) {
      this.ammoBoxAnimTime += dt;
      const t = this.ammoBoxAnimTime;
      this.ammoBoxCrate.position.y = 0.25 + Math.sin(t * 3.1) * 0.06;
      this.ammoBoxCrate.rotation.y += dt * 1.15;
      const pulse = 0.92 + Math.sin(t * 4.5) * 0.12;
      this.ammoBoxRing.scale.set(pulse, pulse, 1);
      (this.ammoBoxRing.material as THREE.MeshBasicMaterial).opacity = 0.55 + Math.sin(t * 4.5) * 0.22;
      (this.ammoBoxBeam.material as THREE.MeshBasicMaterial).opacity = 0.14 + Math.sin(t * 3.2) * 0.06;
    }

    this.elimEffects.update(dt);
  }

  public dispose() {
    this.clearAmmoBox();
    this.clearCurrentMap();
    this.elimEffects.dispose();
    this.textures.dispose();
    for (const d of this.disposables) {
      d.dispose();
    }
  }
}
