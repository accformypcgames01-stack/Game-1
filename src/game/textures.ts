import * as THREE from 'three';

export interface ProceduralTextureSet {
  asphalt: THREE.CanvasTexture;
  concrete: THREE.CanvasTexture;
  containerOrange: THREE.CanvasTexture;
  containerTeal: THREE.CanvasTexture;
  containerSlate: THREE.CanvasTexture;
  containerRed: THREE.CanvasTexture;
  containerGreen: THREE.CanvasTexture;
  containerBlue: THREE.CanvasTexture;
  containerYellow: THREE.CanvasTexture;
  woodCrate: THREE.CanvasTexture;
  sandbag: THREE.CanvasTexture;
  steelGrate: THREE.CanvasTexture;
  desertGround: THREE.CanvasTexture;
  saloonWood: THREE.CanvasTexture;
  nuketownBlue: THREE.CanvasTexture;
  nuketownYellow: THREE.CanvasTexture;
  busYellow: THREE.CanvasTexture;
  rustMetal: THREE.CanvasTexture;
  brickWall: THREE.CanvasTexture;
  hedgeGrass: THREE.CanvasTexture;
  oilSand: THREE.CanvasTexture;
  dispose: () => void;
}

function finalizeTexture(
  canvas: HTMLCanvasElement,
  anisotropy: number,
  repeatX = 1,
  repeatY = 1,
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return tex;
}

function addNoise(ctx: CanvasRenderingContext2D, w: number, h: number, intensity: number) {
  const img = ctx.getImageData(0, 0, w, h);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const n = (Math.random() - 0.5) * intensity;
    d[i] = Math.max(0, Math.min(255, d[i] + n));
    d[i + 1] = Math.max(0, Math.min(255, d[i + 1] + n));
    d[i + 2] = Math.max(0, Math.min(255, d[i + 2] + n));
  }
  ctx.putImageData(img, 0, 0);
}

function makeAsphaltCanvas(): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#474c52';
  ctx.fillRect(0, 0, 512, 512);

  ctx.strokeStyle = 'rgba(28, 32, 38, 0.35)';
  ctx.lineWidth = 2;
  for (let i = 0; i <= 512; i += 128) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, 512);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(512, i);
    ctx.stroke();
  }

  addNoise(ctx, 512, 512, 34);
  return c;
}

function makeConcreteCanvas(): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#6c727a';
  ctx.fillRect(0, 0, 256, 256);

  ctx.strokeStyle = 'rgba(35, 39, 44, 0.45)';
  ctx.lineWidth = 3;
  for (let x = 0; x < 256; x += 64) {
    for (let y = 0; y < 256; y += 64) {
      ctx.strokeRect(x, y, 64, 64);
    }
  }

  ctx.fillStyle = '#d4b41c';
  ctx.fillRect(0, 178, 256, 12);

  addNoise(ctx, 256, 256, 20);
  return c;
}

function makeContainerCanvas(baseHex: string, darkHex: string, lightHex: string): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 256, 256);

  for (let x = 0; x < 256; x += 16) {
    ctx.fillStyle = darkHex;
    ctx.fillRect(x, 0, 6, 256);
    ctx.fillStyle = lightHex;
    ctx.fillRect(x + 6, 0, 4, 256);
  }

  ctx.fillStyle = darkHex;
  ctx.fillRect(0, 0, 256, 14);
  ctx.fillRect(0, 242, 256, 14);

  addNoise(ctx, 256, 256, 16);
  return c;
}

function makeWoodCrateCanvas(): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#9e6f40';
  ctx.fillRect(0, 0, 256, 256);

  ctx.strokeStyle = '#604022';
  ctx.lineWidth = 4;
  for (let y = 0; y < 256; y += 64) {
    ctx.strokeRect(0, y, 256, 64);
  }
  ctx.fillStyle = '#754e2a';
  ctx.fillRect(0, 0, 256, 22);
  ctx.fillRect(0, 234, 256, 22);
  ctx.fillRect(0, 0, 22, 256);
  ctx.fillRect(234, 0, 22, 256);

  ctx.beginPath();
  ctx.moveTo(22, 22);
  ctx.lineTo(234, 234);
  ctx.lineWidth = 18;
  ctx.strokeStyle = '#7b532f';
  ctx.stroke();

  addNoise(ctx, 256, 256, 22);
  return c;
}

function makeSaloonWoodCanvas(): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#8b5732';
  ctx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 32) {
    ctx.fillStyle = y % 64 === 0 ? '#7d4c2a' : '#945e37';
    ctx.fillRect(0, y, 256, 30);
    ctx.fillStyle = '#4e2f19';
    ctx.fillRect(0, y + 30, 256, 2);
  }
  addNoise(ctx, 256, 256, 20);
  return c;
}

function makeHouseSidingCanvas(baseHex: string, shadowHex: string, trimHex: string): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 24) {
    ctx.fillStyle = shadowHex;
    ctx.fillRect(0, y + 20, 256, 4);
  }
  ctx.fillStyle = trimHex;
  ctx.fillRect(0, 0, 256, 12);
  ctx.fillRect(0, 244, 256, 12);
  addNoise(ctx, 256, 256, 12);
  return c;
}

function makeBusYellowCanvas(): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#eab308';
  ctx.fillRect(0, 0, 256, 256);
  ctx.fillStyle = '#1e293b';
  for (let x = 16; x < 240; x += 48) {
    ctx.fillRect(x, 42, 36, 54);
  }
  ctx.fillStyle = '#111827';
  ctx.fillRect(0, 122, 256, 14);
  addNoise(ctx, 256, 256, 12);
  return c;
}

function makeRustMetalCanvas(): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#7c4d3a';
  ctx.fillRect(0, 0, 256, 256);
  for (let x = 0; x < 256; x += 16) {
    ctx.fillStyle = '#5e392a';
    ctx.fillRect(x, 0, 5, 256);
    ctx.fillStyle = '#925e46';
    ctx.fillRect(x + 5, 0, 4, 256);
  }
  addNoise(ctx, 256, 256, 28);
  return c;
}

function makeBrickCanvas(): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#8b4534';
  ctx.fillRect(0, 0, 256, 256);
  for (let row = 0; row < 8; row++) {
    const y = row * 32;
    const off = (row % 2) * 32;
    for (let x = -32; x < 288; x += 64) {
      ctx.fillStyle = (row + Math.floor(x / 64)) % 2 === 0 ? '#974d3b' : '#7f3e2f';
      ctx.fillRect(x + off + 2, y + 2, 60, 28);
    }
  }
  addNoise(ctx, 256, 256, 22);
  return c;
}

function makeHedgeCanvas(): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#3f7d3a';
  ctx.fillRect(0, 0, 256, 256);
  addNoise(ctx, 256, 256, 46);
  return c;
}

function makeSandbagCanvas(): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#9b8767';
  ctx.fillRect(0, 0, 256, 256);

  for (let row = 0; row < 6; row++) {
    const y = row * 42;
    const offset = (row % 2) * 32;
    for (let x = -32; x < 288; x += 64) {
      ctx.fillStyle = row % 2 === 0 ? '#a48f6e' : '#948060';
      ctx.fillRect(x + offset + 3, y + 3, 58, 36);
      ctx.strokeStyle = '#5c4d38';
      ctx.lineWidth = 3;
      ctx.strokeRect(x + offset + 3, y + 3, 58, 36);
    }
  }
  addNoise(ctx, 256, 256, 24);
  return c;
}

function makeSteelGrateCanvas(): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#475569';
  ctx.fillRect(0, 0, 256, 256);

  ctx.fillStyle = '#334155';
  for (let y = 0; y < 256; y += 16) {
    for (let x = 0; x < 256; x += 16) {
      ctx.fillRect(x + 2, y + 2, 12, 12);
    }
  }
  addNoise(ctx, 256, 256, 14);
  return c;
}

function makeSolidSandCanvas(hex: string): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = hex;
  ctx.fillRect(0, 0, 256, 256);
  addNoise(ctx, 256, 256, 26);
  return c;
}

export function createProceduralTextures(renderer: THREE.WebGLRenderer): ProceduralTextureSet {
  const anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());

  const asphalt = finalizeTexture(makeAsphaltCanvas(), anisotropy, 12, 16);
  const concrete = finalizeTexture(makeConcreteCanvas(), anisotropy, 4, 1);
  const containerOrange = finalizeTexture(makeContainerCanvas('#c86416', '#8d430b', '#dc792a'), anisotropy, 2, 1);
  const containerTeal = finalizeTexture(makeContainerCanvas('#14787b', '#0b4b4d', '#249194'), anisotropy, 2, 1);
  const containerSlate = finalizeTexture(makeContainerCanvas('#cbd5e1', '#94a3b8', '#e2e8f0'), anisotropy, 2, 1);
  const containerRed = finalizeTexture(makeContainerCanvas('#a8241d', '#6d130f', '#c2362e'), anisotropy, 2, 1);
  const containerGreen = finalizeTexture(makeContainerCanvas('#27792b', '#174d1a', '#35913a'), anisotropy, 2, 1);
  const containerBlue = finalizeTexture(makeContainerCanvas('#16318f', '#0d1e5c', '#2544ad'), anisotropy, 2, 1);
  const containerYellow = finalizeTexture(makeContainerCanvas('#b09515', '#786509', '#c9ac24'), anisotropy, 2, 1);
  const woodCrate = finalizeTexture(makeWoodCrateCanvas(), anisotropy, 1, 1);
  const sandbag = finalizeTexture(makeSandbagCanvas(), anisotropy, 2, 1);
  const steelGrate = finalizeTexture(makeSteelGrateCanvas(), anisotropy, 3, 3);
  const desertGround = finalizeTexture(makeSolidSandCanvas('#686d73'), anisotropy, 24, 24);
  const saloonWood = finalizeTexture(makeSaloonWoodCanvas(), anisotropy, 2, 2);
  const nuketownBlue = finalizeTexture(makeHouseSidingCanvas('#60a5fa', '#3b82f6', '#f8fafc'), anisotropy, 2, 2);
  const nuketownYellow = finalizeTexture(makeHouseSidingCanvas('#facc15', '#ca8a04', '#fef9c3'), anisotropy, 2, 2);
  const busYellow = finalizeTexture(makeBusYellowCanvas(), anisotropy, 1, 1);
  const rustMetal = finalizeTexture(makeRustMetalCanvas(), anisotropy, 2, 2);
  const brickWall = finalizeTexture(makeBrickCanvas(), anisotropy, 2, 2);
  const hedgeGrass = finalizeTexture(makeHedgeCanvas(), anisotropy, 6, 6);
  const oilSand = finalizeTexture(makeSolidSandCanvas('#b98c5f'), anisotropy, 18, 18);

  return {
    asphalt,
    concrete,
    containerOrange,
    containerTeal,
    containerSlate,
    containerRed,
    containerGreen,
    containerBlue,
    containerYellow,
    woodCrate,
    sandbag,
    steelGrate,
    desertGround,
    saloonWood,
    nuketownBlue,
    nuketownYellow,
    busYellow,
    rustMetal,
    brickWall,
    hedgeGrass,
    oilSand,
    dispose: () => {
      asphalt.dispose();
      concrete.dispose();
      containerOrange.dispose();
      containerTeal.dispose();
      containerSlate.dispose();
      containerRed.dispose();
      containerGreen.dispose();
      containerBlue.dispose();
      containerYellow.dispose();
      woodCrate.dispose();
      sandbag.dispose();
      steelGrate.dispose();
      desertGround.dispose();
      saloonWood.dispose();
      nuketownBlue.dispose();
      nuketownYellow.dispose();
      busYellow.dispose();
      rustMetal.dispose();
      brickWall.dispose();
      hedgeGrass.dispose();
      oilSand.dispose();
    },
  };
}
